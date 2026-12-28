import { describe, expect, it } from 'vitest'

import { itemKey } from './selection'

describe('itemKey', () => {
  it('distingue un archivo y una carpeta con el mismo id', () => {
    expect(itemKey({ kind: 'file', id: 3 })).not.toBe(itemKey({ kind: 'folder', id: 3 }))
  })
})
