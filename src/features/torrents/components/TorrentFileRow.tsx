import { Captions, Clapperboard, File as FileIcon, Film, type LucideIcon } from 'lucide-react'
import { Controller, useFormContext, useWatch } from 'react-hook-form'

import { InlineMessage } from '@/shared/components/InlineMessage'
import { Input } from '@/shared/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/shared/components/ui/select'
import { formatBytes } from '@/shared/lib/formatBytes'

import { FILE_ACTION_LABELS } from '../labels'
import type { FileAction, OrganizeFormValues } from '../organize'
import type { MediaFileKind, TorrentFile } from '../schemas'

const KIND_ICONS: Record<MediaFileKind, LucideIcon> = {
  video: Film,
  subtitle: Captions,
  extra: Clapperboard,
  other: FileIcon,
}

type TextField = 'season' | 'episode' | 'episodeEnd' | 'language'

const FIELD_LABELS: Record<TextField, string> = {
  season: 'Temporada',
  episode: 'Capítulo',
  episodeEnd: 'Hasta',
  language: 'Idioma',
}

/** Los campos en los que `organizeFormSchema` puede marcar un problema. */
const ERROR_FIELDS = ['action', 'season', 'episode', 'episodeEnd', 'language'] as const

// CLAUDE.md §6.19: un archivo de la descarga, qué hacer con él y, si se organiza, los datos que
// hacen falta para su nombre: temporada y capítulo en una serie, idioma y marcas en un subtítulo.
export function TorrentFileRow({ file, index }: { file: TorrentFile; index: number }) {
  const { control, register, formState } = useFormContext<OrganizeFormValues>()
  const type = useWatch({ control, name: 'type' })
  const action = useWatch({ control, name: `files.${index}.action` })
  const errors = formState.errors.files?.[index]
  // Como mucho hay un problema por archivo (`organizeFormSchema`)
  const message = ERROR_FIELDS.map((name) => errors?.[name]?.message).find(Boolean)

  const Icon = KIND_ICONS[file.kind]
  // Lo que no es vídeo ni subtítulo no se puede organizar (§5.4)
  const actions: FileAction[] = file.kind === 'other' ? ['keep', 'delete'] : ['organize', 'keep', 'delete']
  const organizing = action === 'organize'
  const fields: TextField[] = [
    ...(type === 'series' ? (['season', 'episode', 'episodeEnd'] as const) : []),
    ...(file.kind === 'subtitle' ? (['language'] as const) : []),
  ]

  return (
    <li className="flex flex-col gap-2 py-3">
      <div className="flex items-start gap-3">
        <Icon className="mt-0.5 h-4 w-4 shrink-0 text-text-muted" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="line-clamp-2 text-sm font-medium text-text-primary [overflow-wrap:anywhere]" title={file.path}>
            {file.path}
          </p>
          <p className="font-mono text-[11px] text-text-muted">{formatBytes(file.sizeBytes)}</p>
        </div>
        <Controller
          control={control}
          name={`files.${index}.action`}
          render={({ field }) => (
            <Select value={field.value} onValueChange={field.onChange}>
              <SelectTrigger ref={field.ref} className="h-8 w-[7rem] shrink-0" aria-label={`Qué hacer con ${file.path}`}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {actions.map((option) => (
                  <SelectItem key={option} value={option}>
                    {FILE_ACTION_LABELS[option]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        />
      </div>

      {organizing && fields.length > 0 && (
        <div className="flex flex-wrap items-end gap-2 pl-7">
          {fields.map((name) => (
            <label key={name} className="flex w-[4.5rem] flex-col gap-1 text-[11px] text-text-muted">
              {FIELD_LABELS[name]}
              <Input
                inputMode={name === 'language' ? 'text' : 'numeric'}
                autoComplete="off"
                maxLength={name === 'language' ? 3 : 4}
                placeholder={name === 'language' ? 'es' : undefined}
                aria-invalid={errors?.[name] !== undefined}
                className="h-8 px-2 text-text-primary"
                {...register(`files.${index}.${name}`)}
              />
            </label>
          ))}
          {file.kind === 'subtitle' && (
            <div className="flex h-8 items-center gap-3 text-xs text-text-secondary">
              <label className="flex items-center gap-1.5">
                <input type="checkbox" className="h-4 w-4 accent-accent" {...register(`files.${index}.forced`)} />
                Forzado
              </label>
              <label className="flex items-center gap-1.5" title="Para personas sordas o con dificultad para oír">
                <input type="checkbox" className="h-4 w-4 accent-accent" {...register(`files.${index}.sdh`)} />
                SDH
              </label>
            </div>
          )}
        </div>
      )}

      {organizing && message && (
        <InlineMessage tone="critical" className="ml-7 [overflow-wrap:anywhere]">
          {message}
        </InlineMessage>
      )}
    </li>
  )
}
