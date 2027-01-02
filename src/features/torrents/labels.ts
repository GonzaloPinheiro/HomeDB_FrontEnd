import type { TorrentGrouping, TorrentSort } from './listView'
import type { FileAction, Language, Version } from './organize'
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

export const LANGUAGE_LABELS: Record<Language, string> = {
  es: 'Español',
  en: 'Inglés',
}

export const VERSION_LABELS: Record<Version, string> = {
  none: 'Sin versión',
  '720p': '720p',
  '1080p': '1080p',
  '2160p': '2160p (4K)',
}
