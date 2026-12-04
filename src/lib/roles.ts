/**
 * Rollen und Dienstgruppen-Bereiche der Benutzer. Reine Funktionen ohne Payload, damit sich die Regeln als Tabelle testen lassen.
 *
 * Regeln:
 * - Ein Benutzer ohne Rolle hat nirgends Zugriff.
 * - Admin hat keine Beschränkung.
 * - Jede andere Rolle hat je Benutzer eine Zuweisung: den Haken „alle Dienstgruppen“ oder eine Liste von Dienstgruppen.
 *   Ohne Zuweisung, ohne Haken und ohne Gruppe bleibt der Bereich leer: kein Zugriff.
 * - Eine Rolle ist eine Kennung (`admin`, `servicedesk`, `produktmanager` oder eine vom Admin angelegte). Die Rechte einer Rolle
 *   stehen in der Matrix (`rights.ts`).
 */

export const ROLE_ADMIN = 'admin'

/** Die drei Rollen, die jede Installation mitbringt. Sie lassen sich nicht löschen. */
export const BUILT_IN_ROLES = ['admin', 'servicedesk', 'produktmanager'] as const

export type Role = string

type GroupRef = number | { id: number }

/** Eine Rolle am Benutzer: Kennung oder, je nach Abfragetiefe, das geladene Dokument. */
export type RoleRef = string | { id: string }

/** Gruppenbereich eines Benutzers in einer Rolle (Feld „Zuweisungen“). */
export type Assignment = {
  role?: RoleRef | null
  allGroups?: boolean | null
  groups?: GroupRef[] | null
}

export type RoleUser =
  | {
      roles?: RoleRef[] | null
      assignments?: Assignment[] | null
    }
  | null
  | undefined

/** Bereich der erlaubten Dienstgruppen: alle oder eine Liste (leer = keine Gruppe). */
export type GroupScope = 'all' | number[]

/**
 * Kennungen der Rollen des Benutzers. Die Anmeldung und tiefe Abfragen liefern die Rollen als Dokumente,
 * flache Abfragen als Kennungen: beides ergibt dieselbe Liste.
 */
export function rolesOf(user: RoleUser): string[] {
  const roles = user?.roles
  if (!Array.isArray(roles)) return []
  return roles.map((role) => (role && typeof role === 'object' ? role.id : role)).filter((id): id is string => typeof id === 'string' && id !== '')
}

export function hasRole(user: RoleUser, role: Role): boolean {
  return rolesOf(user).includes(role)
}

export function hasAnyRole(user: RoleUser, roles: readonly Role[]): boolean {
  const own = rolesOf(user)
  return roles.some((role) => own.includes(role))
}

const idOf = (ref: GroupRef): number => Number(typeof ref === 'object' ? ref.id : ref)

const roleIdOf = (ref: RoleRef | null | undefined): string | null => (ref && typeof ref === 'object' ? ref.id : (ref ?? null))

/** Bereich einer einzelnen Rolle, ohne Prüfung auf Admin. Der Benutzer muss die Rolle haben. */
function scopeOfRole(user: RoleUser, role: Role): GroupScope {
  if (!user || !hasRole(user, role)) return []
  const ids = new Set<number>()
  for (const assignment of user.assignments ?? []) {
    if (roleIdOf(assignment.role) !== role) continue
    if (assignment.allGroups) return 'all'
    for (const group of assignment.groups ?? []) ids.add(idOf(group))
  }
  return [...ids]
}

/** Vereinigung der Bereiche der genannten Rollen. Admin ergibt „alle“. */
export function groupScope(user: RoleUser, roles: readonly Role[]): GroupScope {
  if (hasRole(user, ROLE_ADMIN)) return 'all'
  const ids = new Set<number>()
  for (const role of roles) {
    const scope = scopeOfRole(user, role)
    if (scope === 'all') return 'all'
    for (const id of scope) ids.add(id)
  }
  return [...ids]
}

/**
 * Darf der Benutzer ein Objekt bearbeiten, das zu den Dienstgruppen `groupIds` gehört?
 * `any`: mindestens eine Gruppe im Bereich (Lesen). `all`: jede Gruppe im Bereich (Schreiben).
 * Ohne Gruppen am Objekt darf mit Gruppenliste nur Admin. Der Bereich „alle“ (Haken „alle Dienstgruppen“) gilt auch dafür.
 */
export function scopeAllows(user: RoleUser, roles: readonly Role[], groupIds: number[], mode: 'any' | 'all'): boolean {
  if (hasRole(user, ROLE_ADMIN)) return true
  const scope = groupScope(user, roles)
  if (scope === 'all') return true
  if (groupIds.length === 0 || scope.length === 0) return false
  return mode === 'any' ? groupIds.some((id) => scope.includes(id)) : groupIds.every((id) => scope.includes(id))
}
