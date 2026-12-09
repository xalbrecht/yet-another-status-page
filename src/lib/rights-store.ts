import type { Payload } from 'payload'
import { DEFAULT_MATRIX, RIGHTS, type RightMatrix } from '@/lib/rights'
import { ta } from '@/lib/i18n/admin'
import { BUILT_IN_ROLES, ROLE_ADMIN } from '@/lib/roles'
import { createTimedCache, type TimedCache } from '@/lib/timed-cache'

/**
 * Die Rechtematrix aus der Datenbank (Sammlung `roles`, Issue #323).
 *
 * Der Speicher hängt an `globalThis`: Seiten, Schnittstellen und die Hooks der Sammlung sind getrennte Pakete mit je eigener
 * Modulinstanz, sie müssen aber denselben Speicher sehen (wie beim Lagebild). Eine Änderung leert den Speicher der eigenen
 * Instanz (`clearMatrixCache`), und zwar im Hook vor dem Ende der Transaktion: Liest eine Anfrage in diesem kurzen Fenster, hält
 * sie den alten Stand höchstens bis zum Ablauf von `MATRIX_TTL_MS`. Andere Instanzen holen die neue Matrix ebenfalls erst nach
 * Ablauf von `MATRIX_TTL_MS`.
 */
export const MATRIX_TTL_MS = 10_000

const globalKey = '__yaspRightsCache'
type WithCache = typeof globalThis & { [globalKey]?: TimedCache }

const matrixCache = (): TimedCache => ((globalThis as WithCache)[globalKey] ??= createTimedCache())

export const clearMatrixCache = (): void => matrixCache().clear()

/** Baut die Matrix aus den Rollen. Admin hat immer alle Rechte, eine leere Sammlung ergibt die Vorgabe. */
export function matrixFromRoles(roles: readonly { id: string; rights?: readonly string[] | null }[]): RightMatrix {
  if (roles.length === 0) return DEFAULT_MATRIX
  const entries = roles.map((role): [string, readonly string[]] => [role.id, Array.isArray(role.rights) ? role.rights : []])
  // `fromEntries` legt auch eine Rolle namens `__proto__` als gewöhnlichen Eintrag an
  return { ...Object.fromEntries(entries), [ROLE_ADMIN]: RIGHTS }
}

/** Die Matrix der Datenbank, kurz zwischengespeichert. Ein Datenbankfehler wird nicht verschluckt (kein Zugriff statt falscher Rechte). */
export function getMatrix(payload: Payload): Promise<RightMatrix> {
  return matrixCache().get('matrix', MATRIX_TTL_MS, async () => {
    const { docs } = await payload.find({ collection: 'roles', pagination: false, depth: 0, overrideAccess: true })
    return matrixFromRoles(docs as { id: string; rights?: string[] | null }[])
  })
}

/** Die Matrix für eine Anfrage: eine übergebene Matrix hat Vorrang (Tests), ohne Payload gilt die Vorgabe. */
export async function matrixFor(req: { payload?: Payload } | undefined, override?: RightMatrix): Promise<RightMatrix> {
  if (override) return override
  return req?.payload ? getMatrix(req.payload) : DEFAULT_MATRIX
}

/** Anzeigename einer Grundrolle in der Sprache des Servers (DEFAULT_LANGUAGE, Issue #337). Die Kennungen bleiben gleich. */
export function builtInName(id: (typeof BUILT_IN_ROLES)[number]): string {
  return { admin: 'Admin', servicedesk: ta('Service desk'), produktmanager: ta('Product manager') }[id]
}

/**
 * Legt fehlende Grundrollen mit der Vorgabematrix an. Vorhandene Rollen bleiben unverändert (der Admin darf ihre Rechte ändern).
 * Nötig im Entwicklungsmodus ohne Migrationen und in leeren Installationen, sonst scheitert die erste Anmeldung am Verweis.
 */
export async function ensureBuiltInRoles(payload: Payload): Promise<void> {
  const { docs } = await payload.find({ collection: 'roles', pagination: false, depth: 0, overrideAccess: true })
  const have = new Set(docs.map((doc) => String(doc.id)))
  for (const id of BUILT_IN_ROLES) {
    if (have.has(id)) continue
    const rights = id === ROLE_ADMIN ? [] : [...(DEFAULT_MATRIX[id] ?? [])]
    try {
      await payload.create({ collection: 'roles', data: { id, name: builtInName(id), rights }, overrideAccess: true })
    } catch (error) {
      // Eine zweite Instanz war schneller
      if (!(await payload.findByID({ collection: 'roles', id, depth: 0, overrideAccess: true, disableErrors: true }))) throw error
    }
  }
  clearMatrixCache()
}
