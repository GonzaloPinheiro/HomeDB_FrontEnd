import { FolderInput, Trash2, X, type LucideIcon } from 'lucide-react'

import { Button } from '@/shared/components/ui/button'
import { cn } from '@/shared/lib/utils'

import { ACTION_LABELS, getTorrentActions, type TorrentActionId } from '../actions'
import type { Torrent } from '../types'

const ACTION_ICONS: Record<TorrentActionId, LucideIcon> = {
  cancel: X,
  organize: FolderInput,
  remove: Trash2,
}

type TorrentRowActionsProps = {
  torrent: Torrent
  onAction: (torrent: Torrent, action: TorrentActionId) => void
}

// CLAUDE.md §6.19: como mucho hay dos acciones por estado, así que van a la vista y sin menú.
// Cancelar y eliminar abren su confirmación (§11); organizar abre el panel de archivos.
export function TorrentRowActions({ torrent, onAction }: TorrentRowActionsProps) {
  return (
    <div className="flex items-center justify-end gap-1">
      {getTorrentActions(torrent.status).map((action) => {
        const Icon = ACTION_ICONS[action]
        return (
          <Button
            key={action}
            type="button"
            variant="ghost"
            size="icon"
            title={ACTION_LABELS[action]}
            aria-label={`${ACTION_LABELS[action]}: ${torrent.name}`}
            onClick={() => onAction(torrent, action)}
            className={cn(
              // Área táctil real algo mayor sin agrandar el icono (CLAUDE.md §10/§11)
              "relative h-8 w-8 after:absolute after:-inset-y-1.5 after:inset-x-0 after:content-['']",
              action === 'remove' ? 'text-text-muted hover:text-text-primary' : 'text-text-primary',
            )}
          >
            <Icon />
          </Button>
        )
      })}
    </div>
  )
}
