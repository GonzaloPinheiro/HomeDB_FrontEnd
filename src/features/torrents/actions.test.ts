import { describe, expect, it } from 'vitest'

import { getTorrentActions, IMPLEMENTED_ACTIONS } from './actions'
import { REAL_STATUSES } from './mapping'
import { isActiveStatus } from './presentation'
import { TORRENT_STATUSES } from './types'

describe('getTorrentActions', () => {
  it.each(TORRENT_STATUSES)('%s: tiene acción principal y la primaria no se repite en el menú', (status) => {
    const { primary, menu, destructive } = getTorrentActions(status)
    expect(primary.label).not.toBe('')
    expect(menu.map((action) => action.id)).not.toContain(primary.id)
    // Una cola solo se puede cancelar (no borrar, 409 §5.4): es el único estado sin destructivas
    if (status !== 'queued') expect(destructive.length).toBeGreaterThan(0)
  })

  it.each(TORRENT_STATUSES)('%s: ninguna acción aparece dos veces entre menú y destructivas', (status) => {
    const { menu, destructive } = getTorrentActions(status)
    const ids = [...menu, ...destructive].map((action) => action.id)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it.each(TORRENT_STATUSES)('%s: las acciones comunes están siempre disponibles', (status) => {
    const ids = getTorrentActions(status).menu.map((action) => action.id)
    expect(ids).toEqual(expect.arrayContaining(['changeCategory', 'copyMagnet', 'viewSheet']))
  })

  it('la acción principal depende del estado', () => {
    expect(getTorrentActions('downloading').primary.id).toBe('cancel')
    expect(getTorrentActions('queued').primary.id).toBe('cancel')
    expect(getTorrentActions('downloaded').primary.id).toBe('openFolder')
    expect(getTorrentActions('cancelled').primary.id).toBe('retry')
    expect(getTorrentActions('paused').primary.id).toBe('resume')
    expect(getTorrentActions('seeding').primary.id).toBe('stopSeeding')
    expect(getTorrentActions('error').primary.id).toBe('retry')
    expect(getTorrentActions('contentDeleted').primary.id).toBe('redownload')
  })

  it('con el contenido ya borrado solo se puede quitar de la biblioteca (no hay nada que borrar)', () => {
    expect(getTorrentActions('contentDeleted').destructive.map((action) => action.id)).toEqual(['removeFromLibrary'])
  })

  it('las acciones destructivas que lo necesitan llevan su aclaración', () => {
    const { destructive } = getTorrentActions('downloading')
    expect(destructive.every((action) => action.description !== undefined)).toBe(true)
  })
})

// CLAUDE.md §5.4: el backend responde 409/TorrentInvalidPhase si se cancela algo que no está en
// cola ni descargando, o se borra algo que sí lo está. La matriz es lo que impide ofrecerlo.
describe('acciones reales y las fases del backend', () => {
  const idsOf = (status: (typeof TORRENT_STATUSES)[number]) => {
    const { primary, menu, destructive } = getTorrentActions(status)
    return [primary, ...menu, ...destructive].map((action) => action.id)
  }

  it.each(REAL_STATUSES)('%s: cancelar solo se ofrece si está en curso y eliminar solo si no lo está', (status) => {
    const ids = idsOf(status)
    expect(ids.includes('cancel')).toBe(isActiveStatus(status))
    expect(ids.includes('remove')).toBe(!isActiveStatus(status))
  })

  it('los cinco estados reales son los que produce el backend', () => {
    expect([...REAL_STATUSES].sort()).toEqual(['cancelled', 'downloaded', 'downloading', 'error', 'queued'])
  })

  it('solo cancelar y eliminar están conectadas al backend', () => {
    expect([...IMPLEMENTED_ACTIONS].sort()).toEqual(['cancel', 'remove'])
  })

  it('eliminar aclara que no borra los ficheros descargados (el backend solo quita el registro)', () => {
    const remove = getTorrentActions('error').destructive.find((action) => action.id === 'remove')
    expect(remove?.description).toMatch(/no borra los ficheros/i)
  })
})
