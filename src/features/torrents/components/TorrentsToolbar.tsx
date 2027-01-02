import { ChevronDown } from 'lucide-react'

import { Button } from '@/shared/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/shared/components/ui/dropdown-menu'

import { GROUPING_LABELS, SORT_LABELS } from '../labels'
import { TORRENT_GROUPINGS, TORRENT_SORTS, type TorrentGrouping, type TorrentSort } from '../listView'

type TorrentsToolbarProps = {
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

// CLAUDE.md §6.19: agrupar y ordenar la lista, en cliente (el backend no lo hace, §5.4).
export function TorrentsToolbar({ grouping, onGroupingChange, sort, onSortChange }: TorrentsToolbarProps) {
  return (
    <div className="flex justify-end gap-2">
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
  )
}
