import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { ApiError } from '@/shared/api/client'
import { ApiErrorCodes, getErrorMessage } from '@/shared/api/errors'

import { AsyncSemaphore } from './concurrency'
import { DIRECT_UPLOAD_MAX_BYTES, UploadOutcomeUnknownError } from './pipeline'
import type { UploadFileResponse, UploadStatusResponse } from '../types'
import type { ChunkStatus, UploadQueueEntry } from './types'
import { runUpload, type UploadRunCallbacks, type UploadRunDeps } from './uploadRun'

// CLAUDE.md §9/GLOSSARY.md: "ejecución de subida" — el módulo profundo que decide
// cómo sube UN archivo, de principio a fin. Se prueba con llamadas directas a
// `runUpload` y dependencias falsas: sin montar React, sin `act`, sin `renderHook`
// (ese cableado, y el planificador de la cola, se prueba en UploadQueueContext.test.tsx).
// Las llamadas HTTP son un puerto con dos adaptadores (DEEPENING.md): producción en
// pipeline.ts, aquí `vi.fn()` a medida.

const CREATED: UploadFileResponse = {
  id: 7,
  fileName: 'archivo.txt',
  sizeBytes: 9,
  contentType: 'text/plain',
  folderId: null,
  ownerId: 1,
  uploadedAt: '2026-11-22T10:00:00Z',
}

const COMPLETED: UploadStatusResponse = {
  sessionId: 'sesion',
  totalChunks: 1,
  receivedChunks: [1],
  status: 'completed',
  file: null,
  errorCode: null,
}

function fakeEntry(overrides: Partial<UploadQueueEntry> = {}): UploadQueueEntry {
  return {
    id: 'entry-1',
    file: new File(['contenido'], 'archivo.txt'),
    folderId: null,
    folderName: 'Archivos',
    status: 'uploading',
    progress: 0,
    uploadedBytes: 0,
    speedBytesPerSec: null,
    totalChunks: 0,
    chunks: [],
    ...overrides,
  }
}

function fakeDeps(overrides: Partial<UploadRunDeps> = {}): UploadRunDeps {
  return {
    initUploadSession: vi.fn(),
    uploadChunkWithRetry: vi.fn(),
    completeUploadSession: vi.fn(),
    getUploadStatus: vi.fn(),
    uploadSingleFile: vi.fn(),
    limited: (request) => request(),
    resolveFolder: vi.fn(async (parentId: number | null) => parentId),
    onStaleDestination: vi.fn(),
    chunkSlots: new AsyncSemaphore(4),
    directCeilingBytes: { current: DIRECT_UPLOAD_MAX_BYTES },
    onEnterProcessing: vi.fn(() => 0),
    getWaitingEntries: vi.fn(() => 1),
    ...overrides,
  }
}

function recordCallbacks() {
  const updates: Array<Partial<UploadQueueEntry>> = []
  const chunkStatuses: Array<{ index: number; status: ChunkStatus }> = []
  const uploaded: Array<number | null> = []
  const callbacks: UploadRunCallbacks = {
    onUpdate: (patch) => updates.push(patch),
    onChunkStatus: (index, status) => chunkStatuses.push({ index, status }),
    onUploaded: (destinationFolderId) => uploaded.push(destinationFolderId),
  }
  /** Fusiona los patches recibidos hasta ahora, como haría `patchEntry` sobre la fila real. */
  const merged = () => updates.reduce((acc, patch) => ({ ...acc, ...patch }), {} as Partial<UploadQueueEntry>)
  return { callbacks, updates, chunkStatuses, uploaded, merged }
}

/** Una petición que nunca responde, pero que se aborta como lo haría axios al cancelar. */
function pendingUntilAborted(signal: AbortSignal): Promise<never> {
  return new Promise((_resolve, reject) => {
    signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true })
  })
}

afterEach(() => {
  vi.useRealTimers()
})

