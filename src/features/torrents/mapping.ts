import type { TorrentDto, TorrentPhase } from './schemas'
import type { Torrent, TorrentStatus } from './types'

// CLAUDE.md §6.19, §5.4: del contrato del backend (`schemas.ts`) al modelo de pantalla (`types.ts`).
// Puro y sin React para testearlo directamente (§9).

/** Fase del backend -> estado que se pinta. Solo cambia `Failed`, que toda la pantalla llama `error`. */
const STATUS_BY_PHASE: Record<TorrentPhase, TorrentStatus> = {
  queued: 'queued',
  downloading: 'downloading',
  moving: 'moving',
  downloaded: 'downloaded',
  organized: 'organized',
  failed: 'error',
  cancelled: 'cancelled',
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
 * Progreso, tamaño y velocidad llegan del motor solo mientras descarga (§5.4). Sin dato van a
 * `null`, nunca a un valor de relleno: «0 %» o «0 B» serían datos falsos.
 */
export function toTorrent(dto: TorrentDto): Torrent {
  return {
    id: dto.id,
    name: dto.name,
    status: STATUS_BY_PHASE[dto.phase],
    sizeBytes: dto.sizeBytes,
    // El backend da 0-1; la pantalla trabaja en 0-100
    progressPercent: dto.progress === null ? null : dto.progress * 100,
    downloadBytesPerSec: dto.downloadSpeedBytes,
    etaSeconds: estimateEtaSeconds(dto),
    // Solo con la fase `failed`; el backend ya lo redacta en español (se muestra tal cual)
    errorMessage: dto.errorMessage,
    organizedPath: dto.organizedPath,
    addedAt: dto.createdAt,
  }
}
