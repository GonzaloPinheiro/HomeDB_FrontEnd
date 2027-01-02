import { z } from 'zod'

import type { Series, TorrentFile } from './schemas'

// CLAUDE.md §6.19, §5.4: lógica pura del formulario de organizar (valores iniciales, validación y
// cuerpo de la petición). Las reglas repiten las de `MediaNameBuilder` y `MediaOrganizerService`
// a propósito: el backend las rechaza todas con el mismo 1034 y el motivo en inglés, sin decir qué
// archivo falla. Si cambian allí, cambiarlas aquí.

export type FileAction = 'organize' | 'keep' | 'delete'
export type MediaType = 'movie' | 'series'

// Decisión del usuario: listas cortas en vez de texto libre. El backend admite más (§5.4)
export const LANGUAGES = ['es', 'en'] as const
export type Language = (typeof LANGUAGES)[number]
export const VERSIONS = ['none', '720p', '1080p', '2160p'] as const
export type Version = (typeof VERSIONS)[number]

// Los números son texto en el formulario: un campo vacío no es un 0
const fileDraftSchema = z.object({
  path: z.string(),
  kind: z.enum(['video', 'subtitle', 'extra', 'other']),
  action: z.enum(['organize', 'keep', 'delete']),
  season: z.string().trim(),
  episode: z.string().trim(),
  /** Último capítulo de un archivo doble; vacío = solo `episode`. */
  episodeEnd: z.string().trim(),
  /** Vacío = sin elegir todavía. */
  language: z.enum(['', ...LANGUAGES]),
  forced: z.boolean(),
  sdh: z.boolean(),
})
export type FileDraft = z.infer<typeof fileDraftSchema>

const MIN_YEAR = 1900

function isNumberBetween(value: string, min: number, max: number): boolean {
  return /^\d+$/.test(value) && Number(value) >= min && Number(value) <= max
}

/** Qué le falta a un archivo que se va a organizar, o `null`. */
function findFileProblem(type: MediaType, file: FileDraft): { field: keyof FileDraft; message: string } | null {
  if (type === 'series') {
    if (!isNumberBetween(file.season, 0, 999)) return { field: 'season', message: 'Indica la temporada (0 = especiales)' }
    if (!isNumberBetween(file.episode, 1, 9999)) return { field: 'episode', message: 'Indica el capítulo' }
    if (file.episodeEnd !== '' && !isNumberBetween(file.episodeEnd, Number(file.episode) + 1, 9999)) {
      return { field: 'episodeEnd', message: 'El último capítulo debe ser mayor que el primero' }
    }
  }
  if (file.kind === 'subtitle' && file.language === '') return { field: 'language', message: 'Elige el idioma' }
  return null
}

/** Lo que distingue el nombre final de un archivo dentro de la misma petición: si coincide, chocan. */
function targetKey(type: MediaType, file: FileDraft): string {
  const extension = file.path.slice(file.path.lastIndexOf('.')).toLowerCase()
  const episode = type === 'series' ? [Number(file.season), Number(file.episode), Number(file.episodeEnd)] : []
  const subtitle = file.kind === 'subtitle' ? [file.language, file.forced, file.sdh] : []
  return [...episode, ...subtitle, extension].join('|')
}

export const organizeFormSchema = z
  .object({
    type: z.enum(['movie', 'series']),
    title: z.string().trim(),
    year: z.string().trim(),
    tmdbId: z.string().trim(),
    /** Solo películas: distingue dos versiones de la misma. */
    version: z.enum(VERSIONS),
    files: z.array(fileDraftSchema),
  })
  .superRefine((values, context) => {
    const organized = values.files.flatMap((file, index) => (file.action === 'organize' ? [{ file, index }] : []))
    // Solo borrar: el título y el resto no hacen falta (§5.4)
    if (organized.length === 0) return

    const fail = (path: Array<string | number>, message: string) => context.addIssue({ code: 'custom', path, message })
    const maxYear = new Date().getUTCFullYear() + 1
    if (values.title === '') fail(['title'], 'Escribe el título')
    if (!isNumberBetween(values.year, MIN_YEAR, maxYear)) fail(['year'], `Entre ${MIN_YEAR} y ${maxYear}`)
    if (values.tmdbId !== '' && !isNumberBetween(values.tmdbId, 1, 999_999_999)) fail(['tmdbId'], 'Solo números')

    const pathByTarget = new Map<string, string>()
    for (const { file, index } of organized) {
      const problem = findFileProblem(values.type, file)
      if (problem) {
        fail(['files', index, problem.field], problem.message)
        continue
      }
      const key = targetKey(values.type, file)
      const twin = pathByTarget.get(key)
      if (twin !== undefined) fail(['files', index, 'action'], `Tendría el mismo nombre que «${twin}»: deja uno para otra pasada`)
      else pathByTarget.set(key, file.path)
    }
  })
export type OrganizeFormValues = z.infer<typeof organizeFormSchema>

