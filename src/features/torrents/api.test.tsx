import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { toast } from 'sonner'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { ApiError, api } from '@/shared/api/client'
import { ApiErrorCodes } from '@/shared/api/errors'
import type { ApiObjResponse } from '@/shared/types/api'

import {
  fetchTorrentPage,
  TORRENTS_POLL_MS,
  TORRENTS_PAGE_SIZE,
  torrentKeys,
  useAddMagnet,
  useBulkTorrentAction,
  useCancelTorrent,
  useDeleteTorrent,
  useDeleteTorrentFiles,
  useOrganizeTorrent,
  usePreviewOrganize,
  useSeries,
  useTorrentFiles,
  useTorrents,
} from './api'
import { toTorrent } from './mapping'
import type { OrganizeRequest } from './organize'
import { torrentDtoSchema } from './schemas'

afterEach(() => {
  vi.restoreAllMocks()
})

function envelope<T>(data: T): ApiObjResponse<T> {
  return { result: true, data, errorCode: null, errorMessage: null }
}

function failure(errorCode: number): ApiObjResponse<null> {
  return { result: false, data: null, errorCode, errorMessage: 'texto en inglés del backend' }
}

const WIRE = {
  id: 7,
  infoHash: '0123456789abcdef0123456789abcdef01234567',
  name: 'Ejemplo',
  type: 1,
  phase: 1,
  destinationLocationKey: 'media',
  errorMessage: null,
  ownerId: 3,
  createdAt: '2026-12-08T10:00:00Z',
  updatedAt: '2026-12-08T10:00:00Z',
  progress: null,
  sizeBytes: null,
  downloadSpeedBytes: null,
}

function createWrapper() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  )
  return { queryClient, wrapper }
}

describe('fetchTorrentPage', () => {
  it('pide la primera página con el tamaño máximo del backend y valida la respuesta', async () => {
    const get = vi.spyOn(api, 'get').mockResolvedValue({
      data: envelope({ items: [WIRE], totalCount: 1, page: 1, pageSize: 200, totalPages: 1 }),
    })

    const page = await fetchTorrentPage()

    expect(get).toHaveBeenCalledWith('/torrents', { params: { page: 1, pageSize: TORRENTS_PAGE_SIZE } })
    expect(TORRENTS_PAGE_SIZE).toBe(200)
    expect(page.items[0]).toMatchObject({ id: 7, phase: 'queued', type: 'media' })
  })

  it('un envelope con result:false lanza un ApiError con el mensaje mapeado', async () => {
    vi.spyOn(api, 'get').mockResolvedValue({ data: failure(ApiErrorCodes.Unauthorized) })
    await expect(fetchTorrentPage()).rejects.toMatchObject({ errorCode: ApiErrorCodes.Unauthorized })
  })
})

describe('useAddMagnet', () => {
  it('envía { magnet } a POST /torrents/magnet, valida el torrent devuelto y refresca la lista', async () => {
    const post = vi.spyOn(api, 'post').mockResolvedValue({ data: envelope(WIRE) })
    const { queryClient, wrapper } = createWrapper()
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries')

    const { result } = renderHook(() => useAddMagnet(), { wrapper })
    let torrent: Awaited<ReturnType<typeof result.current.mutateAsync>> | undefined
    await act(async () => {
      torrent = await result.current.mutateAsync('magnet:?xt=urn:btih:0123456789abcdef0123456789abcdef01234567')
    })

    expect(post).toHaveBeenCalledWith('/torrents/magnet', {
      magnet: 'magnet:?xt=urn:btih:0123456789abcdef0123456789abcdef01234567',
    })
    expect(torrent).toMatchObject({ id: 7, phase: 'queued' })
    expect(invalidate).toHaveBeenCalledWith({ queryKey: torrentKeys.list() })
  })

  it('propaga el código de error (1030 / 1031) sin toast propio: lo pinta el formulario junto al campo', async () => {
    vi.spyOn(api, 'post').mockResolvedValue({ data: failure(ApiErrorCodes.TorrentAlreadyExists) })
    const { wrapper } = createWrapper()

    const { result } = renderHook(() => useAddMagnet(), { wrapper })
    await act(async () => {
      await result.current.mutateAsync('magnet:?xt=urn:btih:x').catch(() => undefined)
    })

    await waitFor(() => expect(result.current.isError).toBe(true))
    expect(result.current.error).toBeInstanceOf(ApiError)
    expect((result.current.error as ApiError).errorCode).toBe(ApiErrorCodes.TorrentAlreadyExists)
  })
})

