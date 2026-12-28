import { ChevronDown } from 'lucide-react'

import { Button } from '@/shared/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/shared/components/ui/dropdown-menu'
import { cn } from '@/shared/lib/utils'

import { CATEGORY_LABELS, GROUPING_LABELS, SORT_LABELS } from '../labels'
import { TORRENT_GROUPINGS, TORRENT_SORTS, type TorrentGrouping, type TorrentSort } from '../listView'
import { TORRENT_CATEGORIES, type TorrentCategory } from '../types'

export type CategoryFilter = TorrentCategory | 'all'

type TorrentsToolbarProps = {
  /** Cuántos torrents hay por categoría; `undefined` mientras carga (los contadores se ocultan). */
  counts: Record<TorrentCategory, number> | undefined
  total: number | undefined
  active: CategoryFilter
  grouping: TorrentGrouping
  onGroupingChange: (grouping: TorrentGrouping) => void
  sort: TorrentSort
  onSortChange: (sort: TorrentSort) => void
}

type OptionMenuProps<Value extends string> = {
  /** Texto del botón, que ya incluye la opción elegida. */
  label: string
  value: Value
  options: readonly Value[]
  labels: Record<Value, string>
  onChange: (value: Value) => void
}

function OptionMenu<Value extends string>({ label, value, options, labels, onChange }: OptionMenuProps<Value>) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="outline" size="sm" className="gap-1.5">
          {label}
          <ChevronDown aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {/* Radix solo da texto: el valor siempre es una de `options` */}
        <DropdownMenuRadioGroup value={value} onValueChange={(next) => onChange(next as Value)}>
          {options.map((option) => (
            <DropdownMenuRadioItem key={option} value={option}>
              {labels[option]}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

// CLAUDE.md §6.19: categorías como filtro principal (chips con contador) y, a la
// derecha, agrupar y ordenar. En móvil los chips no caben en una línea: la tira
// hace scroll horizontal en vez de partirse en varias filas.
// PENDIENTE (CLAUDE.md §6.19): las categorías son maqueta — `active` es fijo y los chips no
// filtran (solo hay una categoría real). Con más tipos en el backend, `active` pasará a ser
// estado de la pantalla con su `onChange`.
export function TorrentsToolbar({
  counts,
  total,
  active,
  grouping,
  onGroupingChange,
  sort,
  onSortChange,
}: TorrentsToolbarProps) {
  const chips: ReadonlyArray<{ value: CategoryFilter; label: string; count: number | undefined }> = [
    { value: 'all', label: 'Todas', count: total },
    ...TORRENT_CATEGORIES.map((category) => ({
      value: category,
      label: CATEGORY_LABELS[category],
      count: counts?.[category],
    })),
  ]

  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div
        role="group"
        aria-label="Filtrar por categoría"
        className="max-w-full overflow-x-auto rounded-lg bg-surface p-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        <div className="flex w-max gap-1">
          {chips.map((chip) => (
            <button
              key={chip.value}
              type="button"
              aria-pressed={chip.value === active}
              className={cn(
                'inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-3 py-1.5 text-sm font-medium transition-colors',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                chip.value === active
                  ? 'bg-card text-text-primary shadow-sm'
                  : 'text-text-secondary hover:text-text-primary',
              )}
            >
              {chip.label}
              {chip.count !== undefined && <span className="text-xs font-normal text-text-muted">{chip.count}</span>}
            </button>
          ))}
        </div>
      </div>

      <div className="flex gap-2">
        <OptionMenu
          label={grouping === 'none' ? GROUPING_LABELS.none : `Agrupar: ${GROUPING_LABELS[grouping]}`}
          value={grouping}
          options={TORRENT_GROUPINGS}
          labels={GROUPING_LABELS}
          onChange={onGroupingChange}
        />
        <OptionMenu
          label={SORT_LABELS[sort]}
          value={sort}
          options={TORRENT_SORTS}
          labels={SORT_LABELS}
          onChange={onSortChange}
        />
      </div>
    </div>
  )
}
