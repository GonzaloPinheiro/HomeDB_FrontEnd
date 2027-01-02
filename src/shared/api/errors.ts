// CLAUDE.md §5.1: mapa completo de ApiErrorCodes -> mensaje. Único punto de
// verdad de toda la app — no reimplementar por feature. Verificado contra el
// enum real del backend (HomeDB.Domain/Common/ApiErrorCodes.cs, octubre 2026):
// coincide 1:1 con la tabla de §5.1 (más 1028/1029, noviembre 2026).
export const ApiErrorCodes = {
  FileNotFound: 1001,
  FolderNotFound: 1002,
  Unauthorized: 1003,
  FileTooLarge: 1004,
  FolderNotEmpty: 1005,
  InvalidCredentials: 1006,
  UserAlreadyExists: 1007,
  UserNotFound: 1008,
  RateLimitExceeded: 1009,
  MetricNotFound: 1010,
  EmailAlreadyExists: 1011,
  RoleNotFound: 1012,
  FolderCyclicReference: 1013,
  PermissionsNotFound: 1014,
  UserSettingsNotFound: 1015,
  StorageLimitExceeded: 1016,
  UserHasAssociatedData: 1017,
  // CLAUDE.md §5.4: subida por chunks (UploadController) — verificados contra
  // HomeDB.Domain/Common/ApiErrorCodes.cs.
  UploadSessionNotFound: 1018,
  UploadIncomplete: 1019,
  UploadSessionNotActive: 1020,
  InvalidChunkSize: 1021,
  InvalidChunkNumber: 1022,
  AssembledFileSizeMismatch: 1023,
  InvalidUploadRequest: 1024,
  // Extensión fuera de la lista blanca o contenido que no coincide con ella;
  // llega por GET /status (`errorCode` de una sesión cancelada) o como error HTTP.
  InvalidFileExtension: 1027,
  // CLAUDE.md §5.4: subsistema de backups (BackupController) — verificados
  // contra HomeDB.Domain/Common/ApiErrorCodes.cs y ExceptionHandlerMiddleware.
  BackupAlreadyRunning: 1025,
  BackupLevelNotSupported: 1026,
  // CLAUDE.md §5.1/§5.4: almacenamiento multi-ubicación (StorageController,
  // ExceptionHandlerMiddleware) — verificados contra HomeDB.Domain/Common/ApiErrorCodes.cs
  // en la rama development del backend (noviembre 2026). NO son la cuota del
  // usuario (StorageLimitExceeded, 1016, HTTP 413): estos hablan del DISCO.
  /** HTTP 503: disco caído, no montado o sin escritura. No es una caída del servidor. */
  StorageLocationUnavailable: 1028,
  /** HTTP 507: no cabe por el espacio libre mínimo del disco o por el tope de la ubicación. */
  StorageLocationFull: 1029,
  // CLAUDE.md §5.4: torrents (TorrentsController, ExceptionHandlerMiddleware) —
  // verificados contra la rama development del backend (diciembre 2026).
  /** HTTP 400: el enlace magnet no es válido. El `errorMessage` del back llega en inglés. */
  InvalidMagnetLink: 1030,
  /** HTTP 409: el infohash ya está registrado y en curso o terminado. */
  TorrentAlreadyExists: 1031,
  /** HTTP 404. */
  TorrentNotFound: 1032,
  /** HTTP 409: cancelar algo que no está en cola ni descargando, o borrar algo que aún está en curso (también moviéndose). */
  TorrentInvalidPhase: 1033,
  /** HTTP 400: los datos para organizar no sirven (título, año, capítulo, idioma o dos archivos con el mismo destino). */
  InvalidOrganizeRequest: 1034,
  /** HTTP 404: los archivos del torrent ya no están, o alguno de los pedidos no es suyo. */
  MediaItemNotFound: 1035,
  /** HTTP 409: el destino está ocupado; no se ha movido ni borrado nada. */
  MediaDestinationExists: 1036,
  InternalError: 9999,
} as const

