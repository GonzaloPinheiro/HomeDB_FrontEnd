// CLAUDE.md §6.19: modelo de PANTALLA de Torrents — lo que pintan los componentes. NO es el
// contrato del backend (ese es `schemas.ts`, §5.4): mezcla lo que el backend ya da (nombre,
// fase, fecha, motivo del fallo y, mientras descarga, progreso, tamaño y velocidad) con lo que
// aún es maqueta (ficheros, ratio, cola, pausa, importación…). `mapping.ts` convierte uno en otro y deja a `null` todo lo que
// el backend todavía no expone, para no inventar datos.
// PENDIENTE (CLAUDE.md §6.19): a medida que el backend exponga cada dato, rellenarlo en
// `mapping.ts` desde `schemas.ts` (que gana los campos nuevos) y quitar el `null`.

// `media` es la ÚNICA categoría real hoy: el backend solo tiene `TorrentType.Media` (§5.4). Las
// demás son maqueta (nada las produce todavía) y se conservan para cuando el backend las distinga.
export const TORRENT_CATEGORIES = ['media', 'movies', 'series', 'music', 'books', 'software'] as const
export type TorrentCategory = (typeof TORRENT_CATEGORIES)[number]

// Estados con origen real (`TorrentPhase` del backend, §5.4): `queued`, `downloading`, `moving`,
// `downloaded`, `organized`, `error` (fase Failed) y `cancelled`. El resto (`paused`, `seeding`, `completed`, `contentDeleted`)
// son maqueta: el backend no tiene pausa, siembra ni borrado de contenido, y nada los produce.
export const TORRENT_STATUSES = [
  'downloading',
  'moving',
  'queued',
  'downloaded',
  'organized',
  'cancelled',
  'paused',
  'seeding',
  'completed',
  'error',
  'contentDeleted',
] as const
export type TorrentStatus = (typeof TORRENT_STATUSES)[number]

/** Para qué sirve cada fichero del torrent al importarlo a la biblioteca. */
export const FILE_ROLES = ['mainVideo', 'subtitle', 'alternateAudio', 'extra', 'skip'] as const
export type FileRole = (typeof FILE_ROLES)[number]

/** Destino de la importación automática a la biblioteca de medios, si está pendiente. */
export type TorrentImportPlan = {
  /** Nombre con el que se guardará (p. ej. "Documental naturaleza (2024)"). */
  name: string
  /** Carpeta de destino en el servidor. */
  path: string
}

export type Torrent = {
  id: number
  name: string
  category: TorrentCategory
  status: TorrentStatus
  /** `null` = sin lectura del motor o metadatos aún sin obtener (§5.4); solo llega mientras descarga. */
  sizeBytes: number | null
  /** `null` = el backend aún no lo expone (§5.4). */
  fileCount: number | null
  /** 0-100. `null` = sin dato (en cola, sin lectura del motor o contenido borrado, §5.4). */
  progressPercent: number | null
  downloadBytesPerSec: number | null
  /** Estimación del front con la velocidad instantánea (`estimateEtaSeconds`), no un dato del backend. */
  etaSeconds: number | null
  /** Solo en cola: 1 = el siguiente en empezar. */
  queuePosition: number | null
  /** ISO — solo si el usuario lo ha pausado. */
  pausedAt: string | null
  /** Solo al sembrar / tras sembrar. */
  ratio: number | null
  ratioTarget: number | null
  /** Solo en error: la causa, tal cual para mostrarla. */
  errorMessage: string | null
  /** Carpeta donde se organizó, relativa a la ubicación de medios; `null` si aún no se ha organizado nada. */
  organizedPath: string | null
  /** `null` = no se importa a la biblioteca (p. ej. Software, o ya importado). */
  pendingImport: TorrentImportPlan | null
  /** ISO. */
  addedAt: string
}

export type TorrentFile = {
  id: number
  /** Ruta relativa dentro del torrent. */
  name: string
  sizeBytes: number
  /**
   * Los roles solo aplican a vídeo (películas y series, §6.19). `null` = el torrent
   * no es de vídeo (música, libros, software): el fichero no tiene rol que elegir.
   */
  role: FileRole | null
  /** Código de idioma ("es", "en"…). Solo tiene sentido con el rol `subtitle`. */
  language: string | null
}