describe('useCancelTorrent / useDeleteTorrent', () => {
  it('cancelar llama a POST /torrents/{id}/cancel y refresca la lista', async () => {
    const post = vi.spyOn(api, 'post').mockResolvedValue({ data: envelope({ ...WIRE, phase: 5 }) })
    const { queryClient, wrapper } = createWrapper()
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries')

    const { result } = renderHook(() => useCancelTorrent(), { wrapper })
    await act(async () => {
      await result.current.mutateAsync(7)
    })

    expect(post).toHaveBeenCalledWith('/torrents/7/cancel')
    expect(invalidate).toHaveBeenCalledWith({ queryKey: torrentKeys.list() })
  })

  it('borrar llama a DELETE /torrents/{id}', async () => {
    const del = vi.spyOn(api, 'delete').mockResolvedValue({ data: envelope({ ...WIRE, phase: 3 }) })
    const { wrapper } = createWrapper()

    const { result } = renderHook(() => useDeleteTorrent(), { wrapper })
    await act(async () => {
      await result.current.mutateAsync(7)
    })

    expect(del).toHaveBeenCalledWith('/torrents/7')
  })

  it('un 409 por fase no válida también refresca la lista: probablemente estaba desactualizada', async () => {
    vi.spyOn(api, 'post').mockResolvedValue({ data: failure(ApiErrorCodes.TorrentInvalidPhase) })
    const { queryClient, wrapper } = createWrapper()
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries')

    const { result } = renderHook(() => useCancelTorrent(), { wrapper })
    await act(async () => {
      await result.current.mutateAsync(7).catch(() => undefined)
    })

    expect(invalidate).toHaveBeenCalledWith({ queryKey: torrentKeys.list() })
  })
})

describe('useTorrents', () => {
  const page = (...phases: number[]) => ({
    data: envelope({
      items: phases.map((phase, index) => ({ ...WIRE, id: index + 1, phase })),
      totalCount: phases.length,
      page: 1,
      pageSize: 200,
      totalPages: 1,
    }),
  })

  it('entrega los torrents ya con el modelo de pantalla (estado y huecos a null)', async () => {
    vi.spyOn(api, 'get').mockResolvedValue(page(1, 4))
    const { wrapper } = createWrapper()

    const { result } = renderHook(() => useTorrents(), { wrapper })

    await waitFor(() => expect(result.current.data).toHaveLength(2))
    expect(result.current.data?.[0]).toMatchObject({ id: 1, status: 'queued', sizeBytes: null })
    expect(result.current.data?.[1].status).toBe('error')
  })

  it('un torrent descargando llega con el progreso en 0-100, el tamaño, la velocidad y la estimación', async () => {
    const live = { ...WIRE, phase: 2, progress: 0.5, sizeBytes: 1000, downloadSpeedBytes: 10 }
    vi.spyOn(api, 'get').mockResolvedValue({
      data: envelope({ items: [live], totalCount: 1, page: 1, pageSize: 200, totalPages: 1 }),
    })
    const { wrapper } = createWrapper()

    const { result } = renderHook(() => useTorrents(), { wrapper })

    await waitFor(() => expect(result.current.data).toHaveLength(1))
    expect(result.current.data?.[0]).toMatchObject({
      status: 'downloading',
      progressPercent: 50,
      sizeBytes: 1000,
      downloadBytesPerSec: 10,
      etaSeconds: 50,
    })
  })

  it('sondea cada TORRENTS_POLL_MS solo mientras algún torrent está en cola o descargando', async () => {
    vi.spyOn(api, 'get').mockResolvedValue(page(1))
    const { queryClient, wrapper } = createWrapper()
    renderHook(() => useTorrents(), { wrapper })
    await waitFor(() => expect(queryClient.getQueryData(torrentKeys.list())).toBeDefined())

    // El intervalo es una opción del observador (el hook montado), no de la query
    const interval = queryClient.getQueryCache().find({ queryKey: torrentKeys.list() })?.observers[0]?.options
      .refetchInterval
    expect(typeof interval).toBe('function')
    const poll = interval as (query: { state: { data: unknown } }) => number | false
    const stateWith = (...statuses: string[]) => ({ state: { data: statuses.map((status) => ({ status })) } })

    expect(poll(stateWith('queued', 'downloaded'))).toBe(TORRENTS_POLL_MS)
    expect(poll(stateWith('downloading'))).toBe(TORRENTS_POLL_MS)
    expect(poll(stateWith('downloaded', 'error', 'cancelled'))).toBe(false)
    expect(poll({ state: { data: undefined } })).toBe(false)
  })
})

