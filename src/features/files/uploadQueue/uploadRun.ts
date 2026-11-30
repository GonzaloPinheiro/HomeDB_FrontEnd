import { toApiError } from '@/shared/api/client'
import { ApiErrorCodes } from '@/shared/api/errors'

import {
  ProcessingTimeoutError,
  UploadSessionEndedError,
  processingTimeoutMs,
  waitForUploadCompletion,
} from './completion'
import { type AsyncSemaphore, runWithConcurrency } from './concurrency'
import {
  CHUNK_SIZE_BYTES,
  MAX_PARALLEL_CHUNK_UPLOADS,
  UploadOutcomeUnknownError,
  aggregateProgress,
  completeUploadSession,
  computeChunkPlan,
  getUploadStatus,
  initUploadSession,
  loadedBytesTotal,
  shouldUploadDirect,
  uploadChunkWithRetry,
  uploadSingleFile,
} from './pipeline'
import { SpeedTracker } from './speed'
import type { ChunkStatus, UploadQueueEntry } from './types'

/**
 * GLOSSARY.md: "ejecución de subida" — lo que le pasa a UN archivo de la cola, de
 * principio a fin. Única pieza del pipeline que decide (subida directa o por
 * partes, reanudar o empezar de cero, qué error se reintenta solo), separada a
 * propósito de `UploadQueueContext.tsx` (CLAUDE.md §7.4): no conoce React ni la
 * cola — recibe lo que necesita por `deps`/`callbacks` y se puede llamar directo
 * desde un test (`uploadRun.test.ts`), sin montar el Provider.
 *
 * DEEPENING.md "remoto pero propio": las llamadas HTTP son un puerto (`UploadRunHttp`)
 * con dos adaptadores — producción (las funciones reales de `pipeline.ts`, inyectadas
 * tal cual desde `UploadQueueContext.tsx`) y test (`vi.fn()` a medida). Las funciones
 * puras del pipeline (`computeChunkPlan`, `aggregateProgress`...) se importan directo:
 * son en proceso, sin I/O, no ganan nada por detrás de un puerto.
 */

/** Llamadas HTTP reales del pipeline (CLAUDE.md §5.4) — el puerto de E/S de esta ejecución. */
export type UploadRunHttp = {
  initUploadSession: typeof initUploadSession
  uploadChunkWithRetry: typeof uploadChunkWithRetry
  completeUploadSession: typeof completeUploadSession
  getUploadStatus: typeof getUploadStatus
  uploadSingleFile: typeof uploadSingleFile
}

export type UploadRunDeps = UploadRunHttp & {
  /** Envuelve cualquier petición con la pausa global por rate limit (rateLimit.ts). */
  limited: <T>(request: () => Promise<T>, signal: AbortSignal) => Promise<T>
  /** Resuelve (o crea) la carpeta de `subPath` bajo `parentId` — FolderResolver.resolve. */
  resolveFolder: (parentId: number | null, subPath: string[], signal: AbortSignal) => Promise<number | null>
  /** El destino resultó no existir ya: el resolvedor debe olvidar lo que recordaba (FolderResolver.clear). */
  onStaleDestination: () => void
  /** Tope global de chunks en vuelo de TODA la cola (concurrency.ts) — comparte huecos con una subida directa. */
  chunkSlots: AsyncSemaphore
  /** Techo aprendido de la subida directa (CLAUDE.md §7.4) — celda MUTABLE compartida entre ejecuciones de la cola. */
  directCeilingBytes: { current: number }
  /**
   * Se llama justo al pasar a `processing` (completion.ts): registra esta ejecución
   * como "esperando" y devuelve cuánto backlog había YA delante (sin contarse a sí
   * misma), para el plazo de espera (`processingTimeoutMs`).
   */
  onEnterProcessing: () => number
  /** Cuántas ejecuciones esperan el ensamblado ahora mismo, incluida esta (cadencia de sondeo). */
  getWaitingEntries: () => number
}

export type UploadRunCallbacks = {
  /** Cambios sobre la fila de la cola — misma forma que `UploadQueueEntry`, para que el Context solo la reenvíe a `patchEntry`. */
  onUpdate: (patch: Partial<UploadQueueEntry>) => void
  onChunkStatus: (index: number, status: ChunkStatus) => void
  /** El archivo ya existe en el servidor, en esta carpeta: el Context decide qué invalidar. */
  onUploaded: (destinationFolderId: number | null) => void
}

/**
 * Ejecuta la subida de UNA entrada de la cola, de principio a fin. No lanza para
 * los finales esperables (hecho/error/cancelado) — se reportan por `onUpdate`,
 * igual que antes con `patchEntry`; el `signal` es el único mecanismo de
 * cancelación (el llamante decide cuándo abortarlo).
 */