const ERROR_MESSAGES: Record<number, string> = {
  [ApiErrorCodes.FileNotFound]: 'El archivo no existe o no tienes acceso a él',
  [ApiErrorCodes.FolderNotFound]: 'La carpeta no existe o no tienes acceso a ella',
  [ApiErrorCodes.Unauthorized]: 'No tienes acceso a este recurso',
  [ApiErrorCodes.FileTooLarge]: 'El archivo supera el tamaño máximo permitido',
  [ApiErrorCodes.FolderNotEmpty]: 'La carpeta tiene contenido y no se puede eliminar',
  [ApiErrorCodes.InvalidCredentials]: 'Usuario o contraseña incorrectos',
  [ApiErrorCodes.UserAlreadyExists]: 'Ese nombre de usuario ya está en uso',
  [ApiErrorCodes.UserNotFound]: 'El usuario no existe',
  [ApiErrorCodes.RateLimitExceeded]: 'Demasiadas peticiones — espera un momento y vuelve a intentarlo',
  [ApiErrorCodes.MetricNotFound]: 'No se encontró la métrica solicitada',
  [ApiErrorCodes.EmailAlreadyExists]: 'Ese email ya está en uso',
  [ApiErrorCodes.RoleNotFound]: 'El rol no existe',
  [ApiErrorCodes.FolderCyclicReference]: 'No se puede mover una carpeta dentro de sí misma',
  [ApiErrorCodes.PermissionsNotFound]: 'No se encontraron los permisos del usuario',
  [ApiErrorCodes.UserSettingsNotFound]: 'No se encontraron los ajustes del usuario',
  [ApiErrorCodes.StorageLimitExceeded]: 'Has superado tu límite de almacenamiento',
  [ApiErrorCodes.UserHasAssociatedData]: 'El usuario tiene archivos o carpetas y no se puede eliminar',
  [ApiErrorCodes.UploadSessionNotFound]: 'La sesión de subida no existe o ha caducado',
  [ApiErrorCodes.UploadIncomplete]: 'Faltan fragmentos por recibir antes de poder completar la subida',
  [ApiErrorCodes.UploadSessionNotActive]: 'Esta subida ya no está activa',
  [ApiErrorCodes.InvalidChunkSize]: 'Un fragmento del archivo llegó incompleto — reintenta la subida',
  [ApiErrorCodes.InvalidChunkNumber]: 'Fragmento fuera de rango para esta subida',
  [ApiErrorCodes.AssembledFileSizeMismatch]: 'El archivo ensamblado no coincide con el tamaño esperado — reintenta la subida',
  [ApiErrorCodes.InvalidUploadRequest]: 'Los datos para iniciar la subida no son válidos',
  [ApiErrorCodes.InvalidFileExtension]:
    'El tipo de archivo no está permitido o su contenido no coincide con su extensión',
  [ApiErrorCodes.BackupAlreadyRunning]: 'Ya hay un backup en curso — espera a que termine',
  [ApiErrorCodes.BackupLevelNotSupported]: 'Este tipo de backup todavía no está disponible',
  [ApiErrorCodes.StorageLocationUnavailable]:
    'Un disco de almacenamiento no está disponible — inténtalo de nuevo cuando vuelva a estar conectado',
  [ApiErrorCodes.StorageLocationFull]: 'No hay espacio suficiente en el almacenamiento del servidor',
  [ApiErrorCodes.InvalidMagnetLink]: 'El enlace magnet no es válido',
  [ApiErrorCodes.TorrentAlreadyExists]: 'Ese torrent ya está añadido',
  [ApiErrorCodes.TorrentNotFound]: 'El torrent no existe o ya se eliminó',
  [ApiErrorCodes.TorrentInvalidPhase]: 'Esta acción no se puede hacer con el torrent en su estado actual',
  [ApiErrorCodes.InvalidOrganizeRequest]: 'Los datos para organizar no son válidos — revisa el título, el año y los capítulos',
  [ApiErrorCodes.MediaItemNotFound]: 'Los archivos del torrent ya no están donde se descargaron',
  [ApiErrorCodes.MediaDestinationExists]: 'Ya existe un archivo con ese nombre en el destino — no se ha movido ni borrado nada',
  [ApiErrorCodes.InternalError]: 'Error inesperado del servidor',
}

const GENERIC_MESSAGE = 'Algo ha ido mal — vuelve a intentarlo'

/**
 * Devuelve el mensaje en español para un código de error de la API.
 * CLAUDE.md §5.1: si el código es conocido se usa siempre su mensaje específico,
 * nunca un genérico; `fallback` (el errorMessage crudo del backend, en inglés)
 * solo se usa para códigos desconocidos, y en su defecto el genérico.
 */
export function getErrorMessage(errorCode: number | null, fallback?: string | null): string {
  if (errorCode !== null && errorCode in ERROR_MESSAGES) {
    return ERROR_MESSAGES[errorCode]
  }
  return fallback ?? GENERIC_MESSAGE
}
