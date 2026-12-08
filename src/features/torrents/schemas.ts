import { z } from 'zod'

import { wireEnum } from '@/shared/lib/wireEnum'

// CLAUDE.md §5.4 (Torrents): forma REAL de lo que devuelve `api/torrents`, verificada
// contra `TorrentResponseDto`, `TorrentsController` y los enums `TorrentPhase` y
// `TorrentType` de la rama `development` del backend (diciembre 2026).
//
// Es el contrato del cable, no el modelo de la pantalla: `types.ts` (`Torrent`) es lo
// que pintan los componentes y mezcla datos reales con los que aún son maqueta
// (§6.19). Mantenerlos separados evita que un campo de ejemplo parezca del backend.
//
// `phase` y `type` llegan como NÚMERO (el backend no registra `JsonStringEnumConverter`,
// §5.4) y `wireEnum` los normaliza a literales; acepta también el nombre como string.
// Un valor que el front no conozca falla el parseo: es la red de seguridad ante una
// fase nueva del backend (§2) en vez de pintarla con un estado inventado.

export type TorrentPhase = 'queued' | 'downloading' | 'downloaded' | 'failed' | 'cancelled'
export type TorrentType = 'media'

const PHASE_BY_WIRE = {
  '1': 'queued',
  Queued: 'queued',
  '2': 'downloading',
  Downloading: 'downloading',
  '3': 'downloaded',
  Downloaded: 'downloaded',
  '4': 'failed',
  Failed: 'failed',
  '5': 'cancelled',
  Cancelled: 'cancelled',
} as const satisfies Record<string, TorrentPhase>

const TYPE_BY_WIRE = {
  '1': 'media',
  Media: 'media',
} as const satisfies Record<string, TorrentType>

// `GET /torrents`, `GET /torrents/{id}`, `POST /torrents/magnet`, `POST /torrents/{id}/cancel`
// y `DELETE /torrents/{id}` devuelven todos este mismo DTO (el último, el que se borró).
export const torrentDtoSchema = z.object({
  id: z.number(),
  /** 40 caracteres hexadecimales en minúsculas; único en el backend. */
  infoHash: z.string(),
  name: z.string(),
  type: wireEnum<TorrentType>(TYPE_BY_WIRE),
  phase: wireEnum<TorrentPhase>(PHASE_BY_WIRE),
  /** Clave de la ubicación de almacenamiento de destino (`media`…), no una ruta. */
  destinationLocationKey: z.string(),
  /** Motivo del fallo (en inglés, tal cual lo da el motor): solo con la fase `failed`. */
  errorMessage: z.string().nullable(),
  ownerId: z.number(),
  /** ISO UTC con `Z` (§5.5). */
  createdAt: z.string(),
  updatedAt: z.string(),
})
export type TorrentDto = z.infer<typeof torrentDtoSchema>

export const torrentPageSchema = z.object({
  items: z.array(torrentDtoSchema),
  totalCount: z.number(),
  page: z.number(),
  pageSize: z.number(),
  totalPages: z.number(),
})
export type TorrentPage = z.infer<typeof torrentPageSchema>

/**
 * Fases en las que el torrent aún "se mueve" en el servidor: ahí sondea la lista
 * (§7.9) para ver el cambio de fase, y solo ahí se puede cancelar (no borrar,
 * 409/1033). El resto son estados finales (hasta que el usuario lo reintente).
 */
export function isActivePhase(phase: TorrentPhase): boolean {
  return phase === 'queued' || phase === 'downloading'
}
