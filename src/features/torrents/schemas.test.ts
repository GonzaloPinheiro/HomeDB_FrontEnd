import { describe, expect, it } from 'vitest'

import { MAGNET_MAX_LENGTH, magnetFormSchema, torrentDtoSchema, torrentFileSchema, torrentPageSchema } from './schemas'

// Forma real de `TorrentResponseDto` (CLAUDE.md §5.4): camelCase y enums como número
const WIRE = {
  id: 7,
  infoHash: '0123456789abcdef0123456789abcdef01234567',
  name: 'Ejemplo',
  type: 1,
  phase: 2,
  destinationLocationKey: 'media',
  errorMessage: null,
  ownerId: 3,
  createdAt: '2026-12-08T10:00:00Z',
  updatedAt: '2026-12-08T10:05:00Z',
  progress: 0.25,
  sizeBytes: 4_000_000_000,
  downloadSpeedBytes: 1_500_000,
}

describe('torrentDtoSchema', () => {
  it('normaliza los enums numéricos del backend a literales', () => {
    expect(torrentDtoSchema.parse(WIRE)).toMatchObject({ type: 'media', phase: 'downloading' })
  })

  it('lee la lectura en vivo del motor tal cual (progreso de 0 a 1)', () => {
    expect(torrentDtoSchema.parse(WIRE)).toMatchObject({
      progress: 0.25,
      sizeBytes: 4_000_000_000,
      downloadSpeedBytes: 1_500_000,
    })
  })

  it('acepta la lectura en null (en cola, API reiniciada, metadatos pendientes)', () => {
    const parsed = torrentDtoSchema.parse({ ...WIRE, progress: null, sizeBytes: null, downloadSpeedBytes: null })
    expect([parsed.progress, parsed.sizeBytes, parsed.downloadSpeedBytes]).toEqual([null, null, null])
  })

  it('un backend sin esos campos (despliegue anterior) no rompe la lista: quedan a null', () => {
    const legacy: Partial<typeof WIRE> = { ...WIRE }
    delete legacy.progress
    delete legacy.sizeBytes
    delete legacy.downloadSpeedBytes
    expect(torrentDtoSchema.parse(legacy)).toMatchObject({ progress: null, sizeBytes: null, downloadSpeedBytes: null })
  })

  it('organizedPath: la carpeta donde se organizó, o null también si el backend aún no lo envía', () => {
    expect(torrentDtoSchema.parse({ ...WIRE, organizedPath: 'series/Dark (2017)' }).organizedPath).toBe('series/Dark (2017)')
    expect(torrentDtoSchema.parse(WIRE).organizedPath).toBeNull()
  })

  it.each([
    [1, 'queued'],
    [2, 'downloading'],
    [3, 'downloaded'],
    [4, 'failed'],
    [5, 'cancelled'],
    [6, 'moving'],
    [7, 'organized'],
  ] as const)('fase %i es %s', (wire, expected) => {
    expect(torrentDtoSchema.parse({ ...WIRE, phase: wire }).phase).toBe(expected)
  })

  it('tolera el nombre del enum como string por si el backend añade el converter', () => {
    expect(torrentDtoSchema.parse({ ...WIRE, phase: 'Failed', type: 'Media' })).toMatchObject({
      phase: 'failed',
      type: 'media',
    })
  })

  it('una fase que el front no conoce falla el parseo en vez de pintarse con un estado inventado', () => {
    expect(() => torrentDtoSchema.parse({ ...WIRE, phase: 99 })).toThrow()
    expect(() => torrentDtoSchema.parse({ ...WIRE, type: 2 })).toThrow()
  })

  it('errorMessage acepta texto (fase failed) o null', () => {
    expect(torrentDtoSchema.parse({ ...WIRE, phase: 4, errorMessage: 'No space left' }).errorMessage).toBe(
      'No space left',
    )
    expect(torrentDtoSchema.parse(WIRE).errorMessage).toBeNull()
  })

  it('rechaza una respuesta sin los campos del contrato', () => {
    const withoutHash: Partial<typeof WIRE> = { ...WIRE }
    delete withoutHash.infoHash
    expect(() => torrentDtoSchema.parse(withoutHash)).toThrow()
  })
})

