import { normalizeSearch } from '@/shared/lib/normalizeSearch'

import type { Torrent, TorrentStatus } from './types'

// CLAUDE.md §6.19: buscar, ordenar y agrupar la lista. Todo en cliente, sobre lo ya cargado:
// el backend no filtra ni ordena (§5.4). Puro y sin React para testearlo directamente (§9).

export const TORRENT_SORTS = ['newest', 'oldest', 'name'] as const
export type TorrentSort = (typeof TORRENT_SORTS)[number]

export const TORRENT_GROUPINGS = ['status', 'none'] as const
export type TorrentGrouping = (typeof TORRENT_GROUPINGS)[number]

/** `status: null` = lista sin agrupar. */
export type TorrentGroup = { status: TorrentStatus | null; torrents: Torrent[] }

/** Orden de los grupos: primero lo que se mueve o pide atención, al final lo que ya está hecho. */
export const STATUS_GROUP_ORDER: readonly TorrentStatus[] = [
  'downloading',
  'moving',
  'queued',
  'error',
  'paused',
  'seeding',
  'downloaded',
  'organized',
  'completed',
  'cancelled',
  'contentDeleted',
]

export function filterBySearch(torrents: readonly Torrent[], search: string): Torrent[] {
  const needle = normalizeSearch(search.trim())
  if (needle === '') return torrents.slice()
  return torrents.filter((torrent) => normalizeSearch(torrent.name).includes(needle))
}

/** No muta la entrada. Con la misma fecha desempata el id, como hace el backend. */
export function sortTorrents(torrents: readonly Torrent[], sort: TorrentSort): Torrent[] {
  const copy = torrents.slice()
  const byDate = (a: Torrent, b: Torrent) => Date.parse(a.addedAt) - Date.parse(b.addedAt) || a.id - b.id
  switch (sort) {
    case 'newest':
      return copy.sort((a, b) => byDate(b, a))
    case 'oldest':
      return copy.sort(byDate)
    case 'name':
      return copy.sort((a, b) => a.name.localeCompare(b.name, 'es', { numeric: true }))
  }
}

/** Respeta el orden de entrada dentro de cada grupo y no devuelve grupos vacíos. */
export function groupTorrents(torrents: readonly Torrent[], grouping: TorrentGrouping): TorrentGroup[] {
  if (torrents.length === 0) return []
  if (grouping === 'none') return [{ status: null, torrents: torrents.slice() }]
  return STATUS_GROUP_ORDER.map((status) => ({
    status,
    torrents: torrents.filter((torrent) => torrent.status === status),
  })).filter((group) => group.torrents.length > 0)
}
