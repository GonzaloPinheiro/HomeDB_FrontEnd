import { useQueryClient } from '@tanstack/react-query'
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { toast } from 'sonner'

import type { DroppedItems } from '@/shared/lib/fileDrop'

import { createFolderRequest, filesKeys, listSubfoldersRequest } from '../api'
import { AsyncSemaphore } from './concurrency'
import {
  MAX_FOLDER_SCAN_FILES,
  readDirectoryTrees,
  treeFilesFromRelativePaths,
  type ScanResult,
  type TreeFile,
} from './directoryTree'
import { summarizeEntries } from './entryList'
import { FolderResolver } from './folderResolver'
import { InvalidationBatcher } from './invalidationBatcher'
import {
  DIRECT_UPLOAD_MAX_BYTES,
  MAX_CONCURRENT_UPLOADS,
  MAX_PARALLEL_CHUNK_UPLOADS,
  completeUploadSession,
  getUploadStatus,
  initUploadSession,
  uploadChunkWithRetry,
  uploadSingleFile,
} from './pipeline'
import { RateLimitGate, withRateLimitRetry } from './rateLimit'
import {
  describeSkippedFiles,
  planTreeUpload,
  scanLimitMessage,
  unreadableMessage,
} from './treeUpload'
import type { ChunkStatus, UploadQueueEntry, UploadTarget } from './types'
import { runUpload } from './uploadRun'

// CLAUDE.md §7.4: el Context se parte en DOS, y esa partición es la decisión de
// rendimiento: el estado cambia en cada tick de progreso de cualquier archivo, las
// acciones no cambian nunca. Con un único Context, cada tick re-renderizaba a todo
// consumidor — incluido el explorador de archivos entero (lista incluida), que solo
// necesita `openPanel`/`addDropped`. Quien solo ACTÚA usa `useUploadQueueActions`;
// quien PINTA la cola usa `useUploadQueueState`.
type UploadQueueState = {
  entries: UploadQueueEntry[]
  isPanelOpen: boolean
  /**
   * Instante (ms epoch) hasta el que la cola está en pausa por haber agotado el
   * cupo del rate limiter (429), o `null` si no hay pausa. Las subidas se
   * reanudan solas al llegar a ese instante (CLAUDE.md §7.4).
   */
  rateLimitedUntil: number | null
  /** Presente = el panel puede añadir archivos nuevos a esa carpeta; ausente = solo consulta (abierto desde la bandeja, §6.16). */
  activeTarget: UploadTarget | null
}

/** Referencialmente estable durante toda la vida del Provider (ver el comentario de arriba). */
type UploadQueueActions = {
  openPanel: (target?: UploadTarget) => void
  closePanel: () => void
  /**
   * Encola archivos hacia `target`, o hacia el destino activo del panel si se omite
   * (el panel solo lo tiene abierto desde "Subir"). Devuelve cuántos se encolaron:
   * los de extensión no admitida se rechazan aquí con un aviso (allowedExtensions.ts).
   */
  addFiles: (files: File[], target?: UploadTarget) => number
  /**
   * Encola lo soltado o pegado, carpetas incluidas (§7.4): primero se lee su
   * contenido (asíncrono) y luego sube cada archivo a la carpeta que le toca bajo
   * `target`, creándola o reutilizando la que ya exista con ese nombre. Devuelve
   * cuántos archivos se encolaron (0 si no había nada que subir o era demasiado).
   */
  addDropped: (dropped: DroppedItems, target?: UploadTarget) => Promise<number>
  /**
   * Igual para los archivos de una carpeta elegida con `<input webkitdirectory>`:
   * la ruta de cada uno viene en `webkitRelativePath`. Devuelve cuántos se encolaron.
   */
  addFolderFiles: (files: File[], target?: UploadTarget) => number
  cancelEntry: (id: string) => void
  /** Reintenta una entrada en error/cancelada — reanuda con GET /status si ya tenía sessionId, en vez de repetir chunks ya confirmados. */
  retryEntry: (id: string) => void
  /** Reintenta todas las entradas en error. Las canceladas no entran: las canceló el usuario a propósito. */
  retryAllFailed: () => void
  /** Solo válido sobre entradas terminadas (done/error/cancelled) — quita la fila de la lista. */
  removeEntry: (id: string) => void
}