describe('runUpload — subida directa', () => {
  it('sube en UNA petición: sin sesión, sin chunks, sin complete ni sondeo', async () => {
    const deps = fakeDeps({ uploadSingleFile: vi.fn().mockResolvedValue(CREATED) })
    const { callbacks, merged, uploaded } = recordCallbacks()

    await runUpload(fakeEntry(), deps, callbacks, new AbortController().signal)

    expect(deps.uploadSingleFile).toHaveBeenCalledTimes(1)
    expect(deps.initUploadSession).not.toHaveBeenCalled()
    expect(deps.uploadChunkWithRetry).not.toHaveBeenCalled()
    expect(deps.completeUploadSession).not.toHaveBeenCalled()
    expect(deps.getUploadStatus).not.toHaveBeenCalled()
    expect(merged()).toMatchObject({ status: 'done', progress: 100 })
    expect(uploaded).toEqual([null])
  })

  it('el progreso se acota al tamaño del archivo aunque el envío cuente el sobre multipart', async () => {
    const deps = fakeDeps({
      uploadSingleFile: vi.fn().mockImplementation(async (_file, _folder, _signal, onProgress) => {
        onProgress(1_000_000) // más que los 9 bytes del archivo
        return CREATED
      }),
    })
    const { callbacks, merged } = recordCallbacks()

    await runUpload(fakeEntry(), deps, callbacks, new AbortController().signal)

    expect(merged().status).toBe('done')
    expect(merged().progress).toBe(100)
  })

  it('un corte de red (sin respuesta) queda con errorCode null — lo reintenta solo el efecto de online del Context', async () => {
    const deps = fakeDeps({ uploadSingleFile: vi.fn().mockRejectedValue(new ApiError(null, 'sin conexión')) })
    const { callbacks, merged } = recordCallbacks()

    await runUpload(fakeEntry(), deps, callbacks, new AbortController().signal)

    expect(merged()).toMatchObject({ status: 'error', errorCode: null })
  })

  it('si el cuerpo llegó entero pero no hubo respuesta, el resultado queda DESCONOCIDO (no se reintenta solo)', async () => {
    const deps = fakeDeps({ uploadSingleFile: vi.fn().mockRejectedValue(new UploadOutcomeUnknownError()) })
    const { callbacks, merged } = recordCallbacks()

    await runUpload(fakeEntry(), deps, callbacks, new AbortController().signal)

    const result = merged()
    expect(result.status).toBe('error')
    expect(result.errorCode).toBeUndefined() // ni null (red) ni un código de la API
    expect(result.error).toContain('Revisa la carpeta')
  })

  it('un rechazo síncrono del servidor conserva su código real', async () => {
    const deps = fakeDeps({
      uploadSingleFile: vi
        .fn()
        .mockRejectedValue(
          new ApiError(ApiErrorCodes.InvalidFileExtension, getErrorMessage(ApiErrorCodes.InvalidFileExtension), {
            httpStatus: 400,
          }),
        ),
    })
    const { callbacks, merged } = recordCallbacks()

    await runUpload(fakeEntry(), deps, callbacks, new AbortController().signal)

    expect(merged().errorCode).toBe(ApiErrorCodes.InvalidFileExtension)
  })

  it('cancelar mientras está en vuelo deja la entrada como cancelada', async () => {
    const deps = fakeDeps({
      uploadSingleFile: vi.fn().mockImplementation((_file, _folder, signal) => pendingUntilAborted(signal)),
    })
    const { callbacks, merged } = recordCallbacks()
    const controller = new AbortController()

    const run = runUpload(fakeEntry(), deps, callbacks, controller.signal)
    await new Promise((resolve) => setTimeout(resolve, 0)) // deja que uploadSingleFile llegue a arrancar
    controller.abort()
    await run

    expect(merged().status).toBe('cancelled')
  })

  it('libera su hueco del semáforo global al cancelar, dejando pasar a la siguiente ejecución', async () => {
    const chunkSlots = new AsyncSemaphore(1) // un único hueco: fuerza la serialización
    const second = vi.fn().mockResolvedValue(CREATED)
    const depsA = fakeDeps({
      chunkSlots,
      uploadSingleFile: vi.fn().mockImplementation((_file, _folder, signal) => pendingUntilAborted(signal)),
    })
    const depsB = fakeDeps({ chunkSlots, uploadSingleFile: second })
    const controllerA = new AbortController()

    const runA = runUpload(fakeEntry({ id: 'a' }), depsA, recordCallbacks().callbacks, controllerA.signal)
    const runB = runUpload(fakeEntry({ id: 'b' }), depsB, recordCallbacks().callbacks, new AbortController().signal)
    await new Promise((resolve) => setTimeout(resolve, 0)) // deja que A tome el hueco y B se quede esperando

    expect(second).not.toHaveBeenCalled() // B espera el único hueco, ocupado por A
    controllerA.abort()
    await Promise.all([runA, runB])

    expect(second).toHaveBeenCalledTimes(1)
  })
})

