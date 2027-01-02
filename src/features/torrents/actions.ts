import type { TorrentStatus } from './types'

// CLAUDE.md §6.19: qué acciones ofrece un torrent según su estado — el reparto
// del diseño aprobado ("acciones por estado"). Es lógica de presentación sin
// React: los iconos viven en `components/actionIcons.ts`.
// Solo `cancel` y `remove` están conectadas al backend (`IMPLEMENTED_ACTIONS`, §5.4): el
// resto sigue siendo maqueta y muestra «Todavía no disponible».
// PENDIENTE (CLAUDE.md §6.19): a medida que el backend ofrezca más acciones (pausar, reanudar,
// prioridad…), añadirlas a `IMPLEMENTED_ACTIONS`. Esta matriz seguirá siendo la fuente de qué
// botones se pintan (o se sustituirá por las acciones permitidas que devuelva la API, si las expone).

export type TorrentActionId =
  | 'cancel'
  | 'pause'
  | 'resume'
  | 'startNow'
  | 'forceStart'
  | 'moveUp'
  | 'moveDown'
  | 'stopSeeding'
  | 'resumeSeeding'
  | 'openFolder'
  | 'retry'
  | 'redownload'
  | 'selectFiles'
  | 'priority'
  | 'limit'
  | 'uploadLimit'
  | 'verify'
  | 'changeDestination'
  | 'viewLog'
  | 'changeCategory'
  | 'copyMagnet'
  | 'viewSheet'
  | 'deleteContent'
  | 'remove'
  | 'removeFromLibrary'

export type TorrentAction = {
  id: TorrentActionId
  label: string
  /** Aclaración de las acciones destructivas, bajo la etiqueta en el menú. */
  description?: string
}

const ACTIONS: Record<TorrentActionId, TorrentAction> = {
  cancel: {
    id: 'cancel',
    label: 'Cancelar descarga',
    description: 'Detiene la descarga; el torrent queda cancelado',
  },
  pause: { id: 'pause', label: 'Pausar' },
  resume: { id: 'resume', label: 'Reanudar' },
  startNow: { id: 'startNow', label: 'Iniciar ya' },
  forceStart: { id: 'forceStart', label: 'Forzar inicio' },
  moveUp: { id: 'moveUp', label: 'Subir en cola' },
  moveDown: { id: 'moveDown', label: 'Bajar en cola' },
  stopSeeding: { id: 'stopSeeding', label: 'Dejar de sembrar' },
  resumeSeeding: { id: 'resumeSeeding', label: 'Volver a sembrar' },
  openFolder: { id: 'openFolder', label: 'Abrir carpeta' },
  retry: { id: 'retry', label: 'Reintentar' },
  redownload: { id: 'redownload', label: 'Volver a bajar' },
  selectFiles: { id: 'selectFiles', label: 'Elegir ficheros' },
  priority: { id: 'priority', label: 'Prioridad' },
  limit: { id: 'limit', label: 'Límite de velocidad' },
  uploadLimit: { id: 'uploadLimit', label: 'Límite de subida' },
  verify: { id: 'verify', label: 'Verificar' },
  changeDestination: { id: 'changeDestination', label: 'Cambiar destino' },
  viewLog: { id: 'viewLog', label: 'Ver registro' },
  changeCategory: { id: 'changeCategory', label: 'Cambiar categoría' },
  copyMagnet: { id: 'copyMagnet', label: 'Copiar magnet' },
  viewSheet: { id: 'viewSheet', label: 'Ver ficha en medios' },
  deleteContent: {
    id: 'deleteContent',
    label: 'Borrar contenido',
    description: 'Conserva el torrent para volver a bajarlo',
  },
  // POST/DELETE reales (§5.4): borra solo el REGISTRO, nunca los ficheros descargados
  remove: {
    id: 'remove',
    label: 'Eliminar',
    description: 'Quita el torrent; no borra los ficheros descargados',
  },
  removeFromLibrary: { id: 'removeFromLibrary', label: 'Eliminar de la biblioteca' },
}

