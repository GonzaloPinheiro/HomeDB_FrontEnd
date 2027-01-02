/**
 * Minúsculas y sin tildes, para que un buscador en cliente encuentre "Móvil" al escribir "movil".
 * Lo comparten la VPN (§6.22) y Torrents (§6.19).
 */
export function normalizeSearch(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
}
