import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { z } from 'zod'

import { api, toApiError, unwrap } from '@/shared/api/client'
import { describeBulkOutcome, runBulk } from '@/shared/lib/bulk'
import type { ApiObjResponse } from '@/shared/types/api'

import { toTorrent } from './mapping'
import { describeOrganized, type OrganizeRequest } from './organize'
import { hasActiveTorrents } from './presentation'
import {
  organizeMoveSchema,
  seriesSchema,
  torrentDtoSchema,
  torrentFileSchema,
  torrentPageSchema,
  type TorrentDto,
  type TorrentPage,
} from './schemas'
import type { Torrent } from './types'

// CLAUDE.md §6.19, §7.1: único punto de acceso a datos de Torrents — los
// componentes solo conocen estos hooks.
//
// Todo es real (§5.4). `useTorrents` convierte el DTO del backend al modelo de pantalla
// (`mapping.ts`).

export const torrentKeys = {
  all: ['torrents'] as const,
  list: () => [...torrentKeys.all, 'list'] as const,
  files: (torrentId: number) => [...torrentKeys.all, 'files', torrentId] as const,
  series: () => [...torrentKeys.all, 'series'] as const,
}

/** Máximo que admite el backend por página (`GetTorrentsRequestDto`, `[Range(1, 200)]`). */
export const TORRENTS_PAGE_SIZE = 200

/**
 * Cada cuánto se vuelve a pedir la lista mientras algún torrent está en curso
 * (cola, descargando o moviendo, §7.9). 12 peticiones/min, muy por debajo del limitador global del
 * backend (§7.4); sin torrents activos no se sondea.
 */
export const TORRENTS_POLL_MS = 5_000

/**
 * GET /torrents — módulo `Torrents`, sin exigir rol Admin: quien lo tiene ve los
 * torrents de TODOS los usuarios (§5.4). Orden fijo del backend: el más reciente primero.
 *
 * PENDIENTE (CLAUDE.md §5.4): se pide UNA sola página, la más grande que admite el
 * backend (200). La pantalla no tiene paginación; con más de 200 torrents los más
 * antiguos no se verían. En un servidor casero no se espera llegar, pero `totalCount`
 * permite avisarlo si ocurre.
 */
export async function fetchTorrentPage(): Promise<TorrentPage> {
  const response = await api.get<ApiObjResponse<unknown>>('/torrents', {
    params: { page: 1, pageSize: TORRENTS_PAGE_SIZE },
  })
  return torrentPageSchema.parse(unwrap(response.data))
}

function toastError(error: unknown): void {
  toast.error(toApiError(error).message)
}

/**
 * POST /torrents/magnet — `{ magnet }`. NO muestra toast de error por su cuenta: quien
 * la usa (el modal de añadir) pinta 1030 y 1031 junto al campo y el resto como toast,
 * igual que el formulario de perfil (§6.20). Con un infohash ya `Failed`/`Cancelled`
 * el backend reutiliza la fila en vez de dar 409 (§5.4), así que también sirve de
 * «reintentar» si se tiene el enlace.
 */
export function useAddMagnet() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (magnet: string): Promise<TorrentDto> => {
      const response = await api.post<ApiObjResponse<unknown>>('/torrents/magnet', { magnet })
      return torrentDtoSchema.parse(unwrap(response.data))
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: torrentKeys.list() })
    },
  })
}

async function cancelTorrent(torrentId: number): Promise<TorrentDto> {
  const response = await api.post<ApiObjResponse<unknown>>(`/torrents/${torrentId}/cancel`)
  return torrentDtoSchema.parse(unwrap(response.data))
}

async function deleteTorrent(torrentId: number): Promise<TorrentDto> {
  const response = await api.delete<ApiObjResponse<unknown>>(`/torrents/${torrentId}`)
  return torrentDtoSchema.parse(unwrap(response.data))
}

/**
 * POST /torrents/{id}/cancel — solo con fase `queued` o `downloading` (si no, 409/1033).
 * El backend cambia la fase a `Cancelled` y es su servicio en segundo plano quien, en la
 * siguiente pasada (unos segundos), quita el torrent del motor y borra lo parcial (§5.4).
 */
export function useCancelTorrent() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: cancelTorrent,
    // Un 404/409 suele significar que la lista estaba desactualizada: se refresca también al fallar
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: torrentKeys.list() })
    },
    onError: toastError,
  })
}

/**
 * DELETE /torrents/{id} — solo con fase distinta de `queued`/`downloading` (409/1033: hay
 * que cancelar antes). Borra el REGISTRO; no toca los archivos descargados (§5.4).
 */
export function useDeleteTorrent() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: deleteTorrent,
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: torrentKeys.list() })
    },
    onError: toastError,
  })
}

export type TorrentBulkAction = 'cancel' | 'remove'

