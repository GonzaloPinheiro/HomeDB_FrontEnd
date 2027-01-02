import { useSelection } from '@/shared/hooks/useSelection'

import { itemKey } from './selection'
import type { ExplorerItem } from './types'

// CLAUDE.md §6.3: la selección del explorador se acota a la carpeta abierta (`useSelection`).
export function useFileSelection(folderId: number | null, visibleItems: readonly ExplorerItem[]) {
  return useSelection(visibleItems, itemKey, folderId)
}
