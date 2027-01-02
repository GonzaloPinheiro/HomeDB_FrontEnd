import { useFormContext, useWatch } from 'react-hook-form'

import { InlineMessage } from '@/shared/components/InlineMessage'
import { SegmentedControl } from '@/shared/components/SegmentedControl'
import { FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/shared/components/ui/form'
import { Input } from '@/shared/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/shared/components/ui/select'

import { useSeries } from '../api'
import { VERSION_LABELS } from '../labels'
import { findSeries, VERSIONS, wouldDuplicateSeries, type OrganizeFormValues } from '../organize'
import { OptionSelect } from './OptionSelect'

const NEW_SERIES = 'new'

/** Elegir una serie que ya existe rellena título, año e id a la vez: los tres forman el nombre de su carpeta (§5.4). */
function SeriesPicker() {
  const { control, setValue, clearErrors } = useFormContext<OrganizeFormValues>()
  const [title, year, tmdbId] = useWatch({ control, name: ['title', 'year', 'tmdbId'] })
  const query = useSeries(true)
  const series = query.data ?? []
  // No hay estado propio: la elegida es la que coincide con lo escrito
  const current = findSeries(series, { title, year, tmdbId })

  const choose = (value: string) => {
    const chosen = value === NEW_SERIES ? undefined : series[Number(value)]
    setValue('title', chosen?.title ?? '')
    setValue('year', chosen?.year.toString() ?? '')
    setValue('tmdbId', chosen?.tmdbId?.toString() ?? '')
    clearErrors(['title', 'year', 'tmdbId'])
  }

  if (query.data === undefined && query.isError) {
    return <p className="text-xs text-text-muted">No se pudieron cargar las series que ya tienes.</p>
  }
  if (series.length === 0) return null
  return (
    <>
      <Select value={current ? String(series.indexOf(current)) : NEW_SERIES} onValueChange={choose}>
        <SelectTrigger aria-label="Serie">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={NEW_SERIES}>Serie nueva</SelectItem>
          {series.map((item, index) => (
            <SelectItem key={`${item.title} ${item.year} ${item.tmdbId}`} value={String(index)}>
              {item.title} ({item.year})
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {wouldDuplicateSeries(series, { title, year, tmdbId }) && (
        <InlineMessage tone="warning">
          Ya tienes esta serie con otro id de TMDb. Elígela en la lista para no crear otra carpeta.
        </InlineMessage>
      )}
    </>
  )
}

type TextFieldProps = {
  name: 'title' | 'year' | 'tmdbId'
  label: string
  numeric?: boolean
}

function TextField({ name, label, numeric = false }: TextFieldProps) {
  const { control } = useFormContext<OrganizeFormValues>()
  return (
    <FormField
      control={control}
      name={name}
      render={({ field }) => (
        <FormItem className="min-w-0 flex-1 space-y-1">
          <FormLabel className="text-xs text-text-secondary">{label}</FormLabel>
          <FormControl>
            <Input autoComplete="off" inputMode={numeric ? 'numeric' : 'text'} {...field} />
          </FormControl>
          {/* Con su fondo: el texto crítico suelto no contrasta en oscuro (§6.21) */}
          <FormMessage className="w-fit rounded-md bg-critical-bg px-2 py-1 text-critical-text" />
        </FormItem>
      )}
    />
  )
}

// CLAUDE.md §6.19: qué es la descarga. Vale para todos los archivos que se organicen en esta pasada.
export function MediaFields() {
  const { control, setValue, clearErrors } = useFormContext<OrganizeFormValues>()
  const type = useWatch({ control, name: 'type' })

  return (
    <div className="flex flex-col gap-3">
      <SegmentedControl
        aria-label="Tipo"
        value={type}
        options={[
          { value: 'movie', label: 'Película' },
          { value: 'series', label: 'Serie' },
        ]}
        onChange={(value) => {
          setValue('type', value)
          // Lo que faltaba para una serie no falta para una película, y al revés
          clearErrors()
        }}
      />
      {type === 'series' && <SeriesPicker />}
      <TextField name="title" label="Título" />
      <div className="flex gap-3">
        <TextField name="year" label="Año" numeric />
        <TextField name="tmdbId" label="Id de TMDb (opcional)" numeric />
      </div>
      {type === 'movie' && (
        <FormField
          control={control}
          name="version"
          render={({ field }) => (
            <FormItem className="space-y-1">
              <FormLabel className="text-xs text-text-secondary">Versión (opcional)</FormLabel>
              <FormControl>
                <OptionSelect {...field} options={VERSIONS} labels={VERSION_LABELS} />
              </FormControl>
            </FormItem>
          )}
        />
      )}
    </div>
  )
}