describe('useTorrentFiles', () => {
  const FILE = { path: 'e01.mkv', sizeBytes: 10, kind: 1, season: 1, episode: 1, episodeEnd: null }

  it('pide los archivos del torrent terminado', async () => {
    const get = vi.spyOn(api, 'get').mockResolvedValue({ data: envelope([FILE]) })
    const { wrapper } = createWrapper()
    const { result } = renderHook(() => useTorrentFiles(3, true), { wrapper })

    await waitFor(() => expect(result.current.data).toEqual([{ ...FILE, kind: 'video' }]))
    expect(get).toHaveBeenCalledWith('/torrents/3/files')
  })

  it('sin terminar no pide nada: el backend daría 409 (§5.4)', () => {
    const get = vi.spyOn(api, 'get')
    const { wrapper } = createWrapper()
    renderHook(() => useTorrentFiles(3, false), { wrapper })
    expect(get).not.toHaveBeenCalled()
  })
})

describe('organizar', () => {
  const REQUEST: OrganizeRequest = {
    type: 1,
    title: 'Alien',
    year: 1979,
    tmdbId: null,
    versionLabel: null,
    files: [{ path: 'a.mkv', season: null, episode: null, episodeEnd: null, language: null, forced: false, sdh: false }],
    delete: ['info.nfo'],
  }

  it('la vista previa manda el cuerpo tal cual y devuelve los destinos', async () => {
    const moves = [{ from: 'a.mkv', to: 'peliculas/Alien (1979)/Alien (1979).mkv', exists: true }]
    const post = vi.spyOn(api, 'post').mockResolvedValue({ data: envelope(moves) })
    const { wrapper } = createWrapper()
    const { result } = renderHook(() => usePreviewOrganize(), { wrapper })

    expect(await act(() => result.current.mutateAsync({ torrentId: 7, request: REQUEST }))).toEqual(moves)
    expect(post).toHaveBeenCalledWith('/torrents/7/organize/preview', REQUEST)
  })

  it('organizar avisa con el resumen y refresca lista, archivos y series', async () => {
    const post = vi.spyOn(api, 'post').mockResolvedValue({ data: envelope({ phase: 7, remainingFiles: [] }) })
    const success = vi.spyOn(toast, 'success')
    const { queryClient, wrapper } = createWrapper()
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries')
    const { result } = renderHook(() => useOrganizeTorrent(), { wrapper })

    await act(() => result.current.mutateAsync({ torrentId: 7, request: REQUEST }))

    expect(post).toHaveBeenCalledWith('/torrents/7/organize', REQUEST)
    expect(success).toHaveBeenCalledExactlyOnceWith('1 archivo organizado y 1 borrado')
    expect(invalidate).toHaveBeenCalledWith({ queryKey: torrentKeys.all })
  })

  it('al fallar también refresca: puede haber movido los archivos y fallado al borrar (§5.4)', async () => {
    vi.spyOn(api, 'post').mockResolvedValue({ data: failure(ApiErrorCodes.InternalError) })
    const { queryClient, wrapper } = createWrapper()
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries')
    const { result } = renderHook(() => useOrganizeTorrent(), { wrapper })

    await act(() => result.current.mutateAsync({ torrentId: 7, request: REQUEST }).catch(() => undefined))

    expect(invalidate).toHaveBeenCalledWith({ queryKey: torrentKeys.all })
  })

  it.each([
    [0, 'Marcado como organizado'],
    [1, '1 archivo borrado'],
    [3, '3 archivos borrados'],
  ])('borrar %i archivos: DELETE de los archivos, no del torrent', async (count, message) => {
    const remove = vi.spyOn(api, 'delete').mockResolvedValue({ data: envelope({ phase: 7, remainingFiles: [] }) })
    const success = vi.spyOn(toast, 'success')
    const { queryClient, wrapper } = createWrapper()
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries')
    const { result } = renderHook(() => useDeleteTorrentFiles(), { wrapper })

    await act(() => result.current.mutateAsync({ torrentId: 7, count }))

    expect(remove).toHaveBeenCalledExactlyOnceWith('/torrents/7/files')
    expect(success).toHaveBeenCalledWith(message)
    expect(invalidate).toHaveBeenCalledWith({ queryKey: torrentKeys.all })
  })

  it('las series solo se piden si hacen falta', async () => {
    const get = vi.spyOn(api, 'get').mockResolvedValue({ data: envelope([{ title: 'Dark', year: 2017, tmdbId: null }]) })
    const { wrapper } = createWrapper()
    const { result, rerender } = renderHook(({ enabled }) => useSeries(enabled), { wrapper, initialProps: { enabled: false } })
    expect(get).not.toHaveBeenCalled()

    rerender({ enabled: true })
    await waitFor(() => expect(result.current.data).toEqual([{ title: 'Dark', year: 2017, tmdbId: null }]))
    expect(get).toHaveBeenCalledWith('/media/series')
  })
})

