import { useUrlFilters, type UrlFiltersState } from '@/shared/hooks/useUrlFilters'

import type { UsersFilters } from './api'
import { USERS_FILTERS_CONFIG } from './filters'

/** Estado de la tabla de Usuarios en la URL (CLAUDE.md §7.10); la mecánica es la de `useUrlFilters`. */
export function useUsersFilters() {
  return useUrlFilters(USERS_FILTERS_CONFIG)
}

/** Lo que devuelve `useUsersFilters`: se pasa a los componentes que pintan la tabla y sus filtros. */
export type UsersFiltersState = UrlFiltersState<UsersFilters>
