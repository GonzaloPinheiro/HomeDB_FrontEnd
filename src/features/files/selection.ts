import type { SelectionKey } from '@/shared/lib/selection'

import type { ExplorerItem } from './types'

// CLAUDE.md §6.3: un archivo y una carpeta pueden compartir id numérico, así que la
// clave de selección es `tipo-id` y no el id solo. La lógica de la selección es común
// (`shared/lib/selection.ts`, `shared/hooks/useSelection.ts`).
export function itemKey(item: Pick<ExplorerItem, 'kind' | 'id'>): SelectionKey {
  return `${item.kind}-${item.id}`
}
