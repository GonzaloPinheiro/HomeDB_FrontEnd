import { act, cleanup, render } from '@testing-library/react'
import type { ReactNode } from 'react'
import { MemoryRouter, useLocation, useNavigationType } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { useUsersFilters } from './useUsersFilters'

type Probe = {
  users: ReturnType<typeof useUsersFilters>
  location: ReturnType<typeof useLocation>
  navigationType: ReturnType<typeof useNavigationType>
}

/** Monta el hook dentro de un router en memoria y expone su valor junto a la ubicación actual. */
function setup(initialEntry: string) {
  const probe = {} as Probe
  function Harness(): ReactNode {
    probe.users = useUsersFilters()
    probe.location = useLocation()
    probe.navigationType = useNavigationType()
    return null
  }
  render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <Harness />
    </MemoryRouter>,
  )
  return probe
}

const query = (probe: Probe) => new URLSearchParams(probe.location.search)

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

// CLAUDE.md §7.10: Usuarios no tiene hoy ningún enlace que le fije un filtro por código (al revés de
// Auditoría, que ofrece "Ver actividad" desde aquí) — pero adopta la misma pieza (`useUrlFilters`) que ya
// corrigió esta carrera en Registros y Auditoría, para que si algún día se añade uno (p. ej. simétrico al
// "Ver actividad en Auditoría" de §6.24) no reaparezca el fallo que ya se vio y se arregló dos veces.
describe('useUsersFilters', () => {
  it('lee los filtros y la página de la URL (enlace compartido o refresco)', () => {
    const probe = setup('/admin/users?q=ana&role=Admin&page=3')
    expect(probe.users.filters.q).toBe('ana')
    expect(probe.users.filters.role).toBe('Admin')
    expect(probe.users.page).toBe(3)
    expect(probe.users.activeFilterCount).toBe(2)
    expect(probe.users.textField.value).toBe('ana')
  })

  it('setFilter cambia solo ese filtro y vuelve a la primera página', () => {
    const probe = setup('/admin/users?role=Admin&page=4')
    act(() => probe.users.setFilter({ from: '2026-10-01' }))
    expect(query(probe).get('role')).toBe('Admin')
    expect(query(probe).get('from')).toBe('2026-10-01')
    expect(query(probe).has('page')).toBe(false)
  })

  it('setPage escribe la página, y la primera no deja rastro en la URL', () => {
    const probe = setup('/admin/users')
    act(() => probe.users.setPage(2))
    expect(query(probe).get('page')).toBe('2')
    act(() => probe.users.setPage(1))
    expect(query(probe).has('page')).toBe(false)
  })

  it('escribir en el buscador vuelca a la URL (como "q") solo tras el retardo, y vuelve a la primera página', () => {
    const probe = setup('/admin/users?page=2')
    act(() => probe.users.textField.onChange('mar'))
    expect(probe.users.textField.value).toBe('mar')
    expect(query(probe).has('q')).toBe(false)

    act(() => vi.advanceTimersByTime(300))
    expect(query(probe).get('q')).toBe('mar')
    expect(query(probe).has('page')).toBe(false)
  })

  it('showOnly deja los filtros EXACTAMENTE como se piden y sincroniza el campo de texto', () => {
    const probe = setup('/admin/users?role=User&from=2026-01-01&page=5')
    act(() => probe.users.showOnly({ q: 'mariana', role: 'Admin' }))

    expect(probe.users.filters).toEqual({ q: 'mariana', role: 'Admin', from: null, to: null })
    expect(probe.users.page).toBe(1)
    expect(probe.users.textField.value).toBe('mariana')
  })

  it('un cambio programático del filtro de texto NO es pisado por lo que se estaba escribiendo (la carrera que evita useDebouncedField)', () => {
    const probe = setup('/admin/users')
    act(() => probe.users.textField.onChange('an'))
    act(() => probe.users.showOnly({ q: 'mariana', role: 'Admin' }))
    act(() => vi.advanceTimersByTime(1000))

    expect(query(probe).get('q')).toBe('mariana')
    expect(probe.users.textField.value).toBe('mariana')
  })

  it('clearFilters limpia filtros, página y campo de texto, pero conserva ?settings= del modal', () => {
    const probe = setup('/admin/users?settings=security&role=Admin&q=an&page=2')
    act(() => probe.users.clearFilters())

    expect(probe.users.activeFilterCount).toBe(0)
    expect(probe.users.textField.value).toBe('')
    expect(query(probe).get('settings')).toBe('security')
    expect(query(probe).has('role')).toBe(false)
  })

  it('los cambios usan replace: no apilan entradas en el historial', () => {
    const probe = setup('/admin/users')
    expect(probe.navigationType).toBe('POP')

    act(() => probe.users.setFilter({ role: 'Admin' }))
    expect(probe.navigationType).toBe('REPLACE')

    act(() => probe.users.showOnly({ role: 'User' }))
    expect(probe.navigationType).toBe('REPLACE')
  })
})
