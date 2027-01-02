import { describe, expect, it } from 'vitest'

import { estimateEtaSeconds, REAL_STATUSES, STATUS_BY_PHASE, toTorrent } from './mapping'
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
  progress: null,
  sizeBytes: null,
  downloadSpeedBytes: null,
  organizedPath: null,
}

// Lectura en vivo de un torrent descargando: 40 % de 1 000 MB a 2 MB/s
const LIVE: TorrentDto = {
  ...DTO,
  phase: 'downloading',
  progress: 0.4,
  sizeBytes: 1_000_000_000,
  downloadSpeedBytes: 2_000_000,
}

describe('toTorrent', () => {
  it.each([
    ['queued', 'queued'],
    ['downloading', 'downloading'],
    ['moving', 'moving'],
    ['downloaded', 'downloaded'],
    ['organized', 'organized'],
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

  it('pasa la lectura en vivo del motor: el progreso de 0-1 a 0-100, el tamaño y la velocidad', () => {
    expect(toTorrent(LIVE)).toMatchObject({
      progressPercent: 40,
      sizeBytes: 1_000_000_000,
      downloadBytesPerSec: 2_000_000,
    })
  })

  it('sin lectura (en cola, API reiniciada, motor sin respuesta) no se inventa ni un cero', () => {
    expect(toTorrent({ ...LIVE, progress: null, sizeBytes: null, downloadSpeedBytes: null })).toMatchObject({
      progressPercent: null,
      sizeBytes: null,
      downloadBytesPerSec: null,
      etaSeconds: null,
    })
  })

  it('un 0 real es un dato: descargando a 0 % sigue siendo 0 %, no ausencia', () => {
    expect(toTorrent({ ...LIVE, progress: 0 }).progressPercent).toBe(0)
  })

  it('lo que el backend aún no expone queda a null, sin valores de relleno', () => {
    expect(toTorrent(DTO)).toMatchObject({
      fileCount: null,
      queuePosition: null,
      pausedAt: null,
      ratio: null,
      ratioTarget: null,
      pendingImport: null,
    })
  })

  it('cada fase del backend tiene estado (el Record lo obliga en compilación)', () => {
    expect(Object.keys(STATUS_BY_PHASE).sort()).toEqual(['cancelled', 'downloaded', 'downloading', 'failed', 'moving', 'organized', 'queued'])
  })
})

describe('estimateEtaSeconds', () => {
  it('es lo que falta por descargar entre la velocidad', () => {
    // faltan 600 MB a 2 MB/s
    expect(estimateEtaSeconds(LIVE)).toBe(300)
  })

  it.each([
    ['sin progreso', { progress: null }],
    ['sin tamaño (metadatos pendientes)', { sizeBytes: null }],
    ['sin velocidad', { downloadSpeedBytes: null }],
    ['con la descarga parada', { downloadSpeedBytes: 0 }],
  ])('%s: no hay estimación', (_caso, parcial) => {
    expect(estimateEtaSeconds({ ...LIVE, ...parcial })).toBeNull()
  })

  it('con todo descargado quedan 0 segundos, no un valor negativo', () => {
    expect(estimateEtaSeconds({ ...LIVE, progress: 1 })).toBe(0)
  })
})
