import { describe, expect, it } from 'vitest'

import { isActivePhase, torrentDtoSchema, torrentPageSchema, type TorrentPhase } from './schemas'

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
}

describe('torrentDtoSchema', () => {
  it('normaliza los enums numéricos del backend a literales', () => {
    expect(torrentDtoSchema.parse(WIRE)).toMatchObject({ type: 'media', phase: 'downloading' })
  })

  it.each([
    [1, 'queued'],
    [2, 'downloading'],
    [3, 'downloaded'],
    [4, 'failed'],
    [5, 'cancelled'],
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
    expect(() => torrentDtoSchema.parse({ ...WIRE, phase: 6 })).toThrow()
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

describe('isActivePhase', () => {
  it('solo la cola y la descarga están en curso (es lo único que se puede cancelar)', () => {
    const phases: TorrentPhase[] = ['queued', 'downloading', 'downloaded', 'failed', 'cancelled']
    expect(phases.filter(isActivePhase)).toEqual(['queued', 'downloading'])
  })
})
