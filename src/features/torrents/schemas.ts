import { z } from 'zod'

import { wireEnum } from '@/shared/lib/wireEnum'

// CLAUDE.md §5.4 (Torrents): forma REAL de lo que devuelve `api/torrents`, verificada
// contra `TorrentResponseDto`, `TorrentsController` y los enums `TorrentPhase` y
// `TorrentType` de la rama `development` del backend (enero 2027, commit a6885e8).
//
// Es el contrato del cable, no el modelo de la pantalla: `types.ts` (`Torrent`) es lo
// que pintan los componentes (§6.19).
//
// `phase` y `type` llegan como NÚMERO (el backend no registra `JsonStringEnumConverter`,
// §5.4) y `wireEnum` los normaliza a literales; acepta también el nombre como string.
// Un valor que el front no conozca falla el parseo: es la red de seguridad ante una
// fase nueva del backend (§2) en vez de pintarla con un estado inventado.

export type TorrentPhase = 'queued' | 'downloading' | 'moving' | 'downloaded' | 'organized' | 'failed' | 'cancelled'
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
  '6': 'moving',
  Moving: 'moving',
  '7': 'organized',
  Organized: 'organized',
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
  /** Motivo del fallo, ya en español (lo redacta el backend): solo con la fase `failed`. */
  errorMessage: z.string().nullable(),
  ownerId: z.number(),
  /** ISO UTC con `Z` (§5.5). */
  createdAt: z.string(),
  updatedAt: z.string(),
  // Lectura EN VIVO del motor (qBittorrent), solo en memoria del backend: vienen con la fase
  // `downloading` y mientras haya una lectura; en cola, tras reiniciar la API o con el motor sin
  // responder son `null`. El `default(null)` tolera un backend desplegado sin ese commit (un campo
  // ausente haría fallar el parseo de TODA la lista); quitarlo cuando esté en producción.
  /** 0-1 (no 0-100). */
  progress: z.number().nullable().default(null),
  /** `null` hasta que el motor obtiene los metadatos: el magnet no incluye el tamaño. */
  sizeBytes: z.number().nullable().default(null),
  /** Bytes por segundo, instantáneo (no una media). */
  downloadSpeedBytes: z.number().nullable().default(null),
  // Mismo `default(null)` y mismo motivo: un backend sin el commit que lo añade no lo envía
  /** Carpeta donde se organizó («series/Dark (2017)»), relativa a la ubicación. Si fueron varias, la última. */
  organizedPath: z.string().nullable().default(null),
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

// ---- Archivos de un torrent terminado (organizador de medios) ------------

/** `extra` = vídeo cuyo nombre es de muestra o tráiler; `other` no se puede organizar, solo borrar. */
export type MediaFileKind = 'video' | 'subtitle' | 'extra' | 'other'

const KIND_BY_WIRE = {
  '1': 'video',
  Video: 'video',
  '2': 'subtitle',
  Subtitle: 'subtitle',
  '3': 'extra',
  Extra: 'extra',
  '4': 'other',
  Other: 'other',
} as const satisfies Record<string, MediaFileKind>

// `GET /torrents/{id}/files`
export const torrentFileSchema = z.object({
  /** Relativa a la descarga y con «/». Identifica al archivo: se devuelve tal cual al organizar. */
  path: z.string(),
  sizeBytes: z.number(),
  kind: wireEnum<MediaFileKind>(KIND_BY_WIRE),
  // Sugerencia del backend a partir del nombre («S01E02»); el usuario puede cambiarla
  season: z.number().nullable(),
  episode: z.number().nullable(),
  episodeEnd: z.number().nullable(),
})
export type TorrentFile = z.infer<typeof torrentFileSchema>

// `GET /media/series`: las que ya tienen carpeta en la ubicación de medios
export const seriesSchema = z.object({
  title: z.string(),
  year: z.number(),
  tmdbId: z.number().nullable(),
})
export type Series = z.infer<typeof seriesSchema>

// `POST /torrents/{id}/organize/preview`
export const organizeMoveSchema = z.object({
  from: z.string(),
  /** Relativa a la ubicación de medios. */
  to: z.string(),
  /** El destino ya está ocupado: así no se podría organizar (1036). */
  exists: z.boolean(),
})
export type OrganizeMove = z.infer<typeof organizeMoveSchema>

// ---- Formulario «Añadir torrent» ----------------------------------------

/** Tope del backend (`MagnetLinkParser.MaxLength`): más largo da 1030. */
export const MAGNET_MAX_LENGTH = 4096

// Solo lo básico y barato de comprobar aquí (§7.6): que haya algo, que parezca un magnet y que no
// se pase del tope. La validación de verdad —el infohash `btih`, hexadecimal o base32— es del
// backend (`MagnetLinkParser`) y llega como 1030 junto al campo; duplicarla en el front sería
// otra copia que mantener (§5.4).
export const magnetFormSchema = z.object({
  magnet: z
    .string()
    .trim()
    .min(1, 'Pega un enlace magnet')
    .max(MAGNET_MAX_LENGTH, `El enlace es demasiado largo (máximo ${MAGNET_MAX_LENGTH} caracteres)`)
    .refine((value) => /^magnet:\?/i.test(value), 'Debe empezar por "magnet:?"'),
})
export type MagnetFormValues = z.infer<typeof magnetFormSchema>
