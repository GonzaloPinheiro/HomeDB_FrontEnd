import type { TorrentStatus } from './types'

// CLAUDE.md §6.19: qué se puede hacer con un torrent según su estado. Impide ofrecer lo que el
// backend rechazaría con 409 `TorrentInvalidPhase` (§5.4): CANCELAR solo en cola o descargando,
// ORGANIZAR solo terminado, y ELIMINAR solo lo que ya no está en curso.

export type TorrentActionId = 'cancel' | 'organize' | 'remove'

export const ACTION_LABELS: Record<TorrentActionId, string> = {
  cancel: 'Cancelar descarga',
  organize: 'Organizar',
  remove: 'Eliminar de la lista',
}

const ACTIONS_BY_STATUS: Record<TorrentStatus, readonly TorrentActionId[]> = {
  queued: ['cancel'],
  downloading: ['cancel'],
  moving: [],
  downloaded: ['organize', 'remove'],
  // Lo que quede por limpiar se ve al abrirlo; no pide atención, así que no lleva «Organizar» en la fila
  organized: ['remove'],
  error: ['remove'],
  cancelled: ['remove'],
}

export function getTorrentActions(status: TorrentStatus): readonly TorrentActionId[] {
  return ACTIONS_BY_STATUS[status]
}

export function canPerform(status: TorrentStatus, action: TorrentActionId): boolean {
  return ACTIONS_BY_STATUS[status].includes(action)
}
