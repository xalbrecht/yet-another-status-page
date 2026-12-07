import type { Payload } from 'payload'
import { AREA_ALL, type AreaMap } from '@/lib/roles'
import { createTimedCache, type TimedCache } from '@/lib/timed-cache'

/**
 * Die Bereiche aus der Datenbank (Sammlung `areas`, Issue #328): Kennung des Bereichs und Kennungen seiner Dienstgruppen.
 * Der feste Bereich „Gesamt“ (`all`) steht nicht in der Karte, er ergibt immer „alle Gruppen“ (siehe `roles.ts`).
 *
 * Der Speicher hängt wie bei der Rechtematrix an `globalThis` (`rights-store.ts`): Seiten, Schnittstellen und die Hooks der
 * Sammlung sind getrennte Pakete mit je eigener Modulinstanz, sie müssen aber denselben Speicher sehen. Eine Änderung leert den
 * Speicher der eigenen Instanz (`clearAreaCache`), und zwar im Hook vor dem Ende der Transaktion: Liest eine Anfrage in diesem kurzen
 * Fenster, hält sie den alten Stand höchstens bis zum Ablauf von `AREAS_TTL_MS`. Andere Instanzen holen die neue Karte ebenfalls
 * erst nach `AREAS_TTL_MS`.
 */
export const AREAS_TTL_MS = 10_000

const globalKey = '__yaspAreasCache'
type WithCache = typeof globalThis & { [globalKey]?: TimedCache }

const areaCache = (): TimedCache => ((globalThis as WithCache)[globalKey] ??= createTimedCache())

export const clearAreaCache = (): void => areaCache().clear()

type AreaDoc = { id: string; groups?: readonly (number | { id: number })[] | null }

/** Baut die Karte aus den Zeilen der Sammlung. „all“ fehlt in der Karte. */
export function areaMapFrom(areas: readonly AreaDoc[]): AreaMap {
  const entries = areas
    .filter((area) => area.id !== AREA_ALL)
    .map((area): [string, number[]] => [area.id, (Array.isArray(area.groups) ? area.groups : []).map((group) => Number(typeof group === 'object' ? group.id : group))])
  // `fromEntries` legt auch einen Bereich namens `__proto__` als gewöhnlichen Eintrag an
  return Object.fromEntries(entries)
}

/** Die Karte der Datenbank, kurz zwischengespeichert. Ein Datenbankfehler wird nicht verschluckt (kein Zugriff statt falscher Gruppen). */
export function getAreaMap(payload: Payload): Promise<AreaMap> {
  return areaCache().get('areas', AREAS_TTL_MS, async () => {
    const { docs } = await payload.find({ collection: 'areas', pagination: false, depth: 0, overrideAccess: true })
    return areaMapFrom(docs as unknown as AreaDoc[])
  })
}

/** Die Karte für eine Anfrage: eine übergebene Karte hat Vorrang (Tests), ohne Payload ist sie leer. */
export async function areasFor(req: { payload?: Payload } | undefined, override?: AreaMap): Promise<AreaMap> {
  if (override) return override
  return req?.payload ? getAreaMap(req.payload) : {}
}

/**
 * Legt den festen Bereich „Gesamt“ an, falls er fehlt. Nötig im Entwicklungsmodus ohne Migrationen und in leeren Installationen:
 * Die Zuweisung am Benutzer verweist auf die Zeile.
 */
export async function ensureBuiltInAreas(payload: Payload): Promise<void> {
  const { docs } = await payload.find({ collection: 'areas', pagination: false, depth: 0, overrideAccess: true })
  if (!docs.some((doc) => String(doc.id) === AREA_ALL)) {
    try {
      await payload.create({ collection: 'areas', data: { id: AREA_ALL, name: 'Gesamt', groups: [] }, overrideAccess: true })
    } catch (error) {
      // Eine zweite Instanz war schneller
      if (!(await payload.findByID({ collection: 'areas', id: AREA_ALL, depth: 0, overrideAccess: true, disableErrors: true }))) throw error
    }
  }
  clearAreaCache()
}
