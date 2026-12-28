import { useCallback, useMemo, useState } from 'react'

import { addRange, toggleKey, type SelectionKey } from '@/shared/lib/selection'

const EMPTY: ReadonlySet<SelectionKey> = new Set()

type Scope = string | number | null
type State = { scope: Scope; keys: ReadonlySet<SelectionKey>; anchor: SelectionKey | null }

// CLAUDE.md §6.3: estado de la selección múltiple. Reglas que importan:
// - Se acota a un ámbito (`scope`, p. ej. la carpeta abierta): al cambiar, la
//   selección se reinicia (patrón de React de "ajustar estado cuando cambia una
//   prop", durante el render y sin efecto). Si solo se IGNORARA la selección de
//   otro ámbito, al volver al anterior reaparecería.
// - `selectedItems` sale de la lista VISIBLE: lo que oculta el buscador, ha
//   desaparecido tras una acción o ya no existe nunca se opera por error, y la
//   cuenta de la barra coincide siempre con lo que se ve.
// `keyOf` debe ser estable (una función de módulo), o la memoización no sirve.
export function useSelection<Item>(
  visibleItems: readonly Item[],
  keyOf: (item: Item) => SelectionKey,
  scope: Scope = null,
) {
  const [state, setState] = useState<State>({ scope, keys: EMPTY, anchor: null })

  if (state.scope !== scope) {
    setState({ scope, keys: EMPTY, anchor: null })
  }
  // En el render de transición (antes de que se aplique el reinicio) se ve vacío.
  const keys = state.scope === scope ? state.keys : EMPTY

  const visibleKeys = useMemo(() => visibleItems.map(keyOf), [visibleItems, keyOf])
  const selectedItems = useMemo(
    () => visibleItems.filter((item) => keys.has(keyOf(item))),
    [visibleItems, keys, keyOf],
  )

  const update = useCallback(
    (change: (current: Omit<State, 'scope'>) => Omit<State, 'scope'>) => {
      setState((previous) => ({ scope, ...change(previous.scope === scope ? previous : { keys: EMPTY, anchor: null }) }))
    },
    [scope],
  )

  const isSelected = useCallback((item: Item) => keys.has(keyOf(item)), [keys, keyOf])

  const toggle = useCallback(
    (item: Item) => {
      const key = keyOf(item)
      update((current) => ({ keys: toggleKey(current.keys, key), anchor: key }))
    },
    [update, keyOf],
  )

  /** Clic con Shift: rango desde el último marcado. Sin Shift: alterna ese elemento. */
  const select = useCallback(
    (item: Item, modifiers: { shift: boolean }) => {
      const key = keyOf(item)
      update((current) =>
        modifiers.shift
          ? { keys: addRange(current.keys, visibleKeys, current.anchor, key), anchor: current.anchor ?? key }
          : { keys: toggleKey(current.keys, key), anchor: key },
      )
    },
    [update, visibleKeys, keyOf],
  )

  /** Quita de la selección, p. ej. lo que un lote ya hizo: lo que falló se queda marcado. */
  const deselect = useCallback(
    (items: readonly Item[]) => {
      update((current) => {
        const next = new Set(current.keys)
        for (const item of items) next.delete(keyOf(item))
        return { keys: next, anchor: current.anchor }
      })
    },
    [update, keyOf],
  )

  const selectAll = useCallback(() => {
    update(() => ({ keys: new Set(visibleKeys), anchor: null }))
  }, [update, visibleKeys])

  const clear = useCallback(() => {
    update(() => ({ keys: EMPTY, anchor: null }))
  }, [update])

  const count = selectedItems.length
  const allSelected = visibleItems.length > 0 && count === visibleItems.length

  /** Casilla de cabecera: selecciona todo lo visible, o vacía si ya estaba todo marcado. */
  const toggleAll = useCallback(() => {
    if (allSelected) clear()
    else selectAll()
  }, [allSelected, clear, selectAll])

  return { selectedItems, count, allSelected, isSelected, toggle, select, deselect, selectAll, toggleAll, clear }
}
