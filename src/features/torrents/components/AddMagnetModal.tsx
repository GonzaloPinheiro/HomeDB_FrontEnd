import { zodResolver } from '@hookform/resolvers/zod'
import { Loader2 } from 'lucide-react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'

import { toApiError } from '@/shared/api/client'
import { ApiErrorCodes } from '@/shared/api/errors'
import { Modal } from '@/shared/components/Modal'
import { Button } from '@/shared/components/ui/button'
import { Form, FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage } from '@/shared/components/ui/form'
import { Input } from '@/shared/components/ui/input'

import { useAddMagnet } from '../api'
import { magnetFormSchema, type MagnetFormValues } from '../schemas'

type AddMagnetModalProps = {
  open: boolean
  onClose: () => void
}

// CLAUDE.md §6.4/§6.19: añadir un torrent por enlace magnet — modal pequeño, un solo campo.
// El backend no admite todavía subir un `.torrent` (§5.4), así que solo hay magnet. Un enlace
// inválido (1030) o ya añadido (1031) se pinta junto al campo, no como toast (§6.20: igual que
// los errores de unicidad del perfil); cualquier otro fallo (sin permiso, red…) sí es toast.
export function AddMagnetModal({ open, onClose }: AddMagnetModalProps) {
  const mutation = useAddMagnet()
  const form = useForm<MagnetFormValues>({
    resolver: zodResolver(magnetFormSchema),
    defaultValues: { magnet: '' },
  })

  const close = () => {
    form.reset()
    mutation.reset()
    onClose()
  }

  const submit = form.handleSubmit((values) => {
    mutation.mutate(values.magnet, {
      onSuccess: (torrent) => {
        toast.success(`"${torrent.name}" añadido`)
        close()
      },
      onError: (error) => {
        const apiError = toApiError(error)
        if (
          apiError.errorCode === ApiErrorCodes.InvalidMagnetLink ||
          apiError.errorCode === ApiErrorCodes.TorrentAlreadyExists
        ) {
          form.setError('magnet', { message: apiError.message })
        } else {
          toast.error(apiError.message)
        }
      },
    })
  })

  return (
    <Modal open={open} onOpenChange={(value) => !value && close()} title="Añadir torrent" size="small">
      <Form {...form}>
        <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
          <FormField
            control={form.control}
            name="magnet"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Enlace magnet</FormLabel>
                <FormControl>
                  <Input
                    autoFocus
                    autoComplete="off"
                    spellCheck={false}
                    placeholder="magnet:?xt=urn:btih:…"
                    className="font-mono text-xs"
                    {...field}
                  />
                </FormControl>
                <FormDescription>
                  Se descargará a la ubicación de medios del servidor. Los archivos .torrent aún no se admiten.
                </FormDescription>
                <FormMessage />
              </FormItem>
            )}
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={close}>
              Cancelar
            </Button>
            {/* CLAUDE.md §11: deshabilitado + carga mientras la mutation está en curso */}
            <Button type="submit" disabled={mutation.isPending}>
              {mutation.isPending ? <Loader2 className="animate-spin" /> : null}
              Añadir
            </Button>
          </div>
        </form>
      </Form>
    </Modal>
  )
}