describe('runUpload — límite del servidor menor que el umbral del front', () => {
  const TOO_LARGE = new ApiError(ApiErrorCodes.FileTooLarge, getErrorMessage(ApiErrorCodes.FileTooLarge), {
    httpStatus: 413,
  })

  function depsFallingBackToChunks(overrides: Partial<UploadRunDeps> = {}): UploadRunDeps {
    return fakeDeps({
      uploadSingleFile: vi.fn().mockRejectedValue(TOO_LARGE),
      initUploadSession: vi.fn().mockResolvedValue('sesion'),
      uploadChunkWithRetry: vi.fn().mockResolvedValue(undefined),
      completeUploadSession: vi.fn().mockResolvedValue(undefined),
      getUploadStatus: vi.fn().mockResolvedValue(COMPLETED),
      ...overrides,
    })
  }

  it('un 413 de la vía directa cae al camino por chunks en vez de fallar', async () => {
    const deps = depsFallingBackToChunks()
    const { callbacks, merged } = recordCallbacks()

    await runUpload(fakeEntry(), deps, callbacks, new AbortController().signal)

    expect(deps.uploadSingleFile).toHaveBeenCalledTimes(1)
    expect(deps.initUploadSession).toHaveBeenCalledTimes(1)
    expect(deps.completeUploadSession).toHaveBeenCalledTimes(1)
    expect(merged().status).toBe('done')
  })

  it('aprende el techo: una segunda ejecución con el mismo tamaño ya va directa por chunks', async () => {
    const directCeilingBytes = { current: DIRECT_UPLOAD_MAX_BYTES }
    const deps1 = depsFallingBackToChunks({ directCeilingBytes })
    await runUpload(fakeEntry({ id: 'a' }), deps1, recordCallbacks().callbacks, new AbortController().signal)
    expect(deps1.uploadSingleFile).toHaveBeenCalledTimes(1)

    // Misma celda `directCeilingBytes`, ya bajada por la ejecución anterior.
    const secondDirect = vi.fn().mockResolvedValue(CREATED)
    const deps2 = depsFallingBackToChunks({ directCeilingBytes, uploadSingleFile: secondDirect })
    await runUpload(fakeEntry({ id: 'b' }), deps2, recordCallbacks().callbacks, new AbortController().signal)

    expect(secondDirect).not.toHaveBeenCalled()
    expect(deps2.initUploadSession).toHaveBeenCalledTimes(1)
  })

  it('si era el máximo del usuario, el camino por chunks lo rechaza con el mismo código y la ejecución queda en error', async () => {
    const deps = depsFallingBackToChunks({ initUploadSession: vi.fn().mockRejectedValue(TOO_LARGE) })
    const { callbacks, merged } = recordCallbacks()

    await runUpload(fakeEntry(), deps, callbacks, new AbortController().signal)

    expect(deps.initUploadSession).toHaveBeenCalledTimes(1)
    expect(merged()).toMatchObject({ status: 'error', errorCode: ApiErrorCodes.FileTooLarge })
  })

  it('cualquier otro rechazo de la vía directa NO cae a chunks', async () => {
    const deps = depsFallingBackToChunks({
      uploadSingleFile: vi
        .fn()
        .mockRejectedValue(new ApiError(ApiErrorCodes.StorageLimitExceeded, 'cuota', { httpStatus: 413 })),
    })
    const { callbacks, merged } = recordCallbacks()

    await runUpload(fakeEntry(), deps, callbacks, new AbortController().signal)

    expect(deps.initUploadSession).not.toHaveBeenCalled()
    expect(merged().errorCode).toBe(ApiErrorCodes.StorageLimitExceeded)
  })
})

