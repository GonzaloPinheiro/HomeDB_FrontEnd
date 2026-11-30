import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { ApiErrorCodes } from '@/shared/api/errors'

import { filesKeys } from '../api'
import { runUpload } from './uploadRun'
import { UploadQueueProvider, useUploadQueueActions, useUploadQueueState } from './UploadQueueContext'

// CLAUDE.md §9/GLOSSARY.md: el Provider no es visual, así que se prueba lo que no
// debe romperse sin que lo note el typecheck — que las acciones sigan siendo
// estables (§7.4), que el planificador ascienda `queued`→`uploading` respetando
// MAX_CONCURRENT_UPLOADS, que cancelar/reintentar lleven la contabilidad correcta
// y que las invalidaciones de caché se agrupen. Desde que la "ejecución de subida"
// vive en uploadRun.ts (ver uploadRun.test.ts para sus reglas de negocio), aquí se
// sustituye esa pieza entera por un `runUpload` falso — este archivo no conoce
// sesiones, chunks ni subida directa, solo cómo el Context reacciona a lo que
// `runUpload` le reporta por `callbacks`.
vi.mock('./uploadRun', () => ({ runUpload: vi.fn() }))
const mockedRunUpload = vi.mocked(runUpload)

/** Nunca resuelve hasta que se aborta su signal — como una petición real cancelada. */
function pendingUntilAborted(signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    signal.addEventListener('abort', () => resolve(), { once: true })
  })
}

/**
 * Como el `runUpload` real: al cancelarse, reporta `status: 'cancelled'` por
 * `onUpdate` antes de resolver — el planificador del Context depende de ese
 * cambio de estado para contar el hueco como libre (ver `uploadRun.test.ts`
 * para la regla real de "cancelado" en runUpload).
 */
function pendingUntilCancelled(
  _entry: unknown,
  _deps: unknown,
  callbacks: { onUpdate: (patch: Record<string, unknown>) => void },
  signal: AbortSignal,
): Promise<void> {
  return pendingUntilAborted(signal).then(() => callbacks.onUpdate({ status: 'cancelled', speedBytesPerSec: null }))
}

const TARGET = { folderId: null, folderName: 'Archivos' }

function createFiles(count: number): File[] {
  return Array.from({ length: count }, (_, i) => new File(['contenido'], `archivo-${i}.txt`))
}

let queryClient: QueryClient

function renderQueue() {
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>
      <UploadQueueProvider>{children}</UploadQueueProvider>
    </QueryClientProvider>
  )
  return renderHook(() => ({ state: useUploadQueueState(), actions: useUploadQueueActions() }), { wrapper })
}

