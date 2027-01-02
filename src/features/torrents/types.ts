// CLAUDE.md §6.19: modelo de PANTALLA de Torrents, lo que pintan los componentes. El contrato del
// backend es `schemas.ts` (§5.4) y `mapping.ts` convierte uno en otro.

/** Uno por cada `TorrentPhase` del backend (`Failed` se pinta como `error`). */
export const TORRENT_STATUSES = [
  'queued',
  'downloading',
  'moving',
  'downloaded',
  'organized',
  'error',
  'cancelled',
] as const
export type TorrentStatus = (typeof TORRENT_STATUSES)[number]

export type Torrent = {
  id: number
  name: string
  status: TorrentStatus
  /** `null` = sin lectura del motor o metadatos aún sin obtener (§5.4); solo llega mientras descarga. */
  sizeBytes: number | null
  /** 0-100. `null` = sin dato (§5.4): nunca un 0 de relleno. */
  progressPercent: number | null
  downloadBytesPerSec: number | null
  /** Estimación del front con la velocidad instantánea (`estimateEtaSeconds`), no un dato del backend. */
  etaSeconds: number | null
  /** Solo en error: la causa, ya en español (la redacta el backend). */
  errorMessage: string | null
  /** Carpeta donde se organizó, relativa a la ubicación de medios; `null` si no se ha organizado nada. */
  organizedPath: string | null
  /** ISO. */
  addedAt: string
}

/** Roles del diseño original, sin backend: se sustituyen por los archivos reales al conectar el panel. */
export const FILE_ROLES = ['mainVideo', 'subtitle', 'alternateAudio', 'extra', 'skip'] as const
export type FileRole = (typeof FILE_ROLES)[number]
export type TorrentFile = { id: number; name: string; sizeBytes: number; role: FileRole | null; language: string | null }
