import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { ApiError, api } from '@/shared/api/client'
import { ApiErrorCodes } from '@/shared/api/errors'
import type { ApiObjResponse } from '@/shared/types/api'

import {
  fetchTorrentPage,
  TORRENTS_PAGE_SIZE,
  torrentKeys,
  useAddMagnet,
  useCancelTorrent,
  useDeleteTorrent,
} from './api'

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
