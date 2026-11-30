import { describe, expect, it } from 'vitest'

import { EMPTY_FILTERS } from './api'
import { parseUsersFilters } from './filters'

const params = (query: string) => new URLSearchParams(query)

describe('parseUsersFilters', () => {
  it('sin parámetros -> filtros vacíos', () => {
    expect(parseUsersFilters(params(''))).toEqual(EMPTY_FILTERS)
  })

  it('lee cada filtro de la URL', () => {
    expect(parseUsersFilters(params('q=ana&role=Admin&from=2026-01-01&to=2026-02-01'))).toEqual({
      q: 'ana',
      role: 'Admin',
      from: '2026-01-01',
      to: '2026-02-01',
    })
  })

  it('un parámetro vacío cuenta como ausente (no se envía "role=" al backend)', () => {
    expect(parseUsersFilters(params('q=&role=&from='))).toEqual(EMPTY_FILTERS)
  })

  it('ignora los parámetros que no son filtros', () => {
    expect(parseUsersFilters(params('settings=profile&page=3'))).toEqual(EMPTY_FILTERS)
  })
})