export async function runUpload(
  entry: UploadQueueEntry,
  deps: UploadRunDeps,
  callbacks: UploadRunCallbacks,
  signal: AbortSignal,
): Promise<void> {
  const plan = computeChunkPlan(entry.file.size)

  const limited = <T>(request: () => Promise<T>, requestSignal: AbortSignal = signal): Promise<T> =>
    deps.limited(request, requestSignal)

  // Envía los chunks que el servidor aún no tiene (todos en una subida nueva).
  const sendMissingChunks = async (sessionId: string, alreadyReceived: number[]) => {
    callbacks.onUpdate({
      chunks: Array.from({ length: plan.totalChunks }, (_, i) =>
        alreadyReceived.includes(i + 1) ? 'done' : 'pending',
      ),
    })

    // Bytes ya enviados de cada chunk (tamaño completo si está confirmado). Con
    // chunks en paralelo cada uno avanza por su cuenta, por eso el progreso se
    // agrega desde este array y no desde un contador secuencial.
    const received = new Set(alreadyReceived)
    const loadedBytes: number[] = plan.chunkSizes.map((size, index) => (received.has(index + 1) ? size : 0))
    const pendingChunks: number[] = []
    for (let chunkNumber = 1; chunkNumber <= plan.totalChunks; chunkNumber++) {
      if (!received.has(chunkNumber)) pendingChunks.push(chunkNumber)
    }

    // axios emite onUploadProgress muy a menudo (y ahora de varios chunks a la
    // vez); cada onUpdate re-renderiza a todos los consumidores del Context, así
    // que solo se reporta si el % redondeado cambia.
    let lastProgress = -1
    const speedTracker = new SpeedTracker()
    const reportProgress = () => {
      speedTracker.record(Date.now(), loadedBytesTotal(plan.chunkSizes, loadedBytes))
      const progress = aggregateProgress(plan.chunkSizes, loadedBytes, entry.file.size)
      if (progress === lastProgress) return
      lastProgress = progress
      callbacks.onUpdate({ progress })
    }
    reportProgress() // al reanudar, muestra de inicio lo que el servidor ya tiene

    // La velocidad se refresca por reloj y no por evento de progreso: si la subida
    // se atasca no llegan eventos y el valor se quedaría congelado (speed.ts la hace caer).
    const speedTimer = setInterval(() => {
      callbacks.onUpdate({
        uploadedBytes: loadedBytesTotal(plan.chunkSizes, loadedBytes),
        speedBytesPerSec: speedTracker.bytesPerSecond(Date.now()),
      })
    }, 1000)

    try {
      // CLAUDE.md §7.4: los chunks pendientes se reparten entre hasta
      // MAX_PARALLEL_CHUNK_UPLOADS workers (con el tope global de chunkSlots). Si
      // uno falla del todo, se aborta el resto y se propaga ese primer error.
      await runWithConcurrency(
        pendingChunks,
        { concurrency: MAX_PARALLEL_CHUNK_UPLOADS, semaphore: deps.chunkSlots, signal },
        async (chunkNumber, chunkSignal) => {
          const index = chunkNumber - 1
          const start = index * CHUNK_SIZE_BYTES
          const blob = entry.file.slice(start, start + plan.chunkSizes[index])

          callbacks.onChunkStatus(index, 'uploading')
          try {
            await limited(() => {
              // Si la petición se repite (tras una pausa por 429) arranca de cero.
              loadedBytes[index] = 0
              return deps.uploadChunkWithRetry(sessionId, chunkNumber, blob, chunkSignal, (chunkLoadedBytes) => {
                loadedBytes[index] = chunkLoadedBytes
                reportProgress()
              })
            }, chunkSignal)
          } catch (error) {
            // Con el signal ya abortado el chunk no ha fallado: lo abortó la
            // cancelación del usuario o el fallo de OTRO chunk, y sigue pendiente.
            loadedBytes[index] = 0
            callbacks.onChunkStatus(index, chunkSignal.aborted ? 'pending' : 'error')
            reportProgress()
            throw error
          }

          loadedBytes[index] = plan.chunkSizes[index]
          callbacks.onChunkStatus(index, 'done')
          reportProgress()
        },
      )
    } finally {
      clearInterval(speedTimer)
    }
  }

  // CLAUDE.md §7.4: subida directa — el archivo entero en UNA petición (sin sesión,
  // sin chunks, sin `complete` ni sondeo de `status`). Cuenta como una petición en
  // vuelo del tope global (`chunkSlots`), igual que un chunk, para que el total de
  // peticiones simultáneas siga siendo MAX_PARALLEL_CHUNK_UPLOADS, sean directas o no.
  const uploadDirect = async (destinationFolderId: number | null) => {
    const totalBytes = entry.file.size
    const releaseSlot = await deps.chunkSlots.acquire(signal)

    let loadedBytes = 0
    let lastProgress = -1
    const speedTracker = new SpeedTracker()
    const reportProgress = () => {
      speedTracker.record(Date.now(), loadedBytes)
      const progress = aggregateProgress([totalBytes], [loadedBytes], totalBytes)
      if (progress === lastProgress) return
      lastProgress = progress
      callbacks.onUpdate({ progress })
    }
    const speedTimer = setInterval(() => {
      callbacks.onUpdate({ uploadedBytes: loadedBytes, speedBytesPerSec: speedTracker.bytesPerSecond(Date.now()) })
    }, 1000)

    try {
      await limited(() => {
        // Si la petición se repite (tras una pausa por 429) arranca de cero.
        loadedBytes = 0
        return deps.uploadSingleFile(entry.file, destinationFolderId, signal, (sentBytes) => {
          // `sentBytes` incluye el sobre multipart: se acota al tamaño del archivo.
          loadedBytes = Math.min(sentBytes, totalBytes)
          reportProgress()
        })
      })
    } finally {
      clearInterval(speedTimer)
      releaseSlot()
    }
  }

  // Carpeta en la que va el archivo. Es `entry.folderId` salvo en la subida de una
  // carpeta (§7.4): ahí hay que crear (o reutilizar) las carpetas de `subPath`, y se
  // hace aquí, dentro del hueco de subida del propio archivo, para que un fallo al
  // crearlas sea un error de ESTA ejecución (con su "Reintentar") y se pueda cancelar
  // como cualquier otro paso.
  const resolveDestination = async (): Promise<number | null> => {
    if (!entry.subPath || entry.subPath.length === 0) return entry.folderId
    if (entry.resolvedFolderId !== undefined) return entry.resolvedFolderId
    const resolved = await deps.resolveFolder(entry.folderId, entry.subPath, signal)
    callbacks.onUpdate({ resolvedFolderId: resolved })
    return resolved
  }

  try {
    const destinationFolderId = await resolveDestination()

    // Archivo pequeño sin sesión previa: subida directa. Con sesión (reintento de uno
    // que ya empezó por chunks) se conserva el camino de abajo, que sabe reanudarla.
    if (
      entry.sessionId === undefined &&
      entry.file.size <= deps.directCeilingBytes.current &&
      shouldUploadDirect(entry.file.size)
    ) {
      try {
        await uploadDirect(destinationFolderId)
        callbacks.onUpdate({ status: 'done', progress: 100, uploadedBytes: entry.file.size, speedBytesPerSec: null })
        callbacks.onUploaded(destinationFolderId)
        return
      } catch (error) {
        // 413/FileTooLarge: o el límite de la subida directa del servidor es menor que
        // nuestro umbral, o el archivo supera el máximo del usuario. El servidor rechaza
        // ANTES de guardar nada, así que es seguro probar con el camino por chunks: si era
        // el máximo del usuario, `init` lo rechaza con el mismo código y la fila queda en
        // error como siempre. Cualquier otro fallo (o una cancelación) sigue su curso.
        if (signal.aborted || toApiError(error).errorCode !== ApiErrorCodes.FileTooLarge) throw error
        deps.directCeilingBytes.current = Math.min(deps.directCeilingBytes.current, entry.file.size - 1)
        callbacks.onUpdate({ progress: 0, uploadedBytes: 0, speedBytesPerSec: null })
      }
    }

    // Reintento (§7.4): si la entrada ya tenía sesión, el servidor dice en qué
    // punto quedó (faltan chunks / ya ensamblando / ya terminada) en vez de
    // repetir nada a ciegas. `const` para que las closures conserven el tipo `string`.
    const existingSessionId = entry.sessionId
    const resumedStatus = existingSessionId
      ? await limited(() => deps.getUploadStatus(existingSessionId, signal))
      : null

    if (resumedStatus?.status === 'cancelled') throw new UploadSessionEndedError(resumedStatus.errorCode)

    const sessionId: string =
      existingSessionId ??
      (await limited(() =>
        deps.initUploadSession(
          {
            fileName: entry.file.name,
            totalSizeBytes: entry.file.size,
            totalChunks: plan.totalChunks,
            folderId: destinationFolderId,
          },
          signal,
        ),
      ))
    if (!existingSessionId) callbacks.onUpdate({ sessionId, totalChunks: plan.totalChunks })

    // La sesión puede estar ya en 'processing' (se reintenta tras perder la
    // respuesta de `complete`, o tras un fallo de red mientras se esperaba) o
    // incluso 'completed': entonces no queda nada que subir ni que encolar.
    if (resumedStatus?.status !== 'processing' && resumedStatus?.status !== 'completed') {
      await sendMissingChunks(sessionId, resumedStatus?.receivedChunks ?? [])
      // Solo ENCOLA el ensamblado y responde 202 (pipeline.ts) — ya no hay que
      // esperarlo con la petición abierta.
      await limited(() => deps.completeUploadSession(sessionId, signal))
    }

    if (resumedStatus?.status !== 'completed') {
      // Todo está en el servidor: la ejecución deja de ocupar hueco de subida (el
      // planificador del Context arranca la siguiente) y pasa a esperar el resultado.
      const backlogBytes = deps.onEnterProcessing()
      callbacks.onUpdate({
        status: 'processing',
        progress: 100,
        uploadedBytes: entry.file.size,
        speedBytesPerSec: null,
        totalChunks: plan.totalChunks,
        chunks: Array<ChunkStatus>(plan.totalChunks).fill('done'),
      })

      await waitForUploadCompletion({
        fetchStatus: () => limited(() => deps.getUploadStatus(sessionId, signal)),
        signal,
        timeoutMs: processingTimeoutMs(entry.file.size, backlogBytes),
        waitingEntries: deps.getWaitingEntries,
      })
    }

    callbacks.onUpdate({ status: 'done', progress: 100, uploadedBytes: entry.file.size, speedBytesPerSec: null })
    callbacks.onUploaded(destinationFolderId)
  } catch (error) {
    if (signal.aborted) {
      callbacks.onUpdate({ status: 'cancelled', speedBytesPerSec: null })
    } else if (error instanceof ProcessingTimeoutError || error instanceof UploadOutcomeUnknownError) {
      // Sin código de la API y sin ser un fallo de red: no se reintenta solo
      // (types.ts). Con un ProcessingTimeoutError la sesión se conserva y "Reintentar"
      // vuelve a mirar su estado; con un UploadOutcomeUnknownError (subida directa cuyo
      // cuerpo llegó entero pero sin respuesta) reintentar a ciegas duplicaría el archivo.
      callbacks.onUpdate({ status: 'error', speedBytesPerSec: null, error: error.message, errorCode: undefined })
    } else {
      // Los fragmentos en vuelo ya se resolvieron en su tarea (error / pendiente),
      // así que ninguno se queda "subiendo" (pulsando) para siempre en la tira de §6.4.
      const apiError = toApiError(error)
      // errorCode null = nunca llegó una respuesta real del backend (red caída,
      // stall, timeout) — es justo el caso que reintenta solo el efecto de 'online'
      // del Context. Un código concreto (FileTooLarge, StorageLimitExceeded...) es
      // un rechazo real del servidor: seguirá fallando igual aunque vuelva la
      // conexión, así que no se reintenta solo, se deja para que el usuario decida.
      // Sesión muerta en el servidor (cancelada —p. ej. porque falló el ensamblado en
      // background—, o inexistente): reanudarla con GET /status nunca funcionaría,
      // así que se descarta el sessionId y el próximo reintento empieza una subida
      // nueva en vez de fallar siempre igual.
      const isDeadSession =
        error instanceof UploadSessionEndedError ||
        apiError.errorCode === ApiErrorCodes.UploadSessionNotActive ||
        apiError.errorCode === ApiErrorCodes.UploadSessionNotFound
      // Subida de carpeta cuyo destino ya no existe (el usuario lo borró mientras
      // tanto): ni el id guardado en la fila ni lo que recuerda el resolvedor valen
      // ya, y "Reintentar" tiene que volver a resolver la ruta desde cero en vez de
      // fallar siempre con el mismo id.
      const isStaleDestination = entry.subPath !== undefined && apiError.errorCode === ApiErrorCodes.FolderNotFound
      if (isStaleDestination) deps.onStaleDestination()
      callbacks.onUpdate({
        status: 'error',
        speedBytesPerSec: null,
        error: apiError.message,
        errorCode: apiError.errorCode,
        ...(isDeadSession
          ? { sessionId: undefined, totalChunks: 0, chunks: [], progress: 0, uploadedBytes: 0 }
          : {}),
        ...(isStaleDestination ? { resolvedFolderId: undefined } : {}),
      })
    }
  }
}
