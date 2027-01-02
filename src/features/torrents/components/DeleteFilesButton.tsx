import { Loader2 } from 'lucide-react'
import { useState } from 'react'

import { Modal } from '@/shared/components/Modal'
import { Button } from '@/shared/components/ui/button'

import { useDeleteTorrentFiles } from '../api'

type DeleteFilesButtonProps = {
  torrentId: number
  /** Rutas de todo lo que se borra; vacío = los archivos ya no están y solo se da por organizado. */
  paths: string[]
}

// CLAUDE.md §6.19, §11: borrar del disco todo lo que queda de la descarga, tras confirmar con la
// lista completa. Con los archivos ya desaparecidos (1035) la misma petición solo cambia la fase, y
// es la única forma de que el torrent deje de pedir que se organice (§5.4).
export function DeleteFilesButton({ torrentId, paths }: DeleteFilesButtonProps) {
  const [open, setOpen] = useState(false)
  const remove = useDeleteTorrentFiles()
  const missing = paths.length === 0
  const label = missing ? 'Marcar como organizado' : 'Borrar todo'

  return (
    <>
      <Button type="button" variant="outline" size="sm" onClick={() => setOpen(true)}>
        {label}
      </Button>
      <Modal
        open={open}
        onOpenChange={(value) => !remove.isPending && setOpen(value)}
        title={missing ? label : 'Borrar archivos'}
        footer={
          <>
            <Button variant="outline" onClick={() => setOpen(false)} disabled={remove.isPending}>
              Cancelar
            </Button>
            <Button
              variant="destructive"
              onClick={() => remove.mutate({ torrentId, count: paths.length }, { onSettled: () => setOpen(false) })}
              disabled={remove.isPending}
            >
              {remove.isPending && <Loader2 className="animate-spin" />}
              {label}
            </Button>
          </>
        }
      >
        {missing ? (
          <p className="text-sm text-text-secondary">
            Dejará de aparecer como pendiente. Si los archivos volvieran a estar en el disco antes de confirmar, se
            borrarían.
          </p>
        ) : (
          <div className="flex flex-col gap-3">
            <p className="text-sm text-text-secondary">
              Se borrará del disco todo lo que queda de esta descarga y no se podrá recuperar. Lo que ya hayas organizado
              no se toca.
            </p>
            <ul className="flex max-h-60 flex-col gap-1 overflow-y-auto rounded-lg bg-surface px-3 py-2 text-sm text-text-primary">
              {paths.map((path) => (
                <li key={path} className="[overflow-wrap:anywhere]">
                  {path}
                </li>
              ))}
            </ul>
          </div>
        )}
      </Modal>
    </>
  )
}
