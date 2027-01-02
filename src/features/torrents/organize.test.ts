import { describe, expect, it } from 'vitest'

import {
  describeOrganized,
  findSeries,
  getDefaultValues,
  organizeFormSchema,
  suggestLanguage,
  suggestTitle,
  toOrganizeRequest,
  wouldDuplicateSeries,
  type FileDraft,
  type OrganizeFormValues,
} from './organize'
import type { TorrentFile } from './schemas'

const file = (overrides: Partial<TorrentFile>): TorrentFile => ({
  path: 'a.mkv',
  sizeBytes: 1,
  kind: 'video',
  season: null,
  episode: null,
  episodeEnd: null,
  ...overrides,
})

const draft = (overrides: Partial<FileDraft>): FileDraft => ({
  path: 'a.mkv',
  kind: 'video',
  action: 'organize',
  season: '',
  episode: '',
  episodeEnd: '',
  language: '',
  forced: false,
  sdh: false,
  ...overrides,
})

const values = (overrides: Partial<OrganizeFormValues>): OrganizeFormValues => ({
  type: 'movie',
  title: 'Alien',
  year: '1979',
  tmdbId: '',
  version: 'none',
  files: [draft({})],
  ...overrides,
})

/** Rutas de los campos con error, «files.0.season». */
const errorsOf = (input: OrganizeFormValues) =>
  organizeFormSchema.safeParse(input).error?.issues.map((issue) => issue.path.join('.')) ?? []

describe('getDefaultValues', () => {
  it('organiza vídeos y subtítulos, deja lo demás y nunca propone borrar', () => {
    const result = getDefaultValues([
      file({ path: 'a.mkv' }),
      file({ path: 'a.srt', kind: 'subtitle' }),
      file({ path: 'sample.mkv', kind: 'extra' }),
      file({ path: 'info.nfo', kind: 'other' }),
    ])
    expect(result.files.map((item) => item.action)).toEqual(['organize', 'organize', 'keep', 'keep'])
  })

  it('con algún capítulo sugerido propone serie y rellena los números; si no, película', () => {
    const series = getDefaultValues([file({ season: 0, episode: 3, episodeEnd: 4 })])
    expect(series.type).toBe('series')
    expect(series.files[0]).toMatchObject({ season: '0', episode: '3', episodeEnd: '4' })
    expect(getDefaultValues([file({})]).type).toBe('movie')
  })
})

describe('suggestLanguage', () => {
  it.each([
    ['Subs/Dark.S01E01.es.srt', 'es'],
    ['Dark.ENG.srt', 'en'],
    ['Dark.spa.srt', 'es'],
    // No está entre las opciones: se pide
    ['Dark.fr.srt', ''],
    ['Dark.srt', ''],
    ['Dark.S01E01.srt', ''],
    ['srt', ''],
  ])('%s -> «%s»', (path, expected) => {
    expect(suggestLanguage(path)).toBe(expected)
  })
})

describe('suggestTitle', () => {
  it('usa el nombre del vídeo más grande, sin carpetas y hasta el primer punto', () => {
    const files = [
      file({ path: 'Extra.mkv', sizeBytes: 5 }),
      file({ path: 'Alien v1.0/Alien (1979).1080p.mkv', sizeBytes: 10 }),
      file({ path: 'Subtitulos.zip', kind: 'other', sizeBytes: 99 }),
    ]
    expect(suggestTitle(files)).toBe('Alien (1979)')
    expect(getDefaultValues(files).title).toBe('Alien (1979)')
  })

  it('sin vídeos queda vacío', () => {
    expect(suggestTitle([file({ path: 'a.srt', kind: 'subtitle' })])).toBe('')
  })
})