describe('runUpload — subida por partes', () => {
  beforeEach(() => vi.useFakeTimers())

  /** Pasa el tiempo en pasos cortos, dejando que se resuelvan las promesas entre uno y otro. */
  async function advance(totalMs: number) {
    for (let elapsed = 0; elapsed < totalMs; elapsed += 250) {
      await vi.advanceTimersByTimeAsync(250)
    }
  }

  it('sesión nueva: envía el chunk, encola el ensamblado y espera a que termine', async () => {
    const deps = fakeDeps({
      directCeilingBytes: { current: 0 }, // fuerza la vía por chunks aunque el archivo sea pequeño
      initUploadSession: vi.fn().mockResolvedValue('sesion-1'),
      uploadChunkWithRetry: vi.fn().mockResolvedValue(undefined),
      completeUploadSession: vi.fn().mockResolvedValue(undefined),
      getUploadStatus: vi.fn().mockResolvedValue(COMPLETED),
    })
    const { callbacks, merged, uploaded } = recordCallbacks()

    const run = runUpload(fakeEntry(), deps, callbacks, new AbortController().signal)
    await advance(3_000)
    await run

    expect(deps.uploadChunkWithRetry).toHaveBeenCalledTimes(1)
    expect(deps.completeUploadSession).toHaveBeenCalledTimes(1)
    expect(merged().status).toBe('done')
    expect(uploaded).toEqual([null])
  })

  it('reanudar con todos los chunks ya recibidos no reenvía ninguno, pero sigue hasta completar', async () => {
    const deps = fakeDeps({
      getUploadStatus: vi
        .fn()
        .mockResolvedValueOnce({ ...COMPLETED, status: 'inProgress' }) // consulta de reanudación
        .mockResolvedValue(COMPLETED), // sondeo tras `complete`
      completeUploadSession: vi.fn().mockResolvedValue(undefined),
      uploadChunkWithRetry: vi.fn().mockResolvedValue(undefined),
    })
    const { callbacks, merged } = recordCallbacks()

    const run = runUpload(fakeEntry({ sessionId: 'sesion-existente', totalChunks: 1 }), deps, callbacks, new AbortController().signal)
    await advance(3_000)
    await run

    expect(deps.uploadChunkWithRetry).not.toHaveBeenCalled() // el único chunk ya estaba
    expect(deps.completeUploadSession).toHaveBeenCalledTimes(1)
    expect(merged().status).toBe('done')
  })

  it("reanudar una sesión ya 'processing' no reenvía chunks ni repite complete", async () => {
    const deps = fakeDeps({
      getUploadStatus: vi
        .fn()
        .mockResolvedValueOnce({ ...COMPLETED, status: 'processing' })
        .mockResolvedValue(COMPLETED),
    })
    const { callbacks, merged } = recordCallbacks()

    const run = runUpload(fakeEntry({ sessionId: 'sesion-existente', totalChunks: 1 }), deps, callbacks, new AbortController().signal)
    await advance(3_000)
    await run

    expect(deps.uploadChunkWithRetry).not.toHaveBeenCalled()
    expect(deps.completeUploadSession).not.toHaveBeenCalled()
    expect(merged().status).toBe('done')
  })

  it("reanudar una sesión ya 'completed' no vuelve a tocar el servidor salvo la consulta de reanudación", async () => {
    const deps = fakeDeps({ getUploadStatus: vi.fn().mockResolvedValue(COMPLETED) })
    const { callbacks, merged } = recordCallbacks()

    await runUpload(fakeEntry({ sessionId: 'sesion-existente', totalChunks: 1 }), deps, callbacks, new AbortController().signal)

    expect(deps.getUploadStatus).toHaveBeenCalledTimes(1)
    expect(deps.uploadChunkWithRetry).not.toHaveBeenCalled()
    expect(deps.completeUploadSession).not.toHaveBeenCalled()
    expect(merged().status).toBe('done')
  })

  it("una sesión 'cancelled' al reanudar descarta el sessionId para que el siguiente reintento empiece de cero", async () => {
    const deps = fakeDeps({
      getUploadStatus: vi
        .fn()
        .mockResolvedValue({ ...COMPLETED, status: 'cancelled', errorCode: ApiErrorCodes.AssembledFileSizeMismatch }),
    })
    const { callbacks, merged } = recordCallbacks()

    await runUpload(fakeEntry({ sessionId: 'sesion-existente', totalChunks: 1 }), deps, callbacks, new AbortController().signal)

    const result = merged()
    expect(result.status).toBe('error')
    expect(result.errorCode).toBe(ApiErrorCodes.AssembledFileSizeMismatch)
    expect(result.sessionId).toBeUndefined()
    expect(result.totalChunks).toBe(0)
  })

  it('una sesión que ya no está activa (1020/1018) también descarta el sessionId', async () => {
    const deps = fakeDeps({
      getUploadStatus: vi.fn().mockRejectedValue(
        new ApiError(ApiErrorCodes.UploadSessionNotActive, getErrorMessage(ApiErrorCodes.UploadSessionNotActive), {
          httpStatus: 409,
        }),
      ),
    })
    const { callbacks, merged } = recordCallbacks()

    await runUpload(fakeEntry({ sessionId: 'sesion-existente', totalChunks: 1 }), deps, callbacks, new AbortController().signal)

    const result = merged()
    expect(result.errorCode).toBe(ApiErrorCodes.UploadSessionNotActive)
    expect(result.sessionId).toBeUndefined()
  })

  it('cancelar mientras se envían los chunks deja la entrada como cancelada', async () => {
    const deps = fakeDeps({
      directCeilingBytes: { current: 0 },
      initUploadSession: vi.fn().mockResolvedValue('sesion-1'),
      uploadChunkWithRetry: vi.fn().mockImplementation((_s, _n, _b, signal) => pendingUntilAborted(signal)),
    })
    const { callbacks, merged } = recordCallbacks()
    const controller = new AbortController()

    const run = runUpload(fakeEntry(), deps, callbacks, controller.signal)
    await advance(100)
    controller.abort()
    await run

    expect(merged().status).toBe('cancelled')
  })

  it.each([ApiErrorCodes.StorageLocationUnavailable, ApiErrorCodes.StorageLocationFull])(
    'una sesión cancelada en segundo plano con %s se reporta con su mensaje real',
    async (errorCode) => {
      const deps = fakeDeps({
        directCeilingBytes: { current: 0 },
        initUploadSession: vi.fn().mockResolvedValue('sesion-1'),
        uploadChunkWithRetry: vi.fn().mockResolvedValue(undefined),
        completeUploadSession: vi.fn().mockResolvedValue(undefined),
        getUploadStatus: vi.fn().mockResolvedValue({ ...COMPLETED, status: 'cancelled', errorCode }),
      })
      const { callbacks, merged } = recordCallbacks()

      const run = runUpload(fakeEntry(), deps, callbacks, new AbortController().signal)
      await advance(3_000)
      await run

      const result = merged()
      expect(result.status).toBe('error')
      expect(result.errorCode).toBe(errorCode)
      expect(result.error).toBe(getErrorMessage(errorCode))
      expect(result.sessionId).toBeUndefined()
    },
  )
})