describe('torrentPageSchema', () => {
  // Regresión: al añadir el backend la fase `Moving`, un solo torrent en ella hacía fallar la lista entera
  it('una lista con un torrent moviéndose se lee entera', () => {
    const items = [WIRE, { ...WIRE, id: 8, phase: 6 }]
    const page = torrentPageSchema.parse({ items, totalCount: 2, page: 1, pageSize: 200, totalPages: 1 })
    expect(page.items.map((item) => item.phase)).toEqual(['downloading', 'moving'])
  })

  it('valida la página con paginación y la lista de torrents', () => {
    const page = torrentPageSchema.parse({ items: [WIRE], totalCount: 1, page: 1, pageSize: 200, totalPages: 1 })
    expect(page.items).toHaveLength(1)
    expect(page.items[0].phase).toBe('downloading')
  })

  it('una página vacía es válida', () => {
    expect(torrentPageSchema.parse({ items: [], totalCount: 0, page: 1, pageSize: 200, totalPages: 0 }).items).toEqual(
      [],
    )
  })
})

describe('torrentFileSchema', () => {
  const FILE = { path: 'Subs/e01.srt', sizeBytes: 10, kind: 2, season: 1, episode: 1, episodeEnd: null }

  it.each([
    [1, 'video'],
    [2, 'subtitle'],
    [3, 'extra'],
    [4, 'other'],
  ] as const)('kind %i es %s', (wire, kind) => {
    expect(torrentFileSchema.parse({ ...FILE, kind: wire }).kind).toBe(kind)
  })

  it('sin sugerencia de capítulo llegan nulls', () => {
    expect(torrentFileSchema.parse({ ...FILE, season: null, episode: null })).toMatchObject({ season: null, episode: null })
  })
})

describe('magnetFormSchema', () => {
  const MAGNET = 'magnet:?xt=urn:btih:0123456789abcdef0123456789abcdef01234567&dn=Ejemplo'

  it('acepta un magnet y le quita los espacios de los extremos', () => {
    expect(magnetFormSchema.parse({ magnet: `  ${MAGNET}\n` }).magnet).toBe(MAGNET)
  })

  it('el prefijo no distingue mayúsculas (igual que el backend)', () => {
    expect(magnetFormSchema.safeParse({ magnet: 'MAGNET:?xt=urn:btih:abc' }).success).toBe(true)
  })

  it('vacío o solo espacios: pide pegar un enlace', () => {
    const result = magnetFormSchema.safeParse({ magnet: '   ' })
    expect(result.success).toBe(false)
    expect(result.error?.issues[0].message).toBe('Pega un enlace magnet')
  })

  it('algo que no es un magnet se rechaza con un mensaje claro, sin llegar al backend', () => {
    const result = magnetFormSchema.safeParse({ magnet: 'https://ejemplo.com/archivo.torrent' })
    expect(result.success).toBe(false)
    expect(result.error?.issues[0].message).toBe('Debe empezar por "magnet:?"')
  })

  it('acepta justo el tope del backend y rechaza uno más', () => {
    const atLimit = 'magnet:?' + 'a'.repeat(MAGNET_MAX_LENGTH - 'magnet:?'.length)
    expect(magnetFormSchema.safeParse({ magnet: atLimit }).success).toBe(true)
    expect(magnetFormSchema.safeParse({ magnet: atLimit + 'a' }).success).toBe(false)
  })

  it('no valida el infohash: eso es del backend (1030)', () => {
    expect(magnetFormSchema.safeParse({ magnet: 'magnet:?dn=sin-infohash' }).success).toBe(true)
  })
})
