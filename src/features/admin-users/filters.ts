import type { UrlFiltersConfig } from '@/shared/hooks/useUrlFilters'
import { readParam } from '@/shared/lib/searchParams'

import type { UsersFilters } from './api'

// Filtros de la tabla de Usuarios <-> query params de la URL (CLAUDE.md §7.10). La mecánica común
// (página, `replace`, drill-down, campo con retardo) está en `useUrlFilters`; aquí solo lo propio de
// esta tabla. Puro, para poder testearlo (§9).

export function parseUsersFilters(params: URLSearchParams): UsersFilters {
  return {
    q: readParam(params, 'q') ?? '',
    role: readParam(params, 'role'),
    from: readParam(params, 'from'),
    to: readParam(params, 'to'),
  }
}

export const USERS_FILTERS_CONFIG: UrlFiltersConfig<UsersFilters> = {
  parse: parseUsersFilters,
  keys: ['q', 'role', 'from', 'to'],
  textKey: 'q',
}
