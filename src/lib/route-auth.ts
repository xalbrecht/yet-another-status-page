import type { Payload, TypedUser } from 'payload'
import { allowRequest } from '@/lib/access'
import { ta } from '@/lib/i18n/admin'
import { can, type Right, type RightMatrix } from '@/lib/rights'
import { matrixFor } from '@/lib/rights-store'
import { rolesOf, type RoleUser } from '@/lib/roles'

export type RouteAuth =
  | { ok: true; user: TypedUser | null }
  | { ok: false; status: 401 | 403; message: string }

async function authorize(payload: Payload, headers: Headers, allowed: (user: RoleUser) => boolean | Promise<boolean>): Promise<RouteAuth> {
  const { user } = await payload.auth({ headers })
  if (!user) {
    return allowRequest(user) ? { ok: true, user: null } : { ok: false, status: 401, message: ta('Authentication required') }
  }
  if (!(await allowed(user as RoleUser))) return { ok: false, status: 403, message: ta('You do not have permission for this action') }
  return { ok: true, user }
}

/**
 * Prüft die Anmeldung und das Recht einer eigenen API-Route. Ohne Anmeldung ergibt es 401, mit Anmeldung aber ohne das Recht 403.
 * Im Testmodus (`PAYLOAD_PUBLIC_ALLOW_WRITES`) sind anonyme Anfragen erlaubt, `user` ist dann `null`.
 * Die Route baut aus `status` und `message` ihre eigene Antwort, damit ihr Fehlerformat gleich bleibt.
 */
export const requireRight = (payload: Payload, headers: Headers, right: Right, matrix?: RightMatrix): Promise<RouteAuth> =>
  authorize(payload, headers, async (user) => can(user, right, await matrixFor({ payload }, matrix)))

/** Wie `requireRight` für Routen, die jede Rolle des Admin-Bereichs nutzen darf (Anmeldung am Admin: mindestens eine Rolle, gleich welche). */
export const requireAdminAccess = (payload: Payload, headers: Headers): Promise<RouteAuth> =>
  authorize(payload, headers, (user) => rolesOf(user).length > 0)