const BULK_ACTIONS = {
  cancel: {
    run: cancelTorrent,
    verb: 'cancelar',
    done: (count: number) => (count === 1 ? '1 descarga cancelada' : `${count} descargas canceladas`),
  },
  remove: {
    run: deleteTorrent,
    verb: 'eliminar',
    done: (count: number) => (count === 1 ? '1 torrent eliminado' : `${count} torrents eliminados`),
  },
}

/**
 * Cancelar o eliminar varios a la vez. No hay endpoint por lote: una petición por torrent
 * (`runBulk`) y UN solo toast con el resumen (§6.11); un fallo no impide intentar los demás.
 */
export function useBulkTorrentAction(action: TorrentBulkAction) {
  const queryClient = useQueryClient()
  const { run, verb, done } = BULK_ACTIONS[action]
  return useMutation({
    mutationFn: (torrents: Torrent[]) =>
      runBulk(torrents, async (torrent) => {
        await run(torrent.id)
      }),
    onSuccess: (result) => {
      const outcome = describeBulkOutcome(result, { done, verb }, (error) => toApiError(error).message)
      if (outcome.ok) toast.success(outcome.message)
      else toast.error(outcome.message)
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: torrentKeys.list() })
    },
  })
}

/**
 * Lista de torrents como los pinta la pantalla. Mientras alguno esté en curso
 * se vuelve a pedir cada `TORRENTS_POLL_MS` (§7.9) para ver el cambio de fase; sin torrents
 * en curso no se sondea (el refresco al volver a la ventana sigue activo).
 */
export function useTorrents() {
  return useQuery({
    queryKey: torrentKeys.list(),
    queryFn: async () => (await fetchTorrentPage()).items.map(toTorrent),
    refetchInterval: (query) => (hasActiveTorrents(query.state.data) ? TORRENTS_POLL_MS : false),
  })
}

/**
 * GET /torrents/{id}/files. `enabled`: solo con el torrent terminado; antes el backend responde
 * 409 (§5.4). Sin organizar y sin archivos en el disco da 1035, no una lista vacía.
 */
export function useTorrentFiles(torrentId: number, enabled: boolean) {
  return useQuery({
    queryKey: torrentKeys.files(torrentId),
    queryFn: async () => {
      const response = await api.get<ApiObjResponse<unknown>>(`/torrents/${torrentId}/files`)
      return z.array(torrentFileSchema).parse(unwrap(response.data))
    },
    enabled,
  })
}

/** GET /media/series — las series que ya existen, para añadirles capítulos sin crear otra carpeta. */
export function useSeries(enabled: boolean) {
  return useQuery({
    queryKey: torrentKeys.series(),
    queryFn: async () => {
      const response = await api.get<ApiObjResponse<unknown>>('/media/series')
      return z.array(seriesSchema).parse(unwrap(response.data))
    },
    enabled,
  })
}

type OrganizeVariables = { torrentId: number; request: OrganizeRequest }

/** POST /torrents/{id}/organize/preview — adónde iría cada archivo. No toca nada. */
export function usePreviewOrganize() {
  return useMutation({
    mutationFn: async ({ torrentId, request }: OrganizeVariables) => {
      const response = await api.post<ApiObjResponse<unknown>>(`/torrents/${torrentId}/organize/preview`, request)
      return z.array(organizeMoveSchema).parse(unwrap(response.data))
    },
    onError: toastError,
  })
}

/**
 * POST /torrents/{id}/organize — mueve y, si todo ha ido bien, borra lo pedido. El aviso de éxito va
 * aquí y no en el componente: al cambiar los archivos el formulario se vuelve a montar y se perdería.
 */
export function useOrganizeTorrent() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ torrentId, request }: OrganizeVariables) => {
      const response = await api.post<ApiObjResponse<unknown>>(`/torrents/${torrentId}/organize`, request)
      unwrap(response.data)
    },
    onSuccess: (_data, { request }) => {
      toast.success(describeOrganized(request))
    },
    onError: toastError,
    // También al fallar: si lo que falla es el borrado, los archivos ya se han movido (§5.4). Se
    // devuelve la promesa para que el botón siga deshabilitado hasta tener los archivos al día.
    onSettled: () => queryClient.invalidateQueries({ queryKey: torrentKeys.all }),
  })
}

/**
 * DELETE /torrents/{id}/files — borra del disco TODO lo que queda de la descarga (no lo ya
 * organizado, ni el torrent de la lista). `count` solo es para el aviso.
 */
export function useDeleteTorrentFiles() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ torrentId }: { torrentId: number; count: number }) => {
      const response = await api.delete<ApiObjResponse<unknown>>(`/torrents/${torrentId}/files`)
      unwrap(response.data)
    },
    onSuccess: (_data, { count }) => {
      if (count === 0) toast.success('Marcado como organizado')
      else toast.success(count === 1 ? '1 archivo borrado' : `${count} archivos borrados`)
    },
    onError: toastError,
    onSettled: () => queryClient.invalidateQueries({ queryKey: torrentKeys.all }),
  })
}
