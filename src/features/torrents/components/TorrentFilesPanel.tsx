import { ArrowLeft, CircleAlert, FolderCheck, Hourglass, X } from 'lucide-react'
import { useEffect, useRef } from 'react'

import { toApiError } from '@/shared/api/client'
import { ApiErrorCodes } from '@/shared/api/errors'
import { EmptyState } from '@/shared/components/EmptyState'
import { FloatCard } from '@/shared/components/FloatCard'
import { Button } from '@/shared/components/ui/button'
import { Skeleton } from '@/shared/components/ui/skeleton'

import { useTorrentFiles } from '../api'
import { FILES_PANEL_ID } from '../layout'
import { isActiveStatus, isFinishedStatus } from '../presentation'
import type { Torrent } from '../types'
import { DeleteFilesButton } from './DeleteFilesButton'
import { OrganizeForm } from './OrganizeForm'

type TorrentFilesPanelProps = {
  torrent: Torrent
  onClose: () => void
  /** En móvil el panel sustituye a la lista: al abrirse hay que llevarle el foco, porque la fila que lo tenía se oculta. */
  moveFocusOnOpen: boolean
}

function FilesSkeleton() {
  return (
    <div className="flex flex-col gap-1 px-4 pb-4" aria-hidden>
      {Array.from({ length: 5 }).map((_, index) => (
        <div key={index} className="flex items-center gap-3 py-2">
          <Skeleton className="h-4 w-4 shrink-0" />
          <div className="flex flex-1 flex-col gap-1.5">
            <Skeleton className="h-4 w-2/3" />
            <Skeleton className="h-3 w-12" />
          </div>
          <Skeleton className="h-8 w-28 shrink-0" />
        </div>
      ))}
    </div>
  )
}

/** Lo que hay dentro del panel, según el estado del torrent y de sus archivos. */
function PanelContent({ torrent }: { torrent: Torrent }) {
  const finished = isFinishedStatus(torrent.status)
  const files = useTorrentFiles(torrent.id, finished)

  if (!finished) {
    return isActiveStatus(torrent.status) ? (
      <EmptyState
        icon={Hourglass}
        title="Todavía no ha terminado"
        description="Cuando termine la descarga podrás organizar aquí sus archivos."
        className="py-8"
      />
    ) : (
      <EmptyState
        icon={CircleAlert}
        title="Sin archivos"
        description={torrent.errorMessage ?? 'Esta descarga no llegó a terminar.'}
        className="py-8"
      />
    )
  }
  if (files.isPending) return <FilesSkeleton />
  // `data === undefined` y no `isError` (§7.1)
  if (files.data === undefined) {
    const error = toApiError(files.error)
    const missing = error.errorCode === ApiErrorCodes.MediaItemNotFound
    return (
      <EmptyState
        icon={CircleAlert}
        title={missing ? 'Los archivos ya no están en el disco' : 'No se pudieron cargar los archivos'}
        description={missing ? 'Alguien los ha movido o borrado fuera de HomeDB.' : error.message}
        className="py-8"
        action={
          <div className="flex flex-wrap justify-center gap-2">
            <Button variant="outline" size="sm" onClick={() => void files.refetch()}>
              Reintentar
            </Button>
            {missing && <DeleteFilesButton torrentId={torrent.id} paths={[]} />}
          </div>
        }
      />
    )
  }
  if (files.data.length === 0) {
    return (
      <EmptyState
        icon={FolderCheck}
        title="No queda nada por organizar"
        description={
          torrent.organizedPath === null ? 'Los archivos de esta descarga se borraron.' : `Está en ${torrent.organizedPath}`
        }
        className="py-8"
      />
    )
  }
  return (
    <OrganizeForm
      key={files.data.map((file) => file.path).join('\n')}
      torrentId={torrent.id}
      files={files.data}
    />
  )
}

// CLAUDE.md §6.19: panel de archivos del torrent abierto. En escritorio va junto a la lista
// (420px, fijo mientras se hace scroll); por debajo de `lg` ocupa el sitio de la lista y el botón
// de cabecera es «volver». Organizar se hace aquí mismo (`OrganizeForm`), no en un modal.
export function TorrentFilesPanel({ torrent, onClose, moveFocusOnOpen }: TorrentFilesPanelProps) {
  const headingRef = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    if (moveFocusOnOpen) headingRef.current?.focus()
    // Solo al abrir o cambiar de torrent: si cambia `moveFocusOnOpen` (se gira el móvil) no se roba el foco
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [torrent.id])

  return (
    <aside
      id={FILES_PANEL_ID}
      aria-label={`Archivos de ${torrent.name}`}
      className="animate-in fade-in-0 slide-in-from-right-4 duration-200 motion-reduce:animate-none lg:sticky lg:top-4"
    >
      <FloatCard className="flex flex-col lg:max-h-[calc(100vh-5.5rem)] lg:overflow-hidden">
        {/* En móvil el panel ocupa el sitio de la lista: se vuelve con un botón a la izquierda, como en cualquier pantalla de detalle */}
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={onClose}
          className="mx-2 mt-2 w-fit gap-1.5 self-start text-text-secondary lg:hidden"
        >
          <ArrowLeft />
          Biblioteca
        </Button>

        <div className="flex items-start justify-between gap-3 p-4 pb-3 max-lg:pt-1">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-text-muted">Archivos</p>
            <h2
              ref={headingRef}
              tabIndex={-1}
              className="mt-1 text-base font-semibold leading-snug text-text-primary outline-none [overflow-wrap:anywhere]"
            >
              {torrent.name}
            </h2>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={onClose}
            aria-label="Cerrar archivos"
            // Solo en escritorio: en móvil se vuelve con el botón de arriba. Área táctil real
            // ~44px sin agrandar el icono visual (CLAUDE.md §10/§11)
            className="relative -mr-1.5 -mt-1 hidden h-8 w-8 shrink-0 text-text-muted after:absolute after:-inset-1.5 after:content-[''] hover:text-text-primary lg:inline-flex"
          >
            <X />
          </Button>
        </div>

        {/* `key`: lo escrito para un torrent nunca pasa a otro */}
        <PanelContent key={torrent.id} torrent={torrent} />
      </FloatCard>
    </aside>
  )
}
