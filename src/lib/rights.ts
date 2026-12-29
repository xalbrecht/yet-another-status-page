/**
 * Rechtekatalog (Issue #314). Reine Funktionen ohne Payload, damit sich die Regeln als Tabelle testen lassen
 * und Client-Komponenten sie nutzen können.
 *
 * - Ein Recht ist eine feste Kennung im Code. Ein neues Recht ist eine Codeänderung.
 * - Eine Matrix ordnet Rollen Rechte zu. `DEFAULT_MATRIX` gibt den Stand vor Einführung des Katalogs wieder.
 * - Admin hat immer alle Rechte, unabhängig von der Matrix.
 * - Der Gruppenbereich hängt am Benutzer je Rolle (Zuweisungen mit Bereichen, siehe `roles.ts`; `areas` löst sie zu Dienstgruppen auf). Für ein Recht zählen nur die Rollen, die es tragen.
 */
import { ROLE_ADMIN, groupScope, hasRole, hasUnresolvedAreas, rolesOf, scopeAllows, type AreaMap, type GroupScope, type Role, type RoleUser } from '@/lib/roles'

export const RIGHTS = [
  'incidents.read',
  'incidents.write',
  'maintenances.read',
  'maintenances.write',
  'templates.manage',
  'notifications.manage',
  'report.view',
  'report.send',
  'statuslog.read',
  'services.read',
  'services.write',
  'services.shortcode.write',
  'subscribers.manage',
  'subscriber-groups.manage',
  'users.manage',
  'media.manage',
  'settings.manage',
  'report-settings.manage',
  'ticker.manage',
  'system.info',
  'statuslog.rebuild',
  'groups.assign',
] as const

export type Right = (typeof RIGHTS)[number]

/** Rechte je Rolle. Unbekannte Kennungen zählen nicht, eine fehlende Rolle hat keine Rechte. */
export type RightMatrix = Partial<Record<Role, readonly string[]>>

export const DEFAULT_MATRIX: RightMatrix = {
  admin: RIGHTS,
  servicedesk: [
    'incidents.read',
    'incidents.write',
    'maintenances.read',
    'maintenances.write',
    'templates.manage',
    'notifications.manage',
    'services.read',
    'media.manage',
    'subscriber-groups.manage',
  ],
  produktmanager: ['incidents.read', 'maintenances.read', 'maintenances.write', 'report.view', 'report.send', 'statuslog.read', 'services.read', 'services.shortcode.write'],
}

/** Rechte mit Gruppenbereich: nur für Dienste der Dienstgruppen des Benutzers. */
export const SCOPED_RIGHTS: ReadonlySet<Right> = new Set<Right>([
  'incidents.read',
  'incidents.write',
  'maintenances.read',
  'maintenances.write',
  'notifications.manage',
  'report.view',
  'report.send',
  'statuslog.read',
  'services.shortcode.write',
  'groups.assign',
])

/**
 * Rechte, die ein anderes Recht voraussetzt (Issue #335): Wer `groups.assign` trägt, ändert fremde Konten nur über `users.manage`
 * (Zugriff auf die Benutzer). Die Sammlung `roles` lehnt eine Rolle ohne das Pflichtrecht ab, der Dialog setzt es mit.
 */
export const REQUIRED_RIGHTS: Readonly<Partial<Record<Right, readonly Right[]>>> = { 'groups.assign': ['users.manage'] }

/** Pflichtrechte, die in `rights` fehlen, ohne Doppelte. Unbekannte Kennungen zählen nicht. */
export function missingRequiredRights(rights: readonly string[]): Right[] {
  const missing = new Set<Right>()
  for (const right of RIGHTS) {
    if (!rights.includes(right)) continue
    for (const required of REQUIRED_RIGHTS[right] ?? []) if (!rights.includes(required)) missing.add(required)
  }
  return [...missing]
}

/** Rechte einer Rolle in der Matrix. Nur eigene Einträge zählen (kein `constructor` o. Ä.) und nur Listen. */
export function rightsOfRole(matrix: RightMatrix, role: string): readonly string[] {
  if (!Object.hasOwn(matrix, role)) return []
  const list: unknown = matrix[role as Role]
  return Array.isArray(list) ? (list as string[]) : []
}

/**
 * Matrix, die der Server einem angemeldeten Benutzer für die Oberfläche mitgibt (virtuelles Feld `matrix` am Benutzer, nur die
 * eigenen Rollen). Client-Komponenten zeigen danach Knöpfe und Kacheln. Die Zugriffsprüfung des Servers nutzt sie nie.
 * Fehlt das Feld, weil der Benutzer aus Payloads Anmeldung kommt (z. B. bei `admin.hidden`, Issue #405), stehen die Rechte in den
 * aufgelösten Rollen (`roles[].rights`). Rollen nur als Kennung geben kein Recht.
 */