beforeEach(() => {
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  mockedRunUpload.mockReset()
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('UploadQueueProvider — acciones y planificador', () => {
  beforeEach(() => {
    mockedRunUpload.mockImplementation(pendingUntilCancelled)
  })

  it('las acciones conservan su identidad mientras el estado cambia', async () => {
    const { result } = renderQueue()
    const initialActions = result.current.actions
    const initialState = result.current.state

    act(() => result.current.actions.openPanel(TARGET))
    act(() => {
      result.current.actions.addFiles(createFiles(2))
    })
    await waitFor(() => expect(result.current.state.entries.map((e) => e.status)).toEqual(['uploading', 'uploading']))

    expect(result.current.state).not.toBe(initialState)
    expect(result.current.actions).toBe(initialActions)
  })

  it('addFiles sin destino explícito usa el que fijó openPanel (y nada antes de fijarlo)', () => {
    const { result } = renderQueue()
    const { addFiles, openPanel } = result.current.actions

    expect(addFiles(createFiles(1))).toBe(0)

    act(() => openPanel(TARGET))
    let queued = 0
    act(() => {
      queued = addFiles(createFiles(3)) // la MISMA función de antes de abrir: lee el destino actual
    })
    expect(queued).toBe(3)
    expect(result.current.state.entries).toHaveLength(3)
  })

  it('MAX_CONCURRENT_UPLOADS limita las entradas "uploading" a la vez', async () => {
    const { result } = renderQueue()
    act(() => result.current.actions.openPanel(TARGET))
    act(() => {
      result.current.actions.addFiles(createFiles(3))
    })
    await waitFor(() =>
      expect(result.current.state.entries.map((e) => e.status)).toEqual(['uploading', 'uploading', 'queued']),
    )
    expect(mockedRunUpload).toHaveBeenCalledTimes(2) // la tercera ni siquiera se ha lanzado
  })

  it('cancelEntry sobre una entrada aún en cola la marca cancelada sin llegar a llamar a runUpload', async () => {
    const { result } = renderQueue()
    act(() => result.current.actions.openPanel(TARGET))
    act(() => {
      result.current.actions.addFiles(createFiles(3)) // MAX_CONCURRENT_UPLOADS = 2: la tercera espera
    })
    await waitFor(() => expect(mockedRunUpload).toHaveBeenCalledTimes(2))

    const queuedEntry = result.current.state.entries[2]
    expect(queuedEntry.status).toBe('queued')
    act(() => result.current.actions.cancelEntry(queuedEntry.id))

    expect(result.current.state.entries[2].status).toBe('cancelled')
    expect(mockedRunUpload).toHaveBeenCalledTimes(2) // nunca llegó a arrancar
  })

  it('cancelEntry sobre una entrada subiendo aborta la señal que recibió runUpload', async () => {
    const capturedSignals: AbortSignal[] = []
    mockedRunUpload.mockImplementation((_entry, _deps, _callbacks, signal) => {
      capturedSignals.push(signal)
      return pendingUntilAborted(signal)
    })
    const { result } = renderQueue()
    act(() => result.current.actions.openPanel(TARGET))
    act(() => {
      result.current.actions.addFiles(createFiles(1))
    })
    await waitFor(() => expect(mockedRunUpload).toHaveBeenCalledTimes(1))

    act(() => result.current.actions.cancelEntry(result.current.state.entries[0].id))
    expect(capturedSignals[0].aborted).toBe(true)
  })

  it('cancelar una entrada subiendo libera su hueco y deja pasar a la siguiente en cola', async () => {
    const { result } = renderQueue()
    act(() => result.current.actions.openPanel(TARGET))
    act(() => {
      result.current.actions.addFiles(createFiles(3))
    })
    await waitFor(() => expect(mockedRunUpload).toHaveBeenCalledTimes(2))
    expect(result.current.state.entries.map((e) => e.status)).toEqual(['uploading', 'uploading', 'queued'])

    act(() => result.current.actions.cancelEntry(result.current.state.entries[0].id))
    await waitFor(() => expect(mockedRunUpload).toHaveBeenCalledTimes(3))
    expect(result.current.state.entries[0].status).toBe('cancelled')
  })

  it('retryAllFailed (capturada antes del fallo) ve las entradas que fallaron después', async () => {
    mockedRunUpload
      .mockImplementationOnce(async (_entry, _deps, callbacks) => {
        callbacks.onUpdate({ status: 'error', error: 'demasiado grande', errorCode: ApiErrorCodes.FileTooLarge })
      })
      .mockImplementation((_entry, _deps, _callbacks, signal) => pendingUntilAborted(signal))

    const { result } = renderQueue()
    const { retryAllFailed, openPanel, addFiles } = result.current.actions

    act(() => openPanel(TARGET))
    act(() => {
      addFiles(createFiles(1))
    })
    await waitFor(() => expect(result.current.state.entries[0]?.status).toBe('error'))

    act(() => retryAllFailed()) // no se vuelve a leer result.current.actions: es la función antigua
    await waitFor(() => expect(result.current.state.entries[0].status).toBe('uploading'))
    expect(mockedRunUpload).toHaveBeenCalledTimes(2)
  })
})

describe('UploadQueueProvider — reintento automático al volver la conexión', () => {
  it('un error con errorCode null (sin respuesta real del backend) se reintenta solo', async () => {
    mockedRunUpload
      .mockImplementationOnce(async (_entry, _deps, callbacks) => {
        callbacks.onUpdate({ status: 'error', error: 'sin conexión', errorCode: null })
      })
      .mockImplementation((_entry, _deps, _callbacks, signal) => pendingUntilAborted(signal))

    const { result } = renderQueue()
    act(() => result.current.actions.openPanel(TARGET))
    act(() => {
      result.current.actions.addFiles(createFiles(1))
    })
    await waitFor(() => expect(result.current.state.entries[0]?.status).toBe('error'))

    act(() => {
      window.dispatchEvent(new Event('online'))
    })
    await waitFor(() => expect(result.current.state.entries[0].status).toBe('uploading'))
    expect(mockedRunUpload).toHaveBeenCalledTimes(2)
  })

  it('un error con un código real de la API (rechazo del servidor) NO se reintenta solo', async () => {
    mockedRunUpload.mockImplementationOnce(async (_entry, _deps, callbacks) => {
      callbacks.onUpdate({ status: 'error', error: 'sin espacio', errorCode: ApiErrorCodes.StorageLocationFull })
    })

    const { result } = renderQueue()
    act(() => result.current.actions.openPanel(TARGET))
    act(() => {
      result.current.actions.addFiles(createFiles(1))
    })
    await waitFor(() => expect(result.current.state.entries[0]?.status).toBe('error'))

    act(() => {
      window.dispatchEvent(new Event('online'))
    })
    await act(async () => {
      await Promise.resolve()
    })
    expect(result.current.state.entries[0].status).toBe('error')
    expect(mockedRunUpload).toHaveBeenCalledTimes(1)
  })
})

describe('UploadQueueProvider — invalidaciones de caché agrupadas', () => {
  /** Pasa el tiempo en pasos cortos, dejando que se resuelvan las promesas entre uno y otro. */
  async function advance(totalMs: number) {
    for (let elapsed = 0; elapsed < totalMs; elapsed += 250) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(250)
      })
    }
  }

  beforeEach(() => {
    vi.useFakeTimers()
    mockedRunUpload.mockImplementation(async (entry, _deps, callbacks) => {
      callbacks.onUploaded(entry.folderId)
      callbacks.onUpdate({ status: 'done', progress: 100, uploadedBytes: entry.file.size, speedBytesPerSec: null })
    })
  })

  it('un solo archivo refresca listado y almacenamiento sin esperar', async () => {
    const spy = vi.spyOn(queryClient, 'invalidateQueries')
    const { result } = renderQueue()

    act(() => result.current.actions.openPanel(TARGET))
    act(() => {
      result.current.actions.addFiles(createFiles(1))
    })
    await advance(1_000)

    expect(result.current.state.entries[0].status).toBe('done')
    const keys = spy.mock.calls.map(([filters]) => JSON.stringify(filters?.queryKey))
    expect(keys).toContain(JSON.stringify(filesKeys.contents(null)))
    expect(keys).toContain(JSON.stringify(filesKeys.storageUsage))
  })

  it('un lote de archivos NO invalida el almacenamiento una vez por archivo', async () => {
    const FILES = 12
    const spy = vi.spyOn(queryClient, 'invalidateQueries')
    const { result } = renderQueue()

    act(() => result.current.actions.openPanel(TARGET))
    act(() => {
      result.current.actions.addFiles(createFiles(FILES))
    })
    await advance(3_000)

    expect(result.current.state.entries.every((e) => e.status === 'done')).toBe(true)
    const storageCalls = spy.mock.calls.filter(
      ([filters]) => JSON.stringify(filters?.queryKey) === JSON.stringify(filesKeys.storageUsage),
    ).length
    expect(storageCalls).toBeGreaterThanOrEqual(1)
    expect(storageCalls).toBeLessThan(FILES) // antes: exactamente FILES (una por archivo)
  })

  it('al terminar el último archivo refresca ya, sin esperar al cierre de la ventana', async () => {
    const spy = vi.spyOn(queryClient, 'invalidateQueries')
    const { result } = renderQueue()

    act(() => result.current.actions.openPanel(TARGET))
    act(() => {
      result.current.actions.addFiles(createFiles(6))
    })
    for (let step = 0; step < 40 && !result.current.state.entries.every((e) => e.status === 'done'); step++) {
      await advance(250)
    }
    expect(result.current.state.entries.every((e) => e.status === 'done')).toBe(true)

    const callsWhenDone = spy.mock.calls.length
    await advance(10_000)
    expect(spy.mock.calls.length).toBe(callsWhenDone) // nada pendiente: el efecto de cola inactiva ya lo vació
  })
})
