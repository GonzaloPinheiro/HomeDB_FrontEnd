import { Captions, Clapperboard, File as FileIcon, Film, type LucideIcon } from 'lucide-react'
import { Controller, useFormContext, useWatch } from 'react-hook-form'

import { InlineMessage } from '@/shared/components/InlineMessage'
import { Input } from '@/shared/components/ui/input'
import { formatBytes } from '@/shared/lib/formatBytes'

import { FILE_ACTION_LABELS, LANGUAGE_LABELS } from '../labels'
import { LANGUAGES, type FileAction, type OrganizeFormValues } from '../organize'
import type { MediaFileKind, TorrentFile } from '../schemas'
import { OptionSelect } from './OptionSelect'

const KIND_ICONS: Record<MediaFileKind, LucideIcon> = {
  video: Film,
  subtitle: Captions,
  extra: Clapperboard,
  other: FileIcon,
}

type NumberField = 'season' | 'episode' | 'episodeEnd'

const FIELD_LABELS: Record<NumberField, string> = {
  season: 'Temporada',
  episode: 'Capítulo',
  episodeEnd: 'Hasta',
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
  const isSubtitle = file.kind === 'subtitle'
  const numberFields: NumberField[] = type === 'series' ? ['season', 'episode', 'episodeEnd'] : []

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
            <OptionSelect
              {...field}
              options={actions}
              labels={FILE_ACTION_LABELS}
              className="h-8 w-[7rem] shrink-0"
              aria-label={`Qué hacer con ${file.path}`}
            />
          )}
        />
      </div>

      {organizing && (isSubtitle || numberFields.length > 0) && (
        <div className="flex flex-wrap items-end gap-2 pl-7">
          {numberFields.map((name) => (
            <label key={name} className="flex w-[4.5rem] flex-col gap-1 text-[11px] text-text-muted">
              {FIELD_LABELS[name]}
              <Input
                inputMode="numeric"
                autoComplete="off"
                maxLength={4}
                aria-invalid={errors?.[name] !== undefined}
                className="h-8 px-2 text-text-primary"
                {...register(`files.${index}.${name}`)}
              />
            </label>
          ))}
          {isSubtitle && (
            <>
              <div className="flex w-[7rem] flex-col gap-1 text-[11px] text-text-muted">
                <span aria-hidden>Idioma</span>
                <Controller
                  control={control}
                  name={`files.${index}.language`}
                  render={({ field }) => (
                    <OptionSelect
                      {...field}
                      options={LANGUAGES}
                      labels={LANGUAGE_LABELS}
                      placeholder="Elegir"
                      className="h-8 text-text-primary"
                      aria-label={`Idioma de ${file.path}`}
                      aria-invalid={errors?.language !== undefined}
                    />
                  )}
                />
              </div>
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
            </>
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
