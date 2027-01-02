import { describe, expect, it } from 'vitest'

import { canPerform, getTorrentActions } from './actions'
import { isActiveStatus } from './presentation'
import { TORRENT_STATUSES } from './types'

// CLAUDE.md §5.4: el backend responde 409/TorrentInvalidPhase fuera de estas fases
describe('acciones según la fase del backend', () => {
  it.each(TORRENT_STATUSES)('%s: cancelar solo en cola o descargando', (status) => {
    expect(canPerform(status, 'cancel')).toBe(status === 'queued' || status === 'downloading')
  })

  it.each(TORRENT_STATUSES)('%s: eliminar solo si no está en curso', (status) => {
    expect(canPerform(status, 'remove')).toBe(!isActiveStatus(status))
  })

  it('organizar se ofrece en la fila solo cuando quedan vídeos por decidir', () => {
    expect(TORRENT_STATUSES.filter((status) => canPerform(status, 'organize'))).toEqual(['downloaded'])
  })

  it('moviendo no hay nada que hacer', () => {
    expect(getTorrentActions('moving')).toEqual([])
  })
})
