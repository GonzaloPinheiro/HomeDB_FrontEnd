import type { UseQueryResult } from '@tanstack/react-query'
import { CircleAlert, Download, Plus, SearchX } from 'lucide-react'

import { toApiError } from '@/shared/api/client'
import { EmptyState } from '@/shared/components/EmptyState'
import { FloatCard } from '@/shared/components/FloatCard'
import { Button } from '@/shared/components/ui/button'
import { cn } from '@/shared/lib/utils'

import type { TorrentActionId } from '../actions'
import type { TorrentBulkAction } from '../api'
import { STATUS_LABELS } from '../labels'
import type { ListLayout } from '../layout'
import type { TorrentGroup } from '../listView'
import type { Torrent } from '../types'
import { TorrentListHeader, type TorrentSelectionSummary } from './TorrentListHeader'
import { TorrentListSkeleton } from './TorrentListSkeleton'
import { TorrentRow } from './TorrentRow'

type TorrentListProps = {
  query: UseQueryResult<Torrent[]>
  /** Lo que se pinta: la lista ya filtrada, ordenada y agrupada (`listView.ts`). */
  groups: TorrentGroup[]
  layout: ListLayout
  selectedId: number | null
  onSelect: (id: number) => void
  onAction: (torrent: Torrent, action: TorrentActionId) => void
  /** Abre el modal de añadir desde el estado vacío (§6.9: botón solo si hay algo que hacer). */
  onAdd: () => void
  /** Quita la búsqueda cuando no coincide nada. */
  onClearSearch: () => void
  /** Selección múltiple (§6.19). */
  selection: TorrentSelectionSummary
  isChecked: (torrent: Torrent) => boolean
  onCheck: (torrent: Torrent, modifiers: { shift: boolean }) => void
  onToggleAll: () => void
  onClearSelection: () => void
  onBulkAction: (action: TorrentBulkAction) => void
  className?: string
}

// CLAUDE.md §6.19: tarjeta con la lista de torrents y sus estados de carga, error
// y vacío (§6.9, §6.10). El error se decide con `data === undefined` y no con
// `isError` (§7.1): un refetch fallido no debe tapar una lista que ya se tiene.
export function TorrentList({
  query,
  groups,
  layout,
  selectedId,
  onSelect,
  onAction,
  onAdd,
  onClearSearch,
  selection,
  isChecked,
  onCheck,
  onToggleAll,
  onClearSelection,
  onBulkAction,
  className,
}: TorrentListProps) {
  const torrents = query.data

  return (
    <FloatCard className={cn('p-2', className)}>
      {query.isPending ? (
        <TorrentListSkeleton />
      ) : torrents === undefined ? (
        <EmptyState
          icon={CircleAlert}
          title="No se pudieron cargar los torrents"
          description={toApiError(query.error).message}
          action={
            <Button variant="outline" onClick={() => void query.refetch()}>
              Reintentar
            </Button>
          }
        />
      ) : torrents.length === 0 ? (
        <EmptyState
          icon={Download}
          title="Todavía no hay torrents"
          description="Añade un enlace magnet y aparecerá aquí."
          action={
            <Button onClick={onAdd}>
              <Plus />
              Añadir torrent
            </Button>
          }
        />
      ) : groups.length === 0 ? (
        <EmptyState
          icon={SearchX}
          title="Sin resultados"
          description="Ningún torrent coincide con la búsqueda."
          action={
            <Button variant="outline" onClick={onClearSearch}>
              Limpiar filtros
            </Button>
          }
        />
      ) : (
        <>
          <TorrentListHeader
            layout={layout}
            selection={selection}
            onToggleAll={onToggleAll}
            onClear={onClearSelection}
            onBulkAction={onBulkAction}
          />
          {groups.map((group) => {
            const title = group.status && STATUS_LABELS[group.status]
            return (
              <section key={group.status ?? 'all'} aria-label={title ?? 'Torrents'}>
                {title && (
                  <h2 className="px-3 pb-1 pt-3 text-xs font-semibold text-text-secondary">
                    {title} · {group.torrents.length}
                  </h2>
                )}
                <ul className="flex flex-col gap-0.5 pt-1">
                  {group.torrents.map((torrent) => (
                    <TorrentRow
                      key={torrent.id}
                      torrent={torrent}
                      layout={layout}
                      selected={torrent.id === selectedId}
                      checked={isChecked(torrent)}
                      onCheck={onCheck}
                      onSelect={onSelect}
                      onAction={onAction}
                    />
                  ))}
                </ul>
              </section>
            )
          })}
        </>
      )}
    </FloatCard>
  )
}
