import { Loader2 } from 'lucide-react'

import { InlineMessage } from '@/shared/components/InlineMessage'
import { Modal } from '@/shared/components/Modal'
import { Button } from '@/shared/components/ui/button'

import { useBulkTorrentAction, type TorrentBulkAction } from '../api'
import type { Torrent } from '../types'

type BulkTorrentModalProps = {
  open: boolean
  onClose: () => void
  action: TorrentBulkAction
  torrents: Torrent[]
  /** Los que sí se hicieron, para quitarlos de la selección. */
  onDone: (done: Torrent[]) => void
}

const MAX_NAMES_SHOWN = 5

// CLAUDE.md §6.4/§11: confirmación antes de cancelar o eliminar varios torrents, con el recuento y
// los primeros nombres. Con uno solo se usa `TorrentConfirmModal`. Los torrents se fijan al abrir.
export function BulkTorrentModal({ open, onClose, action, torrents, onDone }: BulkTorrentModalProps) {
  const bulk = useBulkTorrentAction(action)
  const isCancel = action === 'cancel'
  const unorganized = torrents.filter((torrent) => torrent.status === 'downloaded').length
  const shown = torrents.slice(0, MAX_NAMES_SHOWN)

  const confirm = () => {
    bulk.mutate(torrents, { onSuccess: (result) => onDone(result.succeeded), onSettled: onClose })
  }

  return (
    <Modal
      open={open}
      onOpenChange={(value) => !value && !bulk.isPending && onClose()}
      title={isCancel ? `Cancelar ${torrents.length} descargas` : `Eliminar ${torrents.length} torrents`}
      size="small"
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={bulk.isPending}>
            {isCancel ? 'Volver' : 'Cancelar'}
          </Button>
          <Button variant="destructive" onClick={confirm} disabled={bulk.isPending}>
            {bulk.isPending ? <Loader2 className="animate-spin" /> : null}
            {isCancel ? 'Cancelar descargas' : 'Eliminar'}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <p className="text-sm text-text-secondary">
          {isCancel
            ? `¿Seguro que quieres cancelar ${torrents.length} descargas? Quedarán como canceladas.`
            : `¿Seguro que quieres eliminar ${torrents.length} torrents de la lista? No se borra ningún archivo del disco.`}
        </p>
        <ul className="flex flex-col gap-0.5 rounded-lg bg-surface px-3 py-2 text-sm text-text-primary">
          {shown.map((torrent) => (
            <li key={torrent.id} className="truncate">
              {torrent.name}
            </li>
          ))}
          {torrents.length > shown.length && (
            <li className="text-text-muted">y {torrents.length - shown.length} más…</li>
          )}
        </ul>
        {!isCancel && unorganized > 0 && (
          <InlineMessage tone="warning">
            {unorganized === 1 ? 'Uno tiene' : `${unorganized} tienen`} archivos sin organizar: seguirán ocupando espacio y
            ya no podrás organizarlos ni borrarlos desde HomeDB.
          </InlineMessage>
        )}
      </div>
    </Modal>
  )
}
