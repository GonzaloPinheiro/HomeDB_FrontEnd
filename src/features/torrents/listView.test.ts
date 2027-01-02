import { describe, expect, it } from 'vitest'

import { filterBySearch, groupTorrents, sortTorrents, STATUS_GROUP_ORDER } from './listView'
import { TORRENT_STATUSES, type Torrent } from './types'

function torrent(overrides: Partial<Torrent>): Torrent {
  return {
    id: 1,
    name: 'Ejemplo',
    category: 'media',
    status: 'downloaded',
    sizeBytes: null,
    fileCount: null,
    progressPercent: null,
    downloadBytesPerSec: null,
    etaSeconds: null,
    queuePosition: null,
    pausedAt: null,
    ratio: null,
    ratioTarget: null,
    errorMessage: null,
    organizedPath: null,
    pendingImport: null,
    addedAt: '2026-12-10T10:00:00Z',
    ...overrides,
  }
}

const DOCUMENTAL = torrent({ id: 1, name: 'Océanos E10', addedAt: '2026-12-01T10:00:00Z', status: 'downloaded' })
const CURSO = torrent({ id: 2, name: 'oceanos E2', addedAt: '2026-12-03T10:00:00Z', status: 'downloading' })
const ISO = torrent({ id: 3, name: 'debian.iso', addedAt: '2026-12-02T10:00:00Z', status: 'error' })
const ALL = [DOCUMENTAL, CURSO, ISO]

const ids = (torrents: Torrent[]) => torrents.map((item) => item.id)

describe('filterBySearch', () => {
  it('encuentra por nombre sin importar tildes ni mayúsculas', () => {
    expect(ids(filterBySearch(ALL, '  OCEANOS '))).toEqual([1, 2])
  })

  it('vacío o solo espacios no filtra, y devuelve una copia', () => {
    const result = filterBySearch(ALL, '   ')
    expect(result).toEqual(ALL)
    expect(result).not.toBe(ALL)
  })

  it('sin coincidencias, lista vacía', () => {
    expect(filterBySearch(ALL, 'windows')).toEqual([])
  })
})

describe('sortTorrents', () => {
  it('más recientes y más antiguos, por fecha de alta', () => {
    expect(ids(sortTorrents(ALL, 'newest'))).toEqual([2, 3, 1])
    expect(ids(sortTorrents(ALL, 'oldest'))).toEqual([1, 3, 2])
  })

  it('con la misma fecha desempata el id (el más nuevo, el mayor)', () => {
    const twins = [torrent({ id: 4 }), torrent({ id: 9 })]
    expect(ids(sortTorrents(twins, 'newest'))).toEqual([9, 4])
  })

  it('por nombre, con los números en orden natural (E2 antes que E10)', () => {
    expect(ids(sortTorrents(ALL, 'name'))).toEqual([3, 2, 1])
  })

  it('no muta la entrada', () => {
    sortTorrents(ALL, 'name')
    expect(ids(ALL)).toEqual([1, 2, 3])
  })
})

describe('groupTorrents', () => {
  it('agrupa por estado en el orden fijado y sin grupos vacíos', () => {
    const groups = groupTorrents(ALL, 'status')
    expect(groups.map((group) => group.status)).toEqual(['downloading', 'error', 'downloaded'])
  })

  it('respeta el orden que ya traían dentro de cada grupo', () => {
    const list = [torrent({ id: 5 }), torrent({ id: 2 }), torrent({ id: 8 })]
    expect(ids(groupTorrents(list, 'status')[0].torrents)).toEqual([5, 2, 8])
  })

  it('sin agrupar: un único grupo sin estado', () => {
    expect(groupTorrents(ALL, 'none')).toEqual([{ status: null, torrents: ALL }])
  })

  it.each(['status', 'none'] as const)('sin torrents no hay grupos (%s)', (grouping) => {
    expect(groupTorrents([], grouping)).toEqual([])
  })

  it('el orden de grupos contiene todos los estados: ninguno puede desaparecer al agrupar', () => {
    expect([...STATUS_GROUP_ORDER].sort()).toEqual([...TORRENT_STATUSES].sort())
  })
})
