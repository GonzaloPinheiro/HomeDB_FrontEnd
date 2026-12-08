import type { TorrentDto, TorrentPhase, TorrentType } from './schemas'
import type { Torrent, TorrentCategory, TorrentStatus } from './types'

// CLAUDE.md §6.19, §5.4: del contrato del backend (`schemas.ts`) al modelo de pantalla (`types.ts`).
// Puro y sin React para testearlo directamente (§9).

/**
 * Fase del backend -> estado que se pinta. `Failed` es `error` (el nombre que ya usa toda la
 * pantalla); `Downloaded` NO es `completed`: `completed` es «siembra finalizada» (maqueta) y
 * el backend no siembra, solo dice que la descarga terminó y está pendiente de organizar.
 */
export const STATUS_BY_PHASE: Record<TorrentPhase, TorrentStatus> = {
  queued: 'queued',
  downloading: 'downloading',
  downloaded: 'downloaded',
  failed: 'error',
  cancelled: 'cancelled',
}

/** Estados que puede producir el backend hoy (el resto del modelo es maqueta, ver `types.ts`). */
export const REAL_STATUSES: readonly TorrentStatus[] = Object.values(STATUS_BY_PHASE)

const CATEGORY_BY_TYPE: Record<TorrentType, TorrentCategory> = {
  media: 'media',
}

/**
 * Todo lo que el backend aún no expone va a `null` (§5.4): progreso, velocidad, tamaño,
 * ficheros, ratio, cola, pausa e importación. Nunca un valor de relleno: «0 %» o «0 B»
 * serían datos falsos, y la pantalla ya sabe pintar la ausencia (barra vacía y «—»).
 */
export function toTorrent(dto: TorrentDto): Torrent {
  return {
    id: dto.id,
    name: dto.name,
    category: CATEGORY_BY_TYPE[dto.type],
    status: STATUS_BY_PHASE[dto.phase],
    sizeBytes: null,
    fileCount: null,
    progressPercent: null,
    downloadBytesPerSec: null,
    etaSeconds: null,
    queuePosition: null,
    pausedAt: null,
    ratio: null,
    ratioTarget: null,
    // Solo con la fase `failed`; en inglés, tal cual lo da el motor (se muestra tal cual, como los
    // fallos de los backups, §5.4)
    errorMessage: dto.errorMessage,
    pendingImport: null,
    addedAt: dto.createdAt,
  }
}