const UploadQueueStateContext = createContext<UploadQueueState | null>(null)
const UploadQueueActionsContext = createContext<UploadQueueActions | null>(null)

// Señal que nunca se aborta, para las peticiones de crear/consultar carpetas: ese
// trabajo lo comparten todos los archivos que necesitan la carpeta (folderResolver.ts),
// así que no debe cancelarse porque se cancele UNO de ellos.
const NEVER_ABORTED: AbortSignal = new AbortController().signal

// Un árbol grande tarda en leerse (cada archivo es una consulta al navegador): el
// aviso solo aparece si pasa de este tiempo, para no parpadear con carpetas pequeñas.
const SCAN_FEEDBACK_DELAY_MS = 400

async function scanWithFeedback(directories: DroppedItems['directories']): Promise<ScanResult> {
  let toastId: string | number | undefined
  const timer = setTimeout(() => {
    toastId = toast.loading('Leyendo la carpeta…')
  }, SCAN_FEEDBACK_DELAY_MS)
  try {
    return await readDirectoryTrees(directories)
  } finally {
    clearTimeout(timer)
    if (toastId !== undefined) toast.dismiss(toastId)
  }
}

/**
 * CLAUDE.md §6.5/§7.4: única vía de subida de todo el proyecto, y segunda
 * excepción documentada a "el único estado global manual es auth" (§3) — se
 * monta una vez en AppShell (nunca dentro del propio modal) precisamente
 * para que una subida siga corriendo aunque se cierre el panel de detalle o
 * se navegue a otra pantalla; un estado local del modal se perdería en
 * cuanto ese componente se desmontase.
 */
