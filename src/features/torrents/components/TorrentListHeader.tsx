import { Ban, Trash2, X } from 'lucide-react'

import { SelectCheckbox } from '@/shared/components/SelectCheckbox'
import { Button } from '@/shared/components/ui/button'
import { cn } from '@/shared/lib/utils'

import type { TorrentBulkAction } from '../api'
import { WIDE_ROW_GRID, type ListLayout } from '../layout'

export type TorrentSelectionSummary = {
  count: number
  allSelected: boolean
  /** Cuántos de los seleccionados admiten cada acción (§5.4): depende de la fase de cada uno. */
  cancellable: number
  removable: number
}

type TorrentListHeaderProps = {
  layout: ListLayout
  selection: TorrentSelectionSummary
  onToggleAll: () => void
  onClear: () => void
  onBulkAction: (action: TorrentBulkAction) => void
}

// Misma altura en sus tres formas, para que la lista no salte al empezar a seleccionar (§6.3)
const ROW = 'h-10 border-b border-border-light px-3'

// CLAUDE.md §6.19: fila sobre la lista. Sin selección, las columnas (`wide`) o «Seleccionar todo»
// (`compact`); con selección, la barra de acciones por lote en su sitio.
export function TorrentListHeader({ layout, selection, onToggleAll, onClear, onBulkAction }: TorrentListHeaderProps) {
  const { count, allSelected, cancellable, removable } = selection
  const checkbox = (
    <SelectCheckbox
      checked={allSelected ? true : count > 0 ? 'mixed' : false}
      onToggle={onToggleAll}
      label={allSelected ? 'Deseleccionar todos los torrents' : 'Seleccionar todos los torrents'}
    />
  )

  if (count > 0) {
    // En `compact` la lista es estrecha (móvil, o con el panel al lado): botones de solo icono y número
    const labelClass = layout === 'compact' ? 'sr-only' : undefined
    return (
      <div className={cn(ROW, 'flex items-center gap-2')}>
        {checkbox}
        <span className="min-w-0 flex-1 truncate text-sm font-medium text-text-primary" role="status">
          {count}
          <span className="sr-only sm:not-sr-only"> {count === 1 ? 'seleccionado' : 'seleccionados'}</span>
        </span>
        <div className="flex shrink-0 items-center gap-1">
          {cancellable > 0 && (
            <Button variant="ghost" size="sm" title="Cancelar descargas" onClick={() => onBulkAction('cancel')}>
              {/* `Ban` y no la X de la fila: aquí al lado está la X de quitar la selección */}
              <Ban />
              <span className={labelClass}>Cancelar descargas</span>({cancellable})
            </Button>
          )}
          {removable > 0 && (
            <Button variant="ghost" size="sm" title="Eliminar" onClick={() => onBulkAction('remove')}>
              <Trash2 />
              <span className={labelClass}>Eliminar</span>({removable})
            </Button>
          )}
          <Button variant="outline" size="sm" title="Quitar selección" onClick={onClear}>
            <span className={labelClass}>Quitar selección</span>
            {layout === 'compact' && <X />}
          </Button>
        </div>
      </div>
    )
  }

  if (layout === 'compact') {
    return (
      <div className={cn(ROW, 'flex items-center gap-3 text-xs font-medium text-text-muted')}>
        {checkbox}
        <span>Seleccionar todo</span>
      </div>
    )
  }

  return (
    <div className={cn(WIDE_ROW_GRID, ROW, 'text-xs font-medium uppercase tracking-wide text-text-muted')}>
      {checkbox}
      <span>Nombre</span>
      <span>Estado</span>
      <span>Progreso</span>
      <span className="text-right">Acciones</span>
    </div>
  )
}
