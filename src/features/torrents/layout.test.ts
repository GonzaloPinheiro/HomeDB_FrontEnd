import { describe, expect, it } from 'vitest'

import { resolveListLayout } from './layout'

describe('resolveListLayout', () => {
  it('sin panel: tabla desde lg', () => {
    expect(resolveListLayout({ panelOpen: false, isLg: true, isXxl: false })).toBe('wide')
    expect(resolveListLayout({ panelOpen: false, isLg: false, isXxl: false })).toBe('compact')
  })

  it('con panel al lado: la lista pierde 420px, así que la tabla solo cabe desde 2xl', () => {
    expect(resolveListLayout({ panelOpen: true, isLg: true, isXxl: false })).toBe('compact')
    expect(resolveListLayout({ panelOpen: true, isLg: true, isXxl: true })).toBe('wide')
  })

  it('por debajo de lg siempre compact', () => {
    expect(resolveListLayout({ panelOpen: true, isLg: false, isXxl: false })).toBe('compact')
  })
})
