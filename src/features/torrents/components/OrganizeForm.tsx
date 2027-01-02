import { zodResolver } from '@hookform/resolvers/zod'
import { Loader2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'

import { Button } from '@/shared/components/ui/button'
import { Form } from '@/shared/components/ui/form'

import { useOrganizeTorrent, usePreviewOrganize } from '../api'
import {
  getDefaultValues,
  organizeFormSchema,
  toOrganizeRequest,
  type OrganizeFormValues,
  type OrganizeRequest,
} from '../organize'
import type { OrganizeMove, TorrentFile } from '../schemas'
import { DeleteFilesButton } from './DeleteFilesButton'
import { MediaFields } from './MediaFields'
import { OrganizeReview } from './OrganizeReview'
import { TorrentFileRow } from './TorrentFileRow'

type OrganizeFormProps = {
  torrentId: number
  files: TorrentFile[]
}

// CLAUDE.md §6.19: organizar en dos pasos dentro del propio panel: decidir qué se hace con cada
// archivo y revisar el resultado. Lo que se deja sigue en la descarga para otra pasada. Quien la usa
// le pone una `key` con los archivos: si cambian, se empieza de cero con los que quedan.
export function OrganizeForm({ torrentId, files }: OrganizeFormProps) {
  const form = useForm<OrganizeFormValues>({
    resolver: zodResolver(organizeFormSchema),
    defaultValues: getDefaultValues(files),
  })
  const drafts = useWatch({ control: form.control, name: 'files' })
  const preview = usePreviewOrganize()
  const organize = useOrganizeTorrent()
  // Se guarda la petición que se revisó: es exactamente la que se confirma
  const [review, setReview] = useState<{ request: OrganizeRequest; moves: OrganizeMove[] } | null>(null)

  // §11: al volver de la revisión, el foco regresa al botón que la abrió
  const reviewButtonRef = useRef<HTMLButtonElement>(null)
  const wasReviewing = useRef(false)
  useEffect(() => {
    if (wasReviewing.current && review === null) reviewButtonRef.current?.focus()
    wasReviewing.current = review !== null
  }, [review])

  if (review) {
    return (
      <OrganizeReview
        moves={review.moves}
        deletions={review.request.delete}
        isPending={organize.isPending}
        onBack={() => setReview(null)}
        // También si falla: lo revisado ya no vale (destino ocupado, archivos que no están…)
        onConfirm={() => organize.mutate({ torrentId, request: review.request }, { onSettled: () => setReview(null) })}
      />
    )
  }

  const submit = form.handleSubmit((values) => {
    const request = toOrganizeRequest(values)
    // La vista previa solo habla de lo que se mueve (§5.4)
    if (request.files.length === 0) setReview({ request, moves: [] })
    else preview.mutate({ torrentId, request }, { onSuccess: (moves) => setReview({ request, moves }) })
  })

  const organizeCount = drafts.filter((file) => file.action === 'organize').length
  const deleteCount = drafts.filter((file) => file.action === 'delete').length

  return (
    <Form {...form}>
      <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col" noValidate>
        {/* Deshabilitado mientras se calcula la vista previa: lo que se edite entonces no entraría en ella */}
        <fieldset disabled={preview.isPending} className="contents">
          <div className="relative flex min-h-0 flex-1 flex-col gap-3 px-4 pb-4 lg:overflow-y-auto">
            {organizeCount > 0 && <MediaFields />}
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-sm font-semibold text-text-primary">
                {files.length === 1 ? '1 archivo' : `${files.length} archivos`}
              </h3>
              <DeleteFilesButton torrentId={torrentId} paths={files.map((file) => file.path)} />
            </div>
            <ul className="divide-y divide-border-light">
              {files.map((file, index) => (
                <TorrentFileRow key={file.path} file={file} index={index} />
              ))}
            </ul>
          </div>
        </fieldset>

        <div className="sticky bottom-0 flex items-center justify-between gap-3 rounded-b-[14px] border-t border-border-light bg-card p-4 lg:static">
          <span className="text-xs text-text-secondary">
            {organizeCount} para organizar · {deleteCount} para borrar
          </span>
          <Button ref={reviewButtonRef} type="submit" size="sm" disabled={preview.isPending || organizeCount + deleteCount === 0}>
            {preview.isPending && <Loader2 className="animate-spin" />}
            Revisar
          </Button>
        </div>
      </form>
    </Form>
  )
}
