import { Loader2 } from 'lucide-react'
import { toast } from 'sonner'

import { toApiError } from '@/shared/api/client'
import { ApiErrorCodes } from '@/shared/api/errors'
import { Modal } from '@/shared/components/Modal'
import { Button } from '@/shared/components/ui/button'

import { useCancelTorrent, useDeleteTorrent, type TorrentBulkAction } from '../api'
import type { Torrent } from '../types'

type TorrentConfirmModalProps = {
  open: boolean
  onClose: () => void
  action: TorrentBulkAction
  torrent: Torrent
  onDone: (done: Torrent[]) => void
}

// CLAUDE.md §6.4/§11: confirmación antes de cancelar una descarga o quitar un torrent — modal
// pequeño, mensaje + Cancelar/acción. El torrent se fija al abrir (lo decide la pantalla), así que
// aunque la lista se refresque detrás el modal sigue hablando de lo que el usuario eligió.
// Un 404/409 (1032/1033) significa que la lista estaba desactualizada (otro usuario, o la fase
// cambió sola): ya hay un toast con la causa, la lista se refresca y repetir fallaría igual,
// así que el modal se cierra. Cualquier otro fallo lo deja abierto para reintentar.
export function TorrentConfirmModal({ open, onClose, action, torrent, onDone }: TorrentConfirmModalProps) {
  const cancelMutation = useCancelTorrent()
  const deleteMutation = useDeleteTorrent()
  const mutation = action === 'cancel' ? cancelMutation : deleteMutation

  const confirm = () => {
    mutation.mutate(torrent.id, {
      onSuccess: () => {
        toast.success(action === 'cancel' ? 'Descarga cancelada' : 'Torrent eliminado')
        onDone([torrent])
        onClose()
      },
      onError: (error) => {
        const { errorCode } = toApiError(error)
        if (errorCode === ApiErrorCodes.TorrentNotFound || errorCode === ApiErrorCodes.TorrentInvalidPhase) onClose()
      },
    })
  }

  return (
    <Modal
      open={open}
      onOpenChange={(value) => !value && onClose()}
      title={action === 'cancel' ? 'Cancelar descarga' : 'Eliminar torrent'}
      size="small"
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            {action === 'cancel' ? 'Volver' : 'Cancelar'}
          </Button>
          <Button variant="destructive" onClick={confirm} disabled={mutation.isPending}>
            {mutation.isPending ? <Loader2 className="animate-spin" /> : null}
            {action === 'cancel' ? 'Cancelar descarga' : 'Eliminar'}
          </Button>
        </>
      }
    >
      <p className="text-sm text-text-secondary">
        {action === 'cancel'
          ? `¿Seguro que quieres cancelar la descarga de "${torrent.name}"? Quedará como cancelada y podrás volver a añadirla con su enlace magnet.`
          : `¿Seguro que quieres eliminar "${torrent.name}" de la lista? Los archivos que ya se hayan descargado no se borran.`}
      </p>
    </Modal>
  )
}
