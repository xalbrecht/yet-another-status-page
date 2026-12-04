/**
 * Rechtekatalog (Issue #314). Reine Funktionen ohne Payload, damit sich die Regeln als Tabelle testen lassen
 * und Client-Komponenten sie nutzen können.
 *
 * - Ein Recht ist eine feste Kennung im Code. Ein neues Recht ist eine Codeänderung.
 * - Eine Matrix ordnet Rollen Rechte zu. `DEFAULT_MATRIX` gibt den Stand vor Einführung des Katalogs wieder.
 * - Admin hat immer alle Rechte, unabhängig von der Matrix.
 * - Der Gruppenbereich hängt am Benutzer je Rolle (Zuweisungen, siehe `roles.ts`). Für ein Recht zählen nur die Rollen, die es tragen.
 */
import { ROLE_ADMIN, groupScope, hasRole, rolesOf, scopeAllows, type GroupScope, type Role, type RoleUser } from '@/lib/roles'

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
  'subscribers.manage',
  'users.manage',
  'media.manage',
  'settings.manage',
  'report-settings.manage',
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
  ],
  produktmanager: ['incidents.read', 'maintenances.read', 'maintenances.write', 'report.view', 'report.send', 'statuslog.read', 'services.read'],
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
  'groups.assign',
])

/** Rechte einer Rolle in der Matrix. Nur eigene Einträge zählen (kein `constructor` o. Ä.) und nur Listen. */
export function rightsOfRole(matrix: RightMatrix, role: string): readonly string[] {
  if (!Object.hasOwn(matrix, role)) return []
  const list: unknown = matrix[role as Role]
  return Array.isArray(list) ? (list as string[]) : []
}

/**
 * Matrix, die der Server einem angemeldeten Benutzer für die Oberfläche mitgibt (virtuelles Feld `matrix` am Benutzer, nur die
 * eigenen Rollen). Client-Komponenten zeigen danach Knöpfe und Kacheln. Fehlt sie, hat der Benutzer außer Admin kein Recht.
 * Die Zugriffsprüfung des Servers nutzt sie nie.
 */
export function matrixOfUser(user: unknown): RightMatrix {
  const matrix = (user as { matrix?: unknown } | null | undefined)?.matrix
  return matrix && typeof matrix === 'object' && !Array.isArray(matrix) ? (matrix as RightMatrix) : {}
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
export function scopeOf(user: RoleUser, right: Right, matrix: RightMatrix = DEFAULT_MATRIX): GroupScope {
  if (hasRole(user, ROLE_ADMIN)) return 'all'
  if (!SCOPED_RIGHTS.has(right)) return []
  return groupScope(user, scopedRolesOf(right, matrix))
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
): boolean {
  if (hasRole(user, ROLE_ADMIN)) return true
  if (!can(user, right, matrix)) return false
  return scopeAllows(user, scopedRolesOf(right, matrix), groupIds, mode)
}
