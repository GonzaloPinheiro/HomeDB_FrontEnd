import { act, renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { useSelection } from './useSelection'

const ITEMS = ['a', 'b', 'c']
const keyOf = (item: string) => item

// El resto de reglas (ámbito, visible, rangos) lo cubre `useFileSelection.test.tsx`
describe('useSelection · deselect', () => {
  it('quita solo lo indicado: lo demás sigue marcado', () => {
    const { result } = renderHook(() => useSelection(ITEMS, keyOf))
    act(() => result.current.selectAll())
    act(() => result.current.deselect(['a', 'c']))
    expect(result.current.selectedItems).toEqual(['b'])
  })

  it('quitar algo que no estaba marcado no cambia nada', () => {
    const { result } = renderHook(() => useSelection(ITEMS, keyOf))
    act(() => result.current.toggle('b'))
    act(() => result.current.deselect(['a']))
    expect(result.current.selectedItems).toEqual(['b'])
  })
})