type StatusActionIds = {
  /** La acción visible en la propia fila; `null` si en ese estado no hay ninguna que ofrecer. */
  primary: TorrentActionId | null
  /** Van en el menú «⋯», antes de las acciones comunes. */
  secondary: TorrentActionId[]
  /** Van al final del menú, tras un separador y en tono de aviso. */
  destructive: TorrentActionId[]
}

// CLAUDE.md §5.4: el backend solo deja CANCELAR lo que está en cola o descargando y solo BORRAR
// lo que ya no está en curso (ni en cola, ni descargando, ni moviendo); si no, 409
// `TorrentInvalidPhase`. `actions.test.ts` lo fija para los estados reales.
const BY_STATUS: Record<TorrentStatus, StatusActionIds> = {
  downloading: {
    primary: 'cancel',
    secondary: ['pause', 'forceStart', 'priority', 'selectFiles', 'limit'],
    destructive: ['deleteContent'],
  },
  // Moviendo no admite cancelar ni eliminar (409, §5.4): solo quedan las acciones comunes
  moving: {
    primary: null,
    secondary: [],
    destructive: [],
  },
  queued: {
    primary: 'cancel',
    secondary: ['startNow', 'moveUp', 'moveDown', 'pause'],
    destructive: [],
  },
  downloaded: {
    primary: 'openFolder',
    secondary: ['verify'],
    destructive: ['deleteContent', 'remove'],
  },
  organized: {
    primary: null,
    secondary: [],
    destructive: ['remove'],
  },
  cancelled: {
    primary: 'retry',
    secondary: [],
    destructive: ['remove'],
  },
  paused: {
    primary: 'resume',
    secondary: ['selectFiles', 'priority'],
    destructive: ['deleteContent', 'remove'],
  },
  seeding: {
    primary: 'stopSeeding',
    secondary: ['openFolder', 'uploadLimit'],
    destructive: ['deleteContent', 'remove'],
  },
  completed: {
    primary: 'openFolder',
    secondary: ['resumeSeeding', 'verify'],
    destructive: ['deleteContent', 'remove'],
  },
  error: {
    primary: 'retry',
    secondary: ['changeDestination', 'viewLog', 'verify'],
    destructive: ['deleteContent', 'remove'],
  },
  contentDeleted: {
    primary: 'redownload',
    secondary: [],
    destructive: ['removeFromLibrary'],
  },
}

// Disponibles en cualquier estado, tras las secundarias propias del estado.
const ALWAYS: TorrentActionId[] = ['changeCategory', 'copyMagnet', 'viewSheet']

/** Acciones conectadas al backend. Las demás de la matriz son maqueta (§6.19). */
export const IMPLEMENTED_ACTIONS: ReadonlySet<TorrentActionId> = new Set<TorrentActionId>(['cancel', 'remove'])

export type TorrentActionSet = {
  primary: TorrentAction | null
  /** Secundarias del estado + las comunes, en el orden del menú. */
  menu: TorrentAction[]
  destructive: TorrentAction[]
}

/** Si la matriz ofrece esa acción en ese estado, esté en la fila o en el menú (selección múltiple). */
export function canPerform(status: TorrentStatus, action: TorrentActionId): boolean {
  const { primary, secondary, destructive } = BY_STATUS[status]
  return primary === action || secondary.includes(action) || destructive.includes(action) || ALWAYS.includes(action)
}

export function getTorrentActions(status: TorrentStatus): TorrentActionSet {
  const entry = BY_STATUS[status]
  return {
    primary: entry.primary === null ? null : ACTIONS[entry.primary],
    menu: [...entry.secondary, ...ALWAYS].map((id) => ACTIONS[id]),
    destructive: entry.destructive.map((id) => ACTIONS[id]),
  }
}
