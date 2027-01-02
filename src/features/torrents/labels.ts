import type { TorrentGrouping, TorrentSort } from './listView'
import type { FileAction } from './organize'
import type { TorrentStatus } from './types'

// Textos de la feature en un único sitio (CLAUDE.md §6.19), para que ningún
// componente reescriba "Por organizar" o "En cola" por su cuenta.

export const STATUS_LABELS: Record<TorrentStatus, string> = {
  downloading: 'Descargando',
  moving: 'Moviendo',
  queued: 'En cola',
  downloaded: 'Por organizar',
  organized: 'Organizado',
  cancelled: 'Cancelado',
  error: 'Error',
}

export const SORT_LABELS: Record<TorrentSort, string> = {
  newest: 'Más recientes',
  oldest: 'Más antiguos',
  name: 'Nombre',
}

export const GROUPING_LABELS: Record<TorrentGrouping, string> = {
  status: 'Estado',
  none: 'Sin agrupar',
}

export const FILE_ACTION_LABELS: Record<FileAction, string> = {
  organize: 'Organizar',
  keep: 'Dejar',
  delete: 'Borrar',
}