export function UploadQueueProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient()
  const [entries, setEntries] = useState<UploadQueueEntry[]>([])
  const [isPanelOpen, setIsPanelOpen] = useState(false)
  const [activeTarget, setActiveTarget] = useState<UploadTarget | null>(null)
  const [rateLimitedUntil, setRateLimitedUntil] = useState<number | null>(null)

  // Una única pausa compartida por todas las subidas (rateLimit.ts).
  const [rateLimitGate] = useState(() => new RateLimitGate(Date.now, setRateLimitedUntil))

  // Tope GLOBAL de chunks en vuelo, compartido por todos los archivos de la cola
  // (concurrency.ts). Es lo que hace que MAX_PARALLEL_CHUNK_UPLOADS sea el único
  // mando del paralelismo: da igual cuántos archivos suban a la vez.
  const [chunkSlots] = useState(() => new AsyncSemaphore(MAX_PARALLEL_CHUNK_UPLOADS))

  // Agrupa las invalidaciones de caché de los archivos que terminan (§7.4,
  // invalidationBatcher.ts): sin esto, cada archivo gasta 2 peticiones extra de refresco.
  const [invalidationBatcher] = useState(
    () =>
      new InvalidationBatcher(({ folderIds, storageUsage }) => {
        for (const folderId of folderIds) {
          void queryClient.invalidateQueries({ queryKey: filesKeys.contents(folderId) })
        }
        if (storageUsage) void queryClient.invalidateQueries({ queryKey: filesKeys.storageUsage })
      }),
  )

  // Crea o reutiliza las carpetas de destino de las subidas de carpeta (§7.4). Sus
  // peticiones pasan por la misma pausa de rate limit que el resto de la cola.
  const [folderResolver] = useState(
    () =>
      new FolderResolver(
        {
          listSubfolders: (parentId) =>
            withRateLimitRetry(rateLimitGate, NEVER_ABORTED, () => listSubfoldersRequest(parentId)),
          createFolder: async (name, parentId) => {
            const folder = await withRateLimitRetry(rateLimitGate, NEVER_ABORTED, () =>
              createFolderRequest(name, parentId),
            )
            return folder.id
          },
        },
        // Para que la carpeta nueva aparezca ya en la lista de su padre si se está viendo.
        (parentId) => invalidationBatcher.markChanged(parentId),
      ),
  )

  // Estado imperativo que no necesita disparar un render por sí mismo.
  const controllersRef = useRef(new Map<string, AbortController>())
  const startedRef = useRef(new Set<string>())
  // Entradas esperando el resultado del ensamblado en background (id -> tamaño del
  // archivo), en orden de llegada: da el nº de esperas simultáneas (cadencia de
  // consultas) y lo que tenía delante cada una (plazo de espera) — completion.ts.
  const processingBytesRef = useRef(new Map<string, number>())
  // Espejos de lo que las acciones necesitan LEER sin depender de ello: si leyeran el
  // estado, dejarían de ser estables y el Context de acciones no serviría de nada.
  const entriesRef = useRef<UploadQueueEntry[]>([])
  // Techo de la subida directa que el servidor ha demostrado aceptar (CLAUDE.md §7.4). Empieza
  // en el umbral del front, pero el backend puede tener un límite menor (Storage:
  // SingleUploadMaxFileBytes, que ningún endpoint expone): al recibir un 413/FileTooLarge de
  // un archivo directo se baja a justo por debajo de su tamaño, y los siguientes de ese
  // tamaño o más van ya por chunks sin gastar una petición en volver a probarlo.
  const directCeilingBytesRef = useRef(DIRECT_UPLOAD_MAX_BYTES)
  const activeTargetRef = useRef<UploadTarget | null>(null)

  const patchEntry = useCallback((id: string, patch: Partial<UploadQueueEntry>) => {
    setEntries((current) => current.map((entry) => (entry.id === id ? { ...entry, ...patch } : entry)))
  }, [])

  const setChunkStatus = useCallback((id: string, chunkIndex: number, status: ChunkStatus) => {
    setEntries((current) =>
      current.map((entry) =>
        entry.id === id ? { ...entry, chunks: entry.chunks.map((c, i) => (i === chunkIndex ? status : c)) } : entry,
      ),
    )
  }, [])

  // CLAUDE.md §7.4/GLOSSARY.md: la "ejecución de subida" de UNA entrada vive en
  // uploadRun.ts, un módulo aparte sin React — aquí solo se la conecta con sus
  // dependencias reales (HTTP de pipeline.ts, el resolvedor de carpetas, el
  // semáforo global, la pausa por rate limit) y con las refs que SON del Context
  // (controllersRef para poder cancelar, processingBytesRef para el plazo de
  // espera del ensamblado en background).
  const runPipeline = useCallback(
    async (entry: UploadQueueEntry) => {
      const controller = new AbortController()
      controllersRef.current.set(entry.id, controller)
      try {
        await runUpload(
          entry,
          {
            initUploadSession,
            uploadChunkWithRetry,
            completeUploadSession,
            getUploadStatus,
            uploadSingleFile,
            // Toda petición HTTP del pipeline pasa por aquí: respeta la pausa global y
            // ante un 429 la activa y reintenta sin dar el archivo por fallido.
            limited: (request, signal) => withRateLimitRetry(rateLimitGate, signal, request),
            resolveFolder: (parentId, subPath, signal) => folderResolver.resolve(parentId, subPath, signal),
            onStaleDestination: () => folderResolver.clear(),
            chunkSlots,
            directCeilingBytes: directCeilingBytesRef,
            onEnterProcessing: () => {
              const backlogBytes = [...processingBytesRef.current.values()].reduce((sum, bytes) => sum + bytes, 0)
              processingBytesRef.current.set(entry.id, entry.file.size)
              return backlogBytes
            },
            getWaitingEntries: () => processingBytesRef.current.size,
          },
          {
            onUpdate: (patch) => patchEntry(entry.id, patch),
            onChunkStatus: (index, status) => setChunkStatus(entry.id, index, status),
            onUploaded: (destinationFolderId) =>
              invalidationBatcher.markChanged(destinationFolderId, { storageUsage: true }),
          },
          controller.signal,
        )
      } finally {
        processingBytesRef.current.delete(entry.id)
        controllersRef.current.delete(entry.id)
      }
    },
    [chunkSlots, folderResolver, invalidationBatcher, patchEntry, rateLimitGate, setChunkStatus],
  )

  // Limpia el aviso de pausa al llegar su instante. Comparar contra el valor
  // capturado evita borrar una pausa más larga que se activara mientras tanto.
  useEffect(() => {
    if (rateLimitedUntil === null) return
    const timer = setTimeout(
      () => setRateLimitedUntil((current) => (current === rateLimitedUntil ? null : current)),
      Math.max(0, rateLimitedUntil - Date.now()),
    )
    return () => clearTimeout(timer)
  }, [rateLimitedUntil])

  // Promueve entradas en cola a "uploading" respetando MAX_CONCURRENT_UPLOADS
  // (CLAUDE.md §7.4) — se dispara solo, cada vez que cambia la cola: al
  // añadir archivos, al cancelar, o al terminar una subida y liberar hueco.
  useEffect(() => {
    const uploadingCount = entries.filter((e) => e.status === 'uploading').length
    const capacity = MAX_CONCURRENT_UPLOADS - uploadingCount
    if (capacity <= 0) return

    const toStart = entries.filter((e) => e.status === 'queued' && !startedRef.current.has(e.id)).slice(0, capacity)
    for (const entry of toStart) {
      startedRef.current.add(entry.id)
      patchEntry(entry.id, { status: 'uploading', progress: 0 })
      void runPipeline(entry)
    }
  }, [entries, patchEntry, runPipeline])

  // Los efectos de abajo solo necesitan saber SI hay actividad, no cada cambio de la
  // lista: con un booleano como dependencia se ejecutan al cambiar de estado la cola,
  // no en cada tick de progreso (antes el aviso de cierre se quitaba y volvía a poner
  // en cada uno).
  const summary = useMemo(() => summarizeEntries(entries), [entries])
  const hasQueuedOrUploading = summary.queued + summary.uploading > 0
  // 'processing' cuenta aquí: su archivo aún no existe en el servidor (§7.4).
  const isBusy = hasQueuedOrUploading || summary.processing > 0

  // El resolvedor de carpetas recuerda qué carpetas existen mientras hay subidas en
  // marcha (para no crear una dos veces ni preguntar por ella en cada archivo). Con
  // la cola ya inactiva ese recuerdo puede estar desfasado —el usuario borra o crea
  // carpetas—, así que se olvida y un "Reintentar" posterior vuelve a consultar.
  useEffect(() => {
    if (!hasQueuedOrUploading) folderResolver.clear()
  }, [hasQueuedOrUploading, folderResolver])

  // Cola inactiva: lo último que se subió debe verse YA, sin esperar al cierre de la
  // ventana de invalidaciones (invalidationBatcher.ts). Sin nada pendiente no hace nada.
  useEffect(() => {
    if (!isBusy) invalidationBatcher.flushNow()
  }, [isBusy, invalidationBatcher])

  // Al desmontar el Provider (cierre de sesión) no debe quedar ningún temporizador vivo.
  useEffect(() => () => invalidationBatcher.dispose(), [invalidationBatcher])

  // Aviso nativo si se cierra/recarga la pestaña con subidas en curso — cerrar
  // el PANEL nunca pierde nada (§6.5), pero cerrar la pestaña del navegador sí
  // (fuera de alcance la reanudación entre recargas, ver CLAUDE.md §7.4).
  // 'processing' queda fuera a propósito: con todos los chunks ya en el servidor,
  // el worker en background termina el archivo aunque se cierre la pestaña.
  useEffect(() => {
    if (!hasQueuedOrUploading) return
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault()
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [hasQueuedOrUploading])

  // Espejo de `entries` para las acciones (ver `entriesRef`). Se actualiza en un efecto
  // y no durante el render, que es donde React no admite escribir en una ref.
  useEffect(() => {
    entriesRef.current = entries
  }, [entries])

  const openPanel = useCallback((target?: UploadTarget) => {
    // Único sitio que cambia el destino activo: el espejo se escribe aquí, a la vez que
    // el estado, para que un `addFiles` inmediato ya lo vea (addFiles lee la ref).
    activeTargetRef.current = target ?? null
    setActiveTarget(target ?? null)
    setIsPanelOpen(true)
  }, [])

  const closePanel = useCallback(() => setIsPanelOpen(false), [])

  // Único camino por el que algo entra en la cola: archivos sueltos (`dirs` vacío) y
  // archivos de una carpeta, para que las reglas de qué se encola no puedan divergir.
  const enqueueTree = useCallback((items: TreeFile[], target: UploadTarget): number => {
    // CLAUDE.md §5.4: el backend solo valida la extensión al final de la subida (al
    // ensamblar, en background), y rechaza los archivos de 0 bytes en `init`; se
    // descartan aquí para no subir un archivo grande entero y perderlo al final.
    const plan = planTreeUpload(items)

    for (const message of describeSkippedFiles(plan)) toast.error(message)
    if (plan.accepted.length === 0) return 0

    const newEntries: UploadQueueEntry[] = plan.accepted.map(({ file, dirs }) => ({
      id: crypto.randomUUID(),
      file,
      folderId: target.folderId,
      folderName: dirs.length > 0 ? [target.folderName, ...dirs].join('/') : target.folderName,
      ...(dirs.length > 0 ? { subPath: dirs } : {}),
      status: 'queued',
      progress: 0,
      uploadedBytes: 0,
      speedBytesPerSec: null,
      totalChunks: 0,
      chunks: [],
    }))
    setEntries((current) => [...current, ...newEntries])
    return newEntries.length
  }, [])

  const addFiles = useCallback(
    (files: File[], target: UploadTarget | null = activeTargetRef.current): number => {
      if (!target) return 0
      return enqueueTree(
        files.map((file) => ({ file, dirs: [] })),
        target,
      )
    },
    [enqueueTree],
  )

  const addFolderFiles = useCallback(
    (files: File[], target: UploadTarget | null = activeTargetRef.current): number => {
      if (!target) return 0
      if (files.length > MAX_FOLDER_SCAN_FILES) {
        toast.error(scanLimitMessage())
        return 0
      }
      return enqueueTree(treeFilesFromRelativePaths(files), target)
    },
    [enqueueTree],
  )

  const addDropped = useCallback(
    async (dropped: DroppedItems, target: UploadTarget | null = activeTargetRef.current): Promise<number> => {
      if (!target) return 0
      if (dropped.directories.length === 0) return addFiles(dropped.files, target)

      const scan = await scanWithFeedback(dropped.directories)
      // Las carpetas se descartan enteras (una lectura a medias subiría un árbol
      // incompleto sin avisar), pero los archivos sueltos soltados con ellas no
      // dependen de eso y se suben igualmente.
      if (scan.exceededScanLimit) {
        toast.error(scanLimitMessage())
        return addFiles(dropped.files, target)
      }
      if (scan.unreadable > 0) toast.error(unreadableMessage(scan.unreadable))
      if (scan.files.length === 0 && scan.unreadable === 0 && dropped.files.length === 0) {
        toast('La carpeta no tiene archivos que subir (las carpetas vacías no se crean)')
        return 0
      }

      return enqueueTree([...dropped.files.map((file) => ({ file, dirs: [] })), ...scan.files], target)
    },
    [addFiles, enqueueTree],
  )

  const cancelEntry = useCallback(
    (id: string) => {
      // Una entrada en 'processing' ya no se puede cancelar: todos los chunks
      // están en el servidor y su worker en background terminará el archivo
      // igualmente (no hay endpoint para pararlo, §5.4). Marcarla 'cancelada'
      // mentiría: el archivo acabaría apareciendo en la carpeta. `processingBytesRef`
      // contiene exactamente las entradas en ese estado (runPipeline las añade al
      // pasar a 'processing' y las quita al terminar), y no obliga a leer `entries`.
      if (processingBytesRef.current.has(id)) return
      const controller = controllersRef.current.get(id)
      if (controller) {
        controller.abort() // el catch de runPipeline marca 'cancelled'
      } else {
        patchEntry(id, { status: 'cancelled' }) // aún en cola, no había arrancado
      }
    },
    [patchEntry],
  )

  const retryEntry = useCallback(
    (id: string) => {
      startedRef.current.delete(id)
      // sessionId se conserva a propósito: si existe, runPipeline reanuda con
      // GET /status en vez de repetir chunks ya confirmados por el servidor.
      patchEntry(id, { status: 'queued', error: undefined, errorCode: undefined })
    },
    [patchEntry],
  )

  const retryAllFailed = useCallback(() => {
    const failedIds = new Set(entriesRef.current.filter((e) => e.status === 'error').map((e) => e.id))
    if (failedIds.size === 0) return
    for (const id of failedIds) startedRef.current.delete(id)
    // Mismas reglas que retryEntry (conserva sessionId para reanudar con GET /status),
    // en una sola actualización de estado en vez de N. El planificador de arriba
    // las va promoviendo a 'uploading' de MAX_CONCURRENT_UPLOADS en MAX_CONCURRENT_UPLOADS.
    setEntries((current) =>
      current.map((entry) =>
        failedIds.has(entry.id) ? { ...entry, status: 'queued', error: undefined, errorCode: undefined } : entry,
      ),
    )
  }, [])

  const removeEntry = useCallback((id: string) => {
    startedRef.current.delete(id)
    setEntries((current) => current.filter((entry) => entry.id !== id))
  }, [])

  // CLAUDE.md §7.4: al recuperar conexión, reintenta solo las entradas que
  // fallaron por un problema de red (errorCode null — nunca hubo respuesta
  // real del backend). Un rechazo real del servidor (FileTooLarge, etc.) no
  // se arregla solo porque vuelva la conexión, se deja tal cual para que el
  // usuario decida (sigue teniendo el botón "Reintentar" manual).
  useEffect(() => {
    const onOnline = () => {
      for (const entry of entriesRef.current) {
        if (entry.status === 'error' && entry.errorCode === null) {
          retryEntry(entry.id)
        }
      }
    }
    window.addEventListener('online', onOnline)
    return () => window.removeEventListener('online', onOnline)
  }, [retryEntry])

  const state = useMemo<UploadQueueState>(
    () => ({ entries, isPanelOpen, rateLimitedUntil, activeTarget }),
    [entries, isPanelOpen, rateLimitedUntil, activeTarget],
  )

  // Todas las acciones son estables (no leen estado, solo refs y setters), así que este
  // valor se crea una vez: es lo que evita re-renders al consumirlo (ver arriba).
  const actions = useMemo<UploadQueueActions>(
    () => ({
      openPanel,
      closePanel,
      addFiles,
      addDropped,
      addFolderFiles,
      cancelEntry,
      retryEntry,
      retryAllFailed,
      removeEntry,
    }),
    [openPanel, closePanel, addFiles, addDropped, addFolderFiles, cancelEntry, retryEntry, retryAllFailed, removeEntry],
  )

  return (
    <UploadQueueActionsContext.Provider value={actions}>
      <UploadQueueStateContext.Provider value={state}>{children}</UploadQueueStateContext.Provider>
    </UploadQueueActionsContext.Provider>
  )
}

/** Estado de la cola — cambia en cada tick de progreso: úsalo solo donde se PINTA la cola (panel, bandeja). */
export function useUploadQueueState(): UploadQueueState {
  const context = useContext(UploadQueueStateContext)
  if (!context) {
    throw new Error('useUploadQueueState debe usarse dentro de <UploadQueueProvider>')
  }
  return context
}

/** Acciones de la cola — referencialmente estables: usarlas no re-renderiza al consumidor cuando avanza una subida. */
export function useUploadQueueActions(): UploadQueueActions {
  const context = useContext(UploadQueueActionsContext)
  if (!context) {
    throw new Error('useUploadQueueActions debe usarse dentro de <UploadQueueProvider>')
  }
  return context
}
