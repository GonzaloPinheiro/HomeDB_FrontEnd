import type { TorrentDto, TorrentPhase, TorrentType } from './schemas'
import type { Torrent, TorrentCategory, TorrentStatus } from './types'

// CLAUDE.md §6.19, §5.4: del contrato del backend (`schemas.ts`) al modelo de pantalla (`types.ts`).
// Puro y sin React para testearlo directamente (§9).

/**
 * Fase del backend -> estado que se pinta. `Failed` es `error` (el nombre que ya usa toda la
 * pantalla); `Downloaded` NO es `completed`: `completed` es «siembra finalizada» (maqueta) y
 * el backend no siembra, solo dice que la descarga terminó y los archivos ya están en su destino.
 */
export const STATUS_BY_PHASE: Record<TorrentPhase, TorrentStatus> = {
  queued: 'queued',
  downloading: 'downloading',
  moving: 'moving',
  downloaded: 'downloaded',
  organized: 'organized',
  failed: 'error',
  cancelled: 'cancelled',
}

/** Estados que puede producir el backend hoy (el resto del modelo es maqueta, ver `types.ts`). */
export const REAL_STATUSES: readonly TorrentStatus[] = Object.values(STATUS_BY_PHASE)

const CATEGORY_BY_TYPE: Record<TorrentType, TorrentCategory> = {
  media: 'media',
}

/**
 * El backend no da el tiempo restante: se estima aquí con la velocidad INSTANTÁNEA (no una
 * media), así que oscila. Sin tamaño (metadatos pendientes), sin progreso o con la descarga
 * parada no hay estimación, y es mejor «—» que un dato inventado.
 */
export function estimateEtaSeconds(dto: TorrentDto): number | null {
  const { progress, sizeBytes, downloadSpeedBytes } = dto
  if (progress === null || sizeBytes === null || downloadSpeedBytes === null || downloadSpeedBytes <= 0) return null
  return (sizeBytes * (1 - progress)) / downloadSpeedBytes
}

/**
 * Progreso, tamaño y velocidad llegan del motor solo mientras descarga (§5.4). Todo lo que el
 * backend aún no expone —ficheros, ratio, cola, pausa, importación— va a `null`, nunca a un
 * valor de relleno: «0 %» o «0 B» serían datos falsos, y la pantalla ya sabe pintar la
 * ausencia (barra vacía y «—»).
 */
export function toTorrent(dto: TorrentDto): Torrent {
  return {
    id: dto.id,
    name: dto.name,
    category: CATEGORY_BY_TYPE[dto.type],
    status: STATUS_BY_PHASE[dto.phase],
    sizeBytes: dto.sizeBytes,
    fileCount: null,
    // El backend da 0-1; la pantalla trabaja en 0-100
    progressPercent: dto.progress === null ? null : dto.progress * 100,
    downloadBytesPerSec: dto.downloadSpeedBytes,
    etaSeconds: estimateEtaSeconds(dto),
    queuePosition: null,
    pausedAt: null,
    ratio: null,
    ratioTarget: null,
    // Solo con la fase `failed`; el backend ya lo redacta en español (se muestra tal cual)
    errorMessage: dto.errorMessage,
    organizedPath: dto.organizedPath,
    pendingImport: null,
    addedAt: dto.createdAt,
  }
}
