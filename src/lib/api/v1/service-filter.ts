import type { Service } from '@/payload-types'

/** Suche nach Diensten in `/services` und `/status` (Issue #421). Alle Angaben müssen passen. */
export type ServiceFilter = { shortCode?: string; service?: string; name?: string; group?: string }

/** Auch ein leerer Wert ist eine Suche: Ein Tippfehler liefert nie die ganze Seite. */
export const hasServiceFilter = (filter: ServiceFilter): boolean =>
  [filter.shortCode, filter.service, filter.name, filter.group].some((value) => value !== undefined)

/** `service` ist wie bei Vorfällen und Wartungen die Kennung, `group` trifft Name oder Kennung der Dienstgruppe. */
export function filterServices(services: Service[], filter: ServiceFilter): Service[] {
  return services.filter((service) => {
    const group = typeof service.group === 'object' && service.group !== null ? service.group : null
    return (
      (filter.shortCode === undefined || service.shortCode === filter.shortCode) &&
      (filter.service === undefined || service.slug === filter.service) &&
      (filter.name === undefined || service.name === filter.name) &&
      (filter.group === undefined || group?.slug === filter.group || group?.name === filter.group)
    )
  })
}