describe('organizeFormSchema', () => {
  it('una película con título y año es válida', () => {
    expect(errorsOf(values({}))).toEqual([])
  })

  it('pide título y año dentro del rango del backend (1900 al año que viene)', () => {
    const nextYear = new Date().getUTCFullYear() + 1
    expect(errorsOf(values({ title: '  ', year: '1899' }))).toEqual(['title', 'year'])
    expect(errorsOf(values({ year: String(nextYear) }))).toEqual([])
    expect(errorsOf(values({ year: String(nextYear + 1) }))).toEqual(['year'])
    expect(errorsOf(values({ year: '' }))).toEqual(['year'])
  })

  it('el id de TMDb es opcional, pero si va es un número mayor que 0', () => {
    expect(errorsOf(values({ tmdbId: '348' }))).toEqual([])
    expect(errorsOf(values({ tmdbId: '0' }))).toEqual(['tmdbId'])
    expect(errorsOf(values({ tmdbId: 'tt0078748' }))).toEqual(['tmdbId'])
  })

  it('una serie pide temporada (0 vale) y capítulo, y el último mayor que el primero', () => {
    const series = (overrides: Partial<FileDraft>) => errorsOf(values({ type: 'series', files: [draft(overrides)] }))
    expect(series({ season: '0', episode: '1' })).toEqual([])
    expect(series({ season: '', episode: '1' })).toEqual(['files.0.season'])
    expect(series({ season: '1', episode: '0' })).toEqual(['files.0.episode'])
    expect(series({ season: '1', episode: '2', episodeEnd: '2' })).toEqual(['files.0.episodeEnd'])
    expect(series({ season: '1', episode: '2', episodeEnd: '3' })).toEqual([])
  })

  it('un subtítulo pide el idioma', () => {
    const subtitle = (language: FileDraft['language']) => errorsOf(values({ files: [draft({ path: 'a.srt', kind: 'subtitle', language })] }))
    expect(subtitle('')).toEqual(['files.0.language'])
    expect(subtitle('es')).toEqual([])
  })

  it('dos archivos con el mismo nombre final: marca el segundo', () => {
    expect(errorsOf(values({ files: [draft({ path: 'a.mkv' }), draft({ path: 'b.MKV' })] }))).toEqual(['files.1.action'])
    // Distinta extensión, idioma o marca: nombres distintos
    expect(
      errorsOf(
        values({
          files: [
            draft({ path: 'a.mkv' }),
            draft({ path: 'b.mp4' }),
            draft({ path: 'a.srt', kind: 'subtitle', language: 'es' }),
            draft({ path: 'b.srt', kind: 'subtitle', language: 'es', forced: true }),
          ],
        }),
      ),
    ).toEqual([])
  })

  it('en una serie chocan por capítulo, aunque uno se escriba «01»', () => {
    const files = [draft({ path: 'a.mkv', season: '1', episode: '1' }), draft({ path: 'b.mkv', season: '1', episode: '01' })]
    expect(errorsOf(values({ type: 'series', files }))).toEqual(['files.1.action'])
  })

  it('solo borrar no necesita nada más, y lo que se deja no se valida', () => {
    const files = [draft({ action: 'delete' }), draft({ path: 'b.srt', kind: 'subtitle', action: 'keep' })]
    expect(errorsOf(values({ type: 'series', title: '', year: '', files }))).toEqual([])
  })
})

describe('toOrganizeRequest', () => {
  it('serie: números, nulls y las rutas tal cual; lo que se deja no va', () => {
    const request = toOrganizeRequest(
      values({
        type: 'series',
        title: 'Dark',
        year: '2017',
        tmdbId: '70523',
        version: '720p',
        files: [
          draft({ path: 'e01.mkv', season: '1', episode: '01' }),
          draft({ path: 'Subs/e01.srt', kind: 'subtitle', season: '1', episode: '1', language: 'es', sdh: true }),
          draft({ path: 'info.nfo', kind: 'other', action: 'delete' }),
          draft({ path: 'foto.jpg', kind: 'other', action: 'keep' }),
        ],
      }),
    )
    expect(request).toEqual({
      type: 2,
      title: 'Dark',
      year: 2017,
      tmdbId: 70523,
      versionLabel: null,
      files: [
        { path: 'e01.mkv', season: 1, episode: 1, episodeEnd: null, language: null, forced: false, sdh: false },
        { path: 'Subs/e01.srt', season: 1, episode: 1, episodeEnd: null, language: 'es', forced: false, sdh: true },
      ],
      delete: ['info.nfo'],
    })
  })

  it('película: sin temporada ni capítulo aunque estuvieran sugeridos', () => {
    const request = toOrganizeRequest(values({ version: '1080p', files: [draft({ season: '1', episode: '2' })] }))
    expect(request).toMatchObject({ type: 1, tmdbId: null, versionLabel: '1080p' })
    expect(toOrganizeRequest(values({})).versionLabel).toBeNull()
    expect(request.files[0]).toMatchObject({ season: null, episode: null })
  })
})

describe('series que ya existen', () => {
  const SERIES = [{ title: 'Dark', year: 2017, tmdbId: 70523 }]

  it('coincide con título (sin mayúsculas), año e id', () => {
    expect(findSeries(SERIES, { title: ' dark ', year: '2017', tmdbId: '70523' })).toBe(SERIES[0])
    expect(findSeries(SERIES, { title: 'Dark', year: '2018', tmdbId: '70523' })).toBeUndefined()
  })

  it('el mismo título y año sin su id crearía otra carpeta', () => {
    expect(wouldDuplicateSeries(SERIES, { title: 'Dark', year: '2017', tmdbId: '' })).toBe(true)
    expect(wouldDuplicateSeries(SERIES, { title: 'Dark', year: '2017', tmdbId: '70523' })).toBe(false)
    expect(wouldDuplicateSeries(SERIES, { title: 'Otra', year: '2017', tmdbId: '' })).toBe(false)
  })
})

describe('describeOrganized', () => {
  const request = (organized: number, deleted: number) => ({
    ...toOrganizeRequest(values({ files: Array.from({ length: organized }, () => draft({})) })),
    delete: Array.from({ length: deleted }, () => 'x'),
  })

  it.each([
    [1, 0, '1 archivo organizado'],
    [3, 1, '3 archivos organizados y 1 borrado'],
    [0, 1, '1 archivo borrado'],
    [0, 2, '2 archivos borrados'],
  ])('%i organizados y %i borrados', (organized, deleted, expected) => {
    expect(describeOrganized(request(organized, deleted))).toBe(expected)
  })
})
