# HomeDB Web

Frontend de HomeDB (gestor de archivos/carpetas, usuarios, permisos y métricas de un servidor casero). Contexto único: todo el glosario vive en este archivo — ver `CLAUDE.md` para convenciones de código y el contrato real del backend.

## Lenguaje

### Subida de archivos

**Cola de subida**:
El conjunto de archivos que el usuario ha pedido subir en algún momento de la sesión, cada uno en su propio estado (en cola, subiendo, procesándose en el servidor, hecho, en error, cancelado). Sobrevive a cerrar el panel de detalle o cambiar de pantalla.
_Avoid_: upload queue (en código), cola de archivos.

**Ejecución de subida**:
Lo que le pasa a UN archivo de la cola, de principio a fin: decidir si va directo o por partes, resolver su carpeta de destino, reanudar una sesión a medio terminar, clasificar el error si falla. Es la unidad de trabajo que la cola de subida coordina muchas veces en paralelo; no conoce la cola ni el resto de archivos.
_Avoid_: pipeline, runPipeline, motor de subida.

**Subida directa**:
Ejecución de subida que manda el archivo entero en una sola petición, para archivos pequeños. No tiene sesión ni fragmentos.
_Avoid_: subida simple, subida de un solo paso.

**Subida por partes**:
Ejecución de subida que divide el archivo en fragmentos de tamaño fijo y los envía por separado, con una sesión en el servidor que los va recibiendo. Es la vía para cualquier archivo que no cabe en una subida directa.
_Avoid_: subida por chunks (en código), subida fragmentada.

**Techo aprendido**:
El tamaño máximo que la cola de subida ha confirmado que el servidor acepta para una subida directa en esta sesión del navegador. Empieza en un valor del front y baja si el servidor rechaza un archivo por ser demasiado grande para esa vía.
_Avoid_: límite del servidor, directCeiling.

### Torrents

**Organizar**:
Mover los archivos de una descarga terminada a la biblioteca de medios, con el nombre y la carpeta que les tocan como película o serie. Se hace por pasadas: lo que no se organiza ni se borra se deja para otra.
_Avoid_: importar, clasificar, asignar roles.

**Por organizar**:
Estado de un torrent ya descargado al que le queda algún vídeo sin decidir.
_Avoid_: completado, descargado.

**Eliminar de la lista**:
Quitar el torrent de HomeDB sin tocar sus archivos del disco. Distinto de **borrar archivos**, que los quita del disco y deja el torrent en la lista.
_Avoid_: borrar torrent.
