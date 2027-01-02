import { Captions, Clapperboard, File as FileIcon, Film, type LucideIcon } from 'lucide-react'

import { formatBytes } from '@/shared/lib/formatBytes'

import type { MediaFileKind, TorrentFile } from '../schemas'

const KIND_ICONS: Record<MediaFileKind, LucideIcon> = {
  video: Film,
  subtitle: Captions,
  extra: Clapperboard,
  other: FileIcon,
}

// CLAUDE.md §6.19: un archivo de la descarga — icono por tipo, ruta y tamaño.
export function TorrentFileRow({ file }: { file: TorrentFile }) {
  const Icon = KIND_ICONS[file.kind]

  return (
    <li className="flex items-start gap-3 py-2.5">
      <Icon className="mt-0.5 h-4 w-4 shrink-0 text-text-muted" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="line-clamp-2 text-sm font-medium text-text-primary [overflow-wrap:anywhere]" title={file.path}>
          {file.path}
        </p>
        <p className="font-mono text-[11px] text-text-muted">{formatBytes(file.sizeBytes)}</p>
      </div>
    </li>
  )
}
