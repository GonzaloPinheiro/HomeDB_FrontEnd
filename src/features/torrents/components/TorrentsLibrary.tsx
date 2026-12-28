import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'

import { useDebounce } from '@/shared/hooks/useDebounce'
import { useMediaQuery } from '@/shared/hooks/useMediaQuery'
import { notAvailableYet } from '@/shared/lib/notAvailableYet'
import { cn } from '@/shared/lib/utils'

import { IMPLEMENTED_ACTIONS, type TorrentActionId } from '../actions'
import { useTorrents } from '../api'
import { LG_QUERY, XL_QUERY, resolveListLayout } from '../layout'
import { filterBySearch, groupTorrents, sortTorrents, type TorrentGrouping, type TorrentSort } from '../listView'
import { countByCategory } from '../presentation'
import type { Torrent } from '../types'
import { useSelectedTorrent } from '../useSelectedTorrent'
import { AddMagnetModal } from './AddMagnetModal'
import { TorrentFilesPanel } from './TorrentFilesPanel'
import { TorrentConfirmModal, type TorrentConfirmAction } from './TorrentConfirmModal'
import { TorrentList } from './TorrentList'
import { TORRENT_TRIGGER_ATTRIBUTE } from './TorrentRow'
import { TorrentsHeader } from './TorrentsHeader'
import { TorrentsToolbar } from './TorrentsToolbar'

// CLAUDE.md §6.19: pantalla de la biblioteca de torrents. Lista a la izquierda y,
// al seleccionar un torrent, panel de ficheros a la derecha (340px). Por debajo de
// `lg` no hay sitio para los dos: el panel SUSTITUYE a la lista (y a la cabecera y
// los filtros, que no pintan nada mientras se ven los ficheros) y se vuelve con el
// botón del panel, con Esc o con «atrás» del navegador (el torrent abierto vive en
// la URL, `useSelectedTorrent`).
// Modal abierto, como en el explorador de archivos: el torrent de una confirmación se fija al abrir
type ModalState = { type: 'add' } | { type: 'confirm'; action: TorrentConfirmAction; torrent: Torrent } | null

export function TorrentsLibrary() {
  const torrents = useTorrents()
  const [modal, setModal] = useState<ModalState>(null)
  const { selectedId, select, clear } = useSelectedTorrent()
  const isLg = useMediaQuery(LG_QUERY)
  const isXl = useMediaQuery(XL_QUERY)

  // CLAUDE.md §6.19: buscar, ordenar y agrupar son estado de la pantalla, no de la URL (§7.10 es de
  // las tablas de Admin). La búsqueda va con debounce (§11); borrarla se aplica al momento.
  const [search, setSearch] = useState('')
  const debouncedSearch = useDebounce(search)
  const appliedSearch = search === '' ? '' : debouncedSearch
  const [sort, setSort] = useState<TorrentSort>('newest')
  const [grouping, setGrouping] = useState<TorrentGrouping>('status')
  const groups = useMemo(
    () => groupTorrents(sortTorrents(filterBySearch(torrents.data ?? [], appliedSearch), sort), grouping),
    [torrents.data, appliedSearch, sort, grouping],
  )

  // Un id de la URL que no existe (enlace viejo, torrent ya eliminado) = sin selección
  const selected = selectedId === null ? null : (torrents.data?.find((torrent) => torrent.id === selectedId) ?? null)
  const panelOpen = selected !== null
  const replacesList = panelOpen && !isLg
  const layout = resolveListLayout({ panelOpen, isLg, isXl })

  // §11: al cerrar el panel, el foco vuelve al torrent que se estaba viendo
  const previousSelectedId = useRef<number | null>(null)
  const selectedIdForFocus = selected?.id ?? null
  useEffect(() => {
    const closedId = previousSelectedId.current
    previousSelectedId.current = selectedIdForFocus
    if (selectedIdForFocus === null && closedId !== null) {
      document.querySelector<HTMLElement>(`[${TORRENT_TRIGGER_ATTRIBUTE}="${closedId}"]`)?.focus()
    }
  }, [selectedIdForFocus])

  // Esc cierra el panel, salvo que lo haya consumido un menú o diálogo abierto
  // (Radix cancela el evento al cerrarse: `defaultPrevented`)
  const handleKeyDown = (event: KeyboardEvent) => {
    // En el buscador, Esc borra lo escrito: no cierra además el panel
    if (event.target instanceof HTMLInputElement) return
    if (event.key === 'Escape' && !event.defaultPrevented && panelOpen) clear()
  }

  const data = torrents.data

  // CLAUDE.md §6.19: solo cancelar y eliminar están conectadas al backend (§5.4); el resto de la
  // matriz de acciones es maqueta y avisa en vez de quedarse muda
  const handleAction = (torrent: Torrent, action: TorrentActionId) => {
    if (!IMPLEMENTED_ACTIONS.has(action)) {
      notAvailableYet()
      return
    }
    if (action === 'cancel' || action === 'remove') setModal({ type: 'confirm', action, torrent })
  }

  return (
    <div
      onKeyDown={handleKeyDown}
      className="flex min-h-full flex-col gap-[22px] px-4 py-6 sm:px-8 sm:py-[26px]"
    >
      <div className={cn('flex flex-col gap-[22px]', replacesList && 'hidden')}>
        <TorrentsHeader search={search} onSearchChange={setSearch} onAdd={() => setModal({ type: 'add' })} />
        <TorrentsToolbar
          counts={data ? countByCategory(data) : undefined}
          total={data?.length}
          // PENDIENTE (CLAUDE.md §6.19): filtro fijo en "Todas" hasta que haya backend
          active="all"
          grouping={grouping}
          onGroupingChange={setGrouping}
          sort={sort}
          onSortChange={setSort}
        />
      </div>

      {/* minmax(0,1fr) también en la columna única: sin él la pista del grid crece con el
          contenido (nombres largos, rutas) y desborda la pantalla en móvil */}
      <div className={cn('grid grid-cols-[minmax(0,1fr)] items-start gap-5', panelOpen && 'lg:grid-cols-[minmax(0,1fr)_340px]')}>
        <TorrentList
          query={torrents}
          groups={groups}
          layout={layout}
          selectedId={selected?.id ?? null}
          onSelect={select}
          onAction={handleAction}
          onAdd={() => setModal({ type: 'add' })}
          onClearSearch={() => setSearch('')}
          className={cn(replacesList && 'hidden')}
        />
        {selected && <TorrentFilesPanel torrent={selected} onClose={clear} moveFocusOnOpen={replacesList} />}
      </div>

      <AddMagnetModal open={modal?.type === 'add'} onClose={() => setModal(null)} />
      {modal?.type === 'confirm' && (
        <TorrentConfirmModal open onClose={() => setModal(null)} action={modal.action} torrent={modal.torrent} />
      )}
    </div>
  )
}
