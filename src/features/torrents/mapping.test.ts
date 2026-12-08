import { describe, expect, it } from 'vitest'

import { REAL_STATUSES, STATUS_BY_PHASE, toTorrent } from './mapping'
import type { TorrentDto, TorrentPhase } from './schemas'

const DTO: TorrentDto = {
  id: 7,
  infoHash: '0123456789abcdef0123456789abcdef01234567',
  name: 'Ejemplo',
  type: 'media',
  phase: 'queued',
  destinationLocationKey: 'media',
  errorMessage: null,
  ownerId: 3,
  createdAt: '2026-12-08T10:00:00Z',
  updatedAt: '2026-12-08T10:05:00Z',
}

describe('toTorrent', () => {
  it.each([
    ['queued', 'queued'],
    ['downloading', 'downloading'],
    ['downloaded', 'downloaded'],
    ['failed', 'error'],
    ['cancelled', 'cancelled'],
  ] as Array<[TorrentPhase, string]>)('la fase %s se pinta como %s', (phase, status) => {
    expect(toTorrent({ ...DTO, phase }).status).toBe(status)
  })

  it('«descargado» no es «completado»: completed es siembra finalizada y el backend no siembra', () => {
    expect(toTorrent({ ...DTO, phase: 'downloaded' }).status).not.toBe('completed')
    expect(REAL_STATUSES).not.toContain('completed')
  })

  it('copia lo que el backend da: id, nombre, fecha de alta y motivo del fallo', () => {
    const torrent = toTorrent({ ...DTO, phase: 'failed', errorMessage: 'No space left' })
    expect(torrent).toMatchObject({
      id: 7,
      name: 'Ejemplo',
      category: 'media',
      addedAt: '2026-12-08T10:00:00Z',
      errorMessage: 'No space left',
    })
  })

  it('lo que el backend aún no expone queda a null, sin valores de relleno', () => {
    expect(toTorrent(DTO)).toMatchObject({
      sizeBytes: null,
      fileCount: null,
      progressPercent: null,
      downloadBytesPerSec: null,
      etaSeconds: null,
      queuePosition: null,
      pausedAt: null,
      ratio: null,
      ratioTarget: null,
      pendingImport: null,
    })
  })

  it('cada fase del backend tiene estado (el Record lo obliga en compilación)', () => {
    expect(Object.keys(STATUS_BY_PHASE).sort()).toEqual(['cancelled', 'downloaded', 'downloading', 'failed', 'queued'])
  })
})
