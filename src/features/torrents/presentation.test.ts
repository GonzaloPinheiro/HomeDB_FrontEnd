import { describe, expect, it } from 'vitest'

import {
  formatEta,
  getProgressCaption,
  getProgressView,
  hasActiveTorrents,
  isActiveStatus,
  isFinishedStatus,
} from './presentation'
import { TORRENT_STATUSES, type Torrent } from './types'

const BASE: Torrent = {
  id: 1,
  name: 'Ejemplo',
  status: 'downloading',
  sizeBytes: 1024,
  progressPercent: null,
  downloadBytesPerSec: null,
  etaSeconds: null,
  errorMessage: null,
  organizedPath: null,
  addedAt: '2026-10-30T10:00:00Z',
}

const torrent = (overrides: Partial<Torrent>): Torrent => ({ ...BASE, ...overrides })

describe('getProgressView', () => {
  it('descargando: acento y porcentaje redondeado', () => {
    expect(getProgressView(torrent({ status: 'downloading', progressPercent: 62.6 }))).toEqual({
      value: 62.6,
      label: '63 %',
      tone: 'accent',
    })
  })

  it('acota el porcentaje a 0-100', () => {
    expect(getProgressView(torrent({ status: 'downloading', progressPercent: 140 })).value).toBe(100)
    expect(getProgressView(torrent({ status: 'downloading', progressPercent: -5 })).value).toBe(0)
  })

  it('en cola: sin valor que pintar', () => {
    expect(getProgressView(torrent({ status: 'queued' }))).toEqual({ value: null, label: '—', tone: 'neutral' })
  })

  it('error en tono crítico', () => {
    expect(getProgressView(torrent({ status: 'error', progressPercent: 47 }))).toMatchObject({ label: '47 %', tone: 'critical' })
  })

  it('moviendo: la descarga está completa, en acento porque aún hay trabajo, y lo dice el texto', () => {
    const moving = torrent({ status: 'moving' })
    expect(getProgressView(moving)).toEqual({ value: 100, label: '100 %', tone: 'accent' })
    expect(getProgressCaption(moving)).toBe('Moviendo a su destino')
  })

  it('organizado: siempre 100 %', () => {
    expect(getProgressView(torrent({ status: 'organized', progressPercent: null }))).toEqual({
      value: 100,
      label: '100 %',
      tone: 'positive',
    })
  })
})

describe('getProgressCaption', () => {
  it('descargando: velocidad y tiempo restante', () => {
    const text = getProgressCaption(
      torrent({ status: 'downloading', downloadBytesPerSec: 12 * 1024 * 1024, etaSeconds: 360 }),
    )
    expect(text).toBe('↓ 12 MB/s · 6 min')
  })

  it('descargando sin datos de velocidad: texto de respaldo', () => {
    expect(getProgressCaption(torrent({ status: 'downloading' }))).toBe('Descargando')
  })

  it('error: la causa tal cual, o un texto genérico', () => {
    expect(getProgressCaption(torrent({ status: 'error', errorMessage: 'Disco sin espacio' }))).toBe('Disco sin espacio')
    expect(getProgressCaption(torrent({ status: 'error' }))).toBe('Error desconocido')
  })
})

describe('formatEta', () => {
  it('menos de un minuto', () => {
    expect(formatEta(30)).toBe('< 1 min')
  })

  it('minutos, redondeando hacia arriba', () => {
    expect(formatEta(360)).toBe('6 min')
    expect(formatEta(61)).toBe('2 min')
  })

  it('horas y minutos', () => {
    expect(formatEta(3600)).toBe('1 h 00 min')
    expect(formatEta(3600 + 5 * 60)).toBe('1 h 05 min')
  })

  it('valores inválidos', () => {
    expect(formatEta(-1)).toBe('—')
    expect(formatEta(Number.NaN)).toBe('—')
  })
})

describe('torrents reales (CLAUDE.md §5.4: progreso, tamaño y velocidad solo con lectura del motor)', () => {
  it('descargando con lectura del motor: porcentaje, velocidad y tiempo restante', () => {
    const live = torrent({
      status: 'downloading',
      progressPercent: 40,
      downloadBytesPerSec: 2 * 1024 * 1024,
      etaSeconds: 300,
    })
    expect(getProgressView(live)).toEqual({ value: 40, label: '40 %', tone: 'accent' })
    expect(getProgressCaption(live)).toBe('↓ 2 MB/s · 5 min')
  })

  it('descargando sin lectura (API reiniciada, motor sin respuesta o metadatos pendientes): barra sin valor y texto «Descargando», nunca un 0 % inventado', () => {
    const real = torrent({ status: 'downloading', progressPercent: null, sizeBytes: null })
    expect(getProgressView(real)).toEqual({ value: null, label: '—', tone: 'accent' })
    expect(getProgressCaption(real)).toBe('Descargando')
  })

  it('en cola: «En cola»', () => {
    expect(getProgressCaption(torrent({ status: 'queued' }))).toBe('En cola')
  })

  it('descargado: barra completa en verde y «Descarga terminada»', () => {
    const done = torrent({ status: 'downloaded' })
    expect(getProgressView(done)).toEqual({ value: 100, label: '100 %', tone: 'positive' })
    expect(getProgressCaption(done)).toBe('Descarga terminada')
  })

  it('descargado con algo ya organizado: avisa de que quedan vídeos', () => {
    expect(getProgressCaption(torrent({ status: 'downloaded', organizedPath: 'series/Dark (2017)' }))).toBe('Quedan vídeos por organizar')
  })

  it('organizado: dice dónde quedó; sin carpeta es que se borró todo', () => {
    expect(getProgressCaption(torrent({ status: 'organized', organizedPath: 'series/Dark (2017)' }))).toBe('En series/Dark (2017)')
    expect(getProgressCaption(torrent({ status: 'organized' }))).toBe('Sin vídeos pendientes')
  })

  it('cancelado: sin valor, neutro y «Descarga cancelada»', () => {
    const cancelled = torrent({ status: 'cancelled' })
    expect(getProgressView(cancelled)).toEqual({ value: null, label: '—', tone: 'neutral' })
    expect(getProgressCaption(cancelled)).toBe('Descarga cancelada')
  })
})

describe('isActiveStatus / hasActiveTorrents', () => {
  it('en curso: en cola, descargando y moviendo', () => {
    expect(isActiveStatus('queued')).toBe(true)
    expect(isActiveStatus('downloading')).toBe(true)
    // Moviendo cambia solo (a descargado): hay que seguir sondeando
    expect(isActiveStatus('moving')).toBe(true)
    for (const status of ['downloaded', 'organized', 'cancelled', 'error'] as const) {
      expect(isActiveStatus(status)).toBe(false)
    }
  })

  it('hay torrents en curso si alguno lo está; sin datos o vacío, no', () => {
    expect(hasActiveTorrents(undefined)).toBe(false)
    expect(hasActiveTorrents([])).toBe(false)
    expect(hasActiveTorrents([torrent({ status: 'downloaded' }), torrent({ status: 'error' })])).toBe(false)
    expect(hasActiveTorrents([torrent({ status: 'downloaded' }), torrent({ status: 'queued' })])).toBe(true)
  })
})

describe('isFinishedStatus', () => {
  it('solo por organizar y organizado tienen archivos que listar', () => {
    expect(TORRENT_STATUSES.filter(isFinishedStatus)).toEqual(['downloaded', 'organized'])
  })
})
