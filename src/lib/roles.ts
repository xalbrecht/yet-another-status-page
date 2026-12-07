/**
 * Rollen und Dienstgruppen-Bereiche der Benutzer. Reine Funktionen ohne Payload, damit sich die Regeln als Tabelle testen lassen.
 *
 * Regeln:
 * - Ein Benutzer ohne Rolle hat nirgends Zugriff.
 * - Admin hat keine Beschränkung.
 * - Jede andere Rolle hat je Benutzer eine Zuweisung: eine Liste von Bereichen (Sammlung `areas`, Issue #328). Ein Bereich ist
 *   ein benannter Satz von Dienstgruppen, der feste Bereich „Gesamt“ (`all`) umfasst alle, auch künftige.
 *   Ohne Zuweisung und ohne Bereich bleibt der Gruppenbereich leer: kein Zugriff.
 * - Eine Rolle ist eine Kennung (`admin`, `servicedesk`, `produktmanager` oder eine vom Admin angelegte). Die Rechte einer Rolle
 *   stehen in der Matrix (`rights.ts`).
 */

export const ROLE_ADMIN = 'admin'

/** Die drei Rollen, die jede Installation mitbringt. Sie lassen sich nicht löschen. */
export const BUILT_IN_ROLES = ['admin', 'servicedesk', 'produktmanager'] as const

export type Role = string

/** Kennung des festen Bereichs „Gesamt“: umfasst immer alle Dienstgruppen. */
export const AREA_ALL = 'all'

/** Ein Bereich am Benutzer: Kennung oder, je nach Abfragetiefe, das geladene Dokument. */
export type AreaRef = string | { id: string }

/** Gespeicherte Bereiche (ohne „all“) mit den Kennungen ihrer Dienstgruppen. Siehe `areas-store.ts`. */
export type AreaMap = Readonly<Record<string, readonly number[]>>

/** Eine Rolle am Benutzer: Kennung oder, je nach Abfragetiefe, das geladene Dokument. */
export type RoleRef = string | { id: string }

/** Gruppenbereich eines Benutzers in einer Rolle (Feld „Zuweisungen“): die Bereiche, die in der Rolle gelten. */
export type Assignment = {
  role?: RoleRef | null
  areas?: AreaRef[] | null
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

export const areaIdOf = (ref: AreaRef | null | undefined): string | null => (ref && typeof ref === 'object' ? ref.id : (ref ?? null))

export const roleIdOf = (ref: RoleRef | null | undefined): string | null => (ref && typeof ref === 'object' ? ref.id : (ref ?? null))

/**
 * Gruppenbereich einer einzelnen Rolle, ohne Prüfung auf Admin. Der Benutzer muss die Rolle haben. „Gesamt“ ergibt „alle“, sonst zählen
 * die Gruppen der Bereiche laut `areas`. Ein Bereich ohne Zeile in `areas` ergibt keine Gruppen.
 */
function scopeOfRole(user: RoleUser, role: Role, areas: AreaMap): GroupScope {
  if (!user || !hasRole(user, role)) return []
  const ids = new Set<number>()
  for (const assignment of user.assignments ?? []) {
    if (roleIdOf(assignment.role) !== role) continue
    for (const ref of assignment.areas ?? []) {
      const id = areaIdOf(ref)
      if (id === AREA_ALL) return 'all'
      if (id === null || !Object.hasOwn(areas, id)) continue
      const groups: unknown = areas[id]
      if (!Array.isArray(groups)) continue
      for (const group of groups) ids.add(Number(group))
    }
  }
  return [...ids]
}

/** Vereinigung der Bereiche der genannten Rollen. Admin ergibt „alle“. */
export function groupScope(user: RoleUser, roles: readonly Role[], areas: AreaMap = {}): GroupScope {
  if (hasRole(user, ROLE_ADMIN)) return 'all'
  const ids = new Set<number>()
  for (const role of roles) {
    const scope = scopeOfRole(user, role, areas)
    if (scope === 'all') return 'all'
    for (const id of scope) ids.add(id)
  }
  return [...ids]
}

/**
 * Darf der Benutzer ein Objekt bearbeiten, das zu den Dienstgruppen `groupIds` gehört?
 * `any`: mindestens eine Gruppe im Bereich (Lesen). `all`: jede Gruppe im Bereich (Schreiben).
 * Ohne Gruppen am Objekt darf mit Gruppenliste nur Admin. Der Bereich „alle“ (Bereich „Gesamt“) gilt auch dafür.
 */
export function scopeAllows(user: RoleUser, roles: readonly Role[], groupIds: number[], mode: 'any' | 'all', areas: AreaMap = {}): boolean {
  if (hasRole(user, ROLE_ADMIN)) return true
  const scope = groupScope(user, roles, areas)
  if (scope === 'all') return true
  if (groupIds.length === 0 || scope.length === 0) return false
  return mode === 'any' ? groupIds.some((id) => scope.includes(id)) : groupIds.every((id) => scope.includes(id))
}

/**
 * Verweist eine Zuweisung des Benutzers auf einen Bereich, den `areas` nicht kennt (gelöscht, Karte nicht geladen)? Solche
 * Verweise ergeben keine Gruppen. Wer Konten vergleicht, darf sie nicht als „keine Gruppen“ und damit als harmlos lesen.
 */
export function hasUnresolvedAreas(user: RoleUser, areas: AreaMap): boolean {
  return (user?.assignments ?? []).some((assignment) =>
    (assignment.areas ?? []).some((ref) => {
      const id = areaIdOf(ref)
      return id !== null && id !== AREA_ALL && !Object.hasOwn(areas, id)
    }),
  )
}