describe('useBulkTorrentAction', () => {
  const torrent = (id: number, name: string) => toTorrent(torrentDtoSchema.parse({ ...WIRE, id, name }))
  const BOTH = [torrent(7, 'Uno'), torrent(8, 'Dos')]

  it('cancelar: una petición por torrent, un solo aviso y la lista se refresca', async () => {
    const post = vi.spyOn(api, 'post').mockResolvedValue({ data: envelope({ ...WIRE, phase: 5 }) })
    const success = vi.spyOn(toast, 'success')
    const { queryClient, wrapper } = createWrapper()
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries')
    const { result } = renderHook(() => useBulkTorrentAction('cancel'), { wrapper })

    await act(() => result.current.mutateAsync(BOTH))

    expect(post.mock.calls.map(([url]) => url)).toEqual(['/torrents/7/cancel', '/torrents/8/cancel'])
    expect(success).toHaveBeenCalledExactlyOnceWith('2 descargas canceladas')
    expect(invalidate).toHaveBeenCalledWith({ queryKey: torrentKeys.list() })
  })

  it('eliminar con un fallo: intenta el resto, lo resume en español y dice cuál falló', async () => {
    const remove = vi
      .spyOn(api, 'delete')
      .mockRejectedValueOnce(
        new ApiError(ApiErrorCodes.TorrentInvalidPhase, 'Esta acción no se puede hacer con el torrent en su estado actual'),
      )
      .mockResolvedValueOnce({ data: envelope({ ...WIRE, id: 8 }) })
    const error = vi.spyOn(toast, 'error')
    const { wrapper } = createWrapper()
    const { result } = renderHook(() => useBulkTorrentAction('remove'), { wrapper })

    const outcome = await act(() => result.current.mutateAsync(BOTH))

    expect(remove).toHaveBeenCalledTimes(2)
    expect(outcome.succeeded.map((item) => item.id)).toEqual([8])
    expect(error).toHaveBeenCalledExactlyOnceWith(
      '1 torrent eliminado, pero 1 no se pudo eliminar — "Uno": Esta acción no se puede hacer con el torrent en su estado actual',
    )
  })
})
