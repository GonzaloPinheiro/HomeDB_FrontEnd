import { Badge } from '@/shared/components/ui/badge'

// CLAUDE.md §6.19: marca visible de que la pantalla es PARCIAL: la lista, añadir un magnet,
// cancelar y eliminar son reales (§5.4); el resto (progreso, tamaño, ficheros, pausa, búsqueda,
// filtros…) aún no existe en el backend y no funciona o es de ejemplo. Se retira, junto con el
// resto de `mock/`, cuando el backend cubra todo.
export function MockBadge() {
  return (
    <Badge
      variant="secondary"
      className="border-border font-medium"
      title="Parcial: la lista, añadir, cancelar y eliminar son reales. El resto todavía no existe en el servidor"
    >
      Parcial
    </Badge>
  )
}
