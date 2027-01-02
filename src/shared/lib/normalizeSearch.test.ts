import { describe, expect, it } from 'vitest'

import { normalizeSearch } from './normalizeSearch'

describe('normalizeSearch', () => {
  it('quita tildes y mayúsculas', () => {
    expect(normalizeSearch('Móvil de ANA')).toBe('movil de ana')
  })

  it('no toca números, puntos ni guiones (nombres de torrent, IPs)', () => {
    expect(normalizeSearch('ubuntu-24.04_amd64.iso')).toBe('ubuntu-24.04_amd64.iso')
  })
})
