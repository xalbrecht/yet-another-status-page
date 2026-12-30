import { cacheMinutesSetting } from '@/lib/auto-refresh'
import { resolveDateTimeConfig } from '@/lib/datetime'
import { translatorsFor } from '@/lib/i18n/translators'
import { loadLagebildCached } from '@/lib/lagebild-cache'
import { parseBarHours } from '@/lib/lagebild'
import { getSettings } from '@/lib/payload'
import { findServicesAndGroups } from '@/delivery/api/v1/queries'
import { availabilityQuerySchema } from '@/delivery/api/v1/schemas'
import { serializeAvailability } from '@/delivery/api/v1/serializers'
import { handle, json, parseQuery, ProblemError } from '@/delivery/api/v1/respond'

export const dynamic = 'force-dynamic'
export { OPTIONS } from '@/delivery/api/v1/respond'

/**
 * Verfügbarkeit je Gruppe und Dienst. Gerechnet und zwischengespeichert wird sie vom Lagebild der Startseite:
 * Der Abruf nutzt dieselbe Rechnung, denselben Zwischenspeicher (Schlüssel mit Balken-Vorgabe der Einstellungen,
 * damit ein Eintrag der Startseite getroffen wird) und dieselben Einstellungen für Zeitzone und Gültigkeit.
 */
export const GET = handle(async (request) => {
  const { period } = parseQuery(request, availabilityQuerySchema)
  const settings = await getSettings()
  // Ohne Lagebild zeigt die Seite keine Prozentwerte, die Schnittstelle nennt dann auch keine
  if ((settings.lagebildVariant ?? 'off') === 'off') {
    throw new ProblemError(404, 'Not Found', 'The status page shows no availability: the situation overview is switched off')
  }
  const { lang } = translatorsFor()
  const loaded = await loadLagebildCached(
    lang,
    resolveDateTimeConfig(settings),
    period,
    parseBarHours(settings.lagebildBarHours),
    cacheMinutesSetting(settings),
    // Gehören zum Schlüssel des Zwischenspeichers, die Antwort enthält keine Statusnamen
    settings.statusLabels,
  )
  const { groups, services } = await findServicesAndGroups()
  return json(request, { data: serializeAvailability(loaded.data, loaded.computedAt, groups, services) })
})