describe('runUpload — destino de carpeta (subida de carpetas)', () => {
  it('resuelve la carpeta de subPath y la reporta en la fila', async () => {
    const deps = fakeDeps({
      uploadSingleFile: vi.fn().mockResolvedValue(CREATED),
      resolveFolder: vi.fn().mockResolvedValue(42),
    })
    const { callbacks, merged, uploaded } = recordCallbacks()

    await runUpload(fakeEntry({ subPath: ['Fotos'] }), deps, callbacks, new AbortController().signal)

    expect(deps.resolveFolder).toHaveBeenCalledWith(null, ['Fotos'], expect.anything())
    expect(merged().resolvedFolderId).toBe(42)
    expect(uploaded).toEqual([42])
  })

  it('si el destino ya no existe (FolderNotFound), olvida lo que el resolvedor recordaba y descarta resolvedFolderId', async () => {
    const deps = fakeDeps({
      resolveFolder: vi
        .fn()
        .mockRejectedValue(
          new ApiError(ApiErrorCodes.FolderNotFound, getErrorMessage(ApiErrorCodes.FolderNotFound), {
            httpStatus: 404,
          }),
        ),
    })
    const { callbacks, merged } = recordCallbacks()

    await runUpload(fakeEntry({ subPath: ['Fotos'] }), deps, callbacks, new AbortController().signal)

    expect(deps.onStaleDestination).toHaveBeenCalledTimes(1)
    const result = merged()
    expect(result.status).toBe('error')
    expect(result.errorCode).toBe(ApiErrorCodes.FolderNotFound)
    expect(result.resolvedFolderId).toBeUndefined()
  })

  it('una carpeta ya resuelta antes (resolvedFolderId presente) no vuelve a consultarse', async () => {
    const deps = fakeDeps({ uploadSingleFile: vi.fn().mockResolvedValue(CREATED) })
    const { callbacks } = recordCallbacks()

    await runUpload(fakeEntry({ subPath: ['Fotos'], resolvedFolderId: 9 }), deps, callbacks, new AbortController().signal)

    expect(deps.resolveFolder).not.toHaveBeenCalled()
    expect(deps.uploadSingleFile).toHaveBeenCalledWith(expect.anything(), 9, expect.anything(), expect.anything())
  })
})