const LANGUAGE_BY_TAG = new Map<string, Language>([
  ['es', 'es'],
  ['spa', 'es'],
  ['en', 'en'],
  ['eng', 'en'],
])

/** «Dark.S01E01.es.srt» -> «es». Vacío si el nombre no lo dice: mejor pedirlo que suponerlo. */
export function suggestLanguage(path: string): Language | '' {
  return LANGUAGE_BY_TAG.get(path.toLowerCase().split('.').at(-2) ?? '') ?? ''
}

/** «Dark.S01E01.mkv» -> «Dark»: el nombre del vídeo más grande hasta su primer punto. Vacío si no hay vídeos. */
export function suggestTitle(files: readonly TorrentFile[]): string {
  const [main] = files.filter((file) => file.kind === 'video').sort((a, b) => b.sizeBytes - a.sizeBytes)
  const fileName = main?.path.split('/').at(-1) ?? ''
  return fileName.split('.')[0].trim()
}

/** Vídeos y subtítulos se organizan; muestras, tráileres y lo demás se dejan. Nunca se propone borrar. */
export function getDefaultValues(files: readonly TorrentFile[]): OrganizeFormValues {
  return {
    type: files.some((file) => file.season !== null) ? 'series' : 'movie',
    title: suggestTitle(files),
    year: '',
    tmdbId: '',
    version: 'none',
    files: files.map((file) => ({
      path: file.path,
      kind: file.kind,
      action: file.kind === 'video' || file.kind === 'subtitle' ? 'organize' : 'keep',
      season: file.season?.toString() ?? '',
      episode: file.episode?.toString() ?? '',
      episodeEnd: file.episodeEnd?.toString() ?? '',
      language: file.kind === 'subtitle' ? suggestLanguage(file.path) : '',
      forced: false,
      sdh: false,
    })),
  }
}

/** Cuerpo de `POST /torrents/{id}/organize` y de su vista previa (§5.4). */
export type OrganizeRequest = {
  /** `MediaType` del backend: 1 película, 2 serie. */
  type: 1 | 2
  title: string
  year: number
  tmdbId: number | null
  versionLabel: string | null
  files: Array<{
    path: string
    season: number | null
    episode: number | null
    episodeEnd: number | null
    language: string | null
    forced: boolean
    sdh: boolean
  }>
  delete: string[]
}

const toNumber = (value: string) => (value === '' ? null : Number(value))

/** Supone valores ya validados. Lo que se deja no va en la petición. */
export function toOrganizeRequest(values: OrganizeFormValues): OrganizeRequest {
  const isSeries = values.type === 'series'
  return {
    type: isSeries ? 2 : 1,
    title: values.title,
    year: Number(values.year),
    tmdbId: toNumber(values.tmdbId),
    versionLabel: isSeries || values.version === 'none' ? null : values.version,
    files: values.files
      .filter((file) => file.action === 'organize')
      .map((file) => {
        const isSubtitle = file.kind === 'subtitle'
        return {
          path: file.path,
          season: isSeries ? toNumber(file.season) : null,
          episode: isSeries ? toNumber(file.episode) : null,
          episodeEnd: isSeries ? toNumber(file.episodeEnd) : null,
          language: isSubtitle ? file.language : null,
          forced: isSubtitle && file.forced,
          sdh: isSubtitle && file.sdh,
        }
      }),
    delete: values.files.filter((file) => file.action === 'delete').map((file) => file.path),
  }
}

type SeriesFields = Pick<OrganizeFormValues, 'title' | 'year' | 'tmdbId'>

const sameTitle = (series: Series, fields: SeriesFields) =>
  series.title.toLowerCase() === fields.title.trim().toLowerCase() && String(series.year) === fields.year.trim()

/** La serie que ya existe con exactamente esos datos, o `undefined` si sería una carpeta nueva. */
export function findSeries(series: readonly Series[], fields: SeriesFields): Series | undefined {
  return series.find((item) => sameTitle(item, fields) && (item.tmdbId?.toString() ?? '') === fields.tmdbId.trim())
}

/**
 * CLAUDE.md §5.4: el id de TMDb forma parte del nombre de la carpeta. Mismo título y año con otro
 * id crearía una segunda carpeta de la misma serie.
 */
export function wouldDuplicateSeries(series: readonly Series[], fields: SeriesFields): boolean {
  return findSeries(series, fields) === undefined && series.some((item) => sameTitle(item, fields))
}

/** «3 archivos organizados y 1 borrado». */
export function describeOrganized(request: OrganizeRequest): string {
  const organized = request.files.length
  const deleted = request.delete.length
  const parts: string[] = []
  if (organized > 0) parts.push(organized === 1 ? '1 archivo organizado' : `${organized} archivos organizados`)
  if (deleted > 0) {
    const noun = organized > 0 ? '' : deleted === 1 ? 'archivo ' : 'archivos '
    parts.push(`${deleted} ${noun}${deleted === 1 ? 'borrado' : 'borrados'}`)
  }
  return parts.join(' y ')
}