export function matrixOfUser(user: unknown): RightMatrix {
  const own = user as { matrix?: unknown; roles?: unknown } | null | undefined
  const matrix = own?.matrix
  if (matrix && typeof matrix === 'object' && !Array.isArray(matrix)) return matrix as RightMatrix
  const derived: Record<string, readonly string[]> = {}
  if (Array.isArray(own?.roles)) {
    for (const role of own.roles) {
      if (!role || typeof role !== 'object') continue
      const { id, rights } = role as { id?: unknown; rights?: unknown }
      if (typeof id === 'string' && id !== '' && Array.isArray(rights)) derived[id] = rights.filter((right): right is string => typeof right === 'string')
    }
  }
  return derived
}

/** Alle Rechte des Benutzers: Admin alle, sonst die Vereinigung der Rechte seiner Rollen (nur Kennungen des Katalogs). */
export function rightsOfUser(user: RoleUser, matrix: RightMatrix = DEFAULT_MATRIX): Set<Right> {
  return new Set(RIGHTS.filter((right) => can(user, right, matrix)))
}

/**
 * Darf `actor` das Konto `target` ändern oder löschen? Ein Admin und das Konto selbst immer. Sonst nur, wenn die Rechte des
 * Kontos eine Teilmenge der eigenen sind und bei Rechten mit Gruppenbereich auch der Bereich des Kontos im eigenen liegt: Wer `users.manage` trägt, soll sich über ein fremdes Passwort oder einen Schlüssel
 * keine Rechte holen, die ihm fehlen. Ein Konto mit Admin-Rolle ändert nur ein Admin oder das Konto selbst, unabhängig vom Vergleich.
 */
export function mayChangeAccount(
  actor: RoleUser & { id?: number | string },
  target: RoleUser & { id?: number | string },
  matrix: RightMatrix,
  areas: AreaMap,
): boolean {
  if (!actor || hasRole(actor, ROLE_ADMIN)) return true
  if (actor.id !== undefined && String(actor.id) === String(target?.id)) return true
  // Admin steht über dem Katalog (Rollen definieren und zuweisen sind keine Rechte): Auch wer alle 19 Rechte trägt, übernimmt kein Admin-Konto
  if (hasRole(target, ROLE_ADMIN)) return false
  // Ein Bereich, den die Karte nicht kennt, ergibt keine Gruppen: Das Konto sähe harmlos aus. Pflicht ist deshalb: ablehnen (fail-closed)
  if (hasUnresolvedAreas(target, areas) || hasUnresolvedAreas(actor, areas)) return false
  const own = rightsOfUser(actor, matrix)
  return [...rightsOfUser(target, matrix)].every((right) => {
    if (!own.has(right)) return false
    if (!SCOPED_RIGHTS.has(right)) return true
    const mine = scopeOf(actor, right, matrix, areas)
    const theirs = scopeOf(target, right, matrix, areas)
    if (mine === 'all') return true
    return theirs !== 'all' && theirs.every((id) => mine.includes(id))
  })
}

/** Hat der Benutzer das Recht? Admin immer, sonst über die Rollen und die Matrix. */
export function can(user: RoleUser, right: Right, matrix: RightMatrix = DEFAULT_MATRIX): boolean {
  if (hasRole(user, ROLE_ADMIN)) return true
  return rolesOf(user).some((role) => rightsOfRole(matrix, role).includes(right))
}

/** Alle Rollen der Matrix außer Admin, die das Recht tragen. Ihren Bereich legt die Zuweisung am Benutzer fest. */
export function scopedRolesOf(right: Right, matrix: RightMatrix = DEFAULT_MATRIX): Role[] {
  return Object.keys(matrix).filter((role) => role !== ROLE_ADMIN && rightsOfRole(matrix, role).includes(right))
}

/**
 * Gruppenbereich des Benutzers für ein Recht: Admin „alle“, sonst die Vereinigung der Bereiche seiner Rollen, die das Recht tragen.
 * Rechte ohne Gruppenbereich und Benutzer ohne das Recht ergeben eine leere Liste.
 */
export function scopeOf(user: RoleUser, right: Right, matrix: RightMatrix = DEFAULT_MATRIX, areas: AreaMap = {}): GroupScope {
  if (hasRole(user, ROLE_ADMIN)) return 'all'
  if (!SCOPED_RIGHTS.has(right)) return []
  return groupScope(user, scopedRolesOf(right, matrix), areas)
}

/**
 * Darf der Benutzer mit dem Recht ein Objekt bearbeiten, das zu den Dienstgruppen `groupIds` gehört?
 * Regeln wie `scopeAllows` in `roles.ts`. Wer das Recht nicht trägt, darf nie.
 */
export function scopeAllowsRight(
  user: RoleUser,
  right: Right,
  groupIds: number[],
  mode: 'any' | 'all',
  matrix: RightMatrix = DEFAULT_MATRIX,
  areas: AreaMap = {},
): boolean {
  if (hasRole(user, ROLE_ADMIN)) return true
  if (!can(user, right, matrix)) return false
  return scopeAllows(user, scopedRolesOf(right, matrix), groupIds, mode, areas)
}
