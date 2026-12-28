import type { Access, FieldAccess, Payload, PayloadRequest, Where } from 'payload'
import { ROLE_ADMIN, hasRole, type AreaMap, type RoleUser } from '@/lib/roles'
import { can, scopeAllowsRight, scopeOf, type Right, type RightMatrix } from '@/lib/rights'
import { areasFor } from '@/lib/areas-store'
import { matrixFor } from '@/lib/rights-store'
import { activeServiceWhereNow } from '@/lib/service-lifecycle'

/**
 * Access control helpers
 * 
 * These functions provide consistent access control across collections.
 * In E2E test mode (PAYLOAD_PUBLIC_ALLOW_WRITES=true), write operations
 * are allowed without authentication to facilitate testing.
 */

export const isTestMode = (): boolean => {
  return process.env.PAYLOAD_PUBLIC_ALLOW_WRITES === 'true'
}

/**
 * Im Testmodus sind anonyme Anfragen erlaubt. Angemeldete Benutzer unterliegen auch dort den Rollen,
 * sonst lassen sich Rollen nicht prüfen.
 */
export const allowRequest = (user: unknown): boolean => isTestMode() && !user

/**
 * Allows read access to everyone
 */
export const publicRead: Access = () => true

/** Trägt das Konto das Recht `services.read`? Ohne Anmeldung nie, auch nicht im Testmodus (Lesen bleibt für Besucher beschränkt). */
const mayReadAllServices = async (req: PayloadRequest): Promise<boolean> =>
  !!req.user && can(req.user as RoleUser, 'services.read', await matrixFor(req))

/**
 * Lesen von Diensten (Issue #422): Mit dem Recht `services.read` alle, sonst nur Dienste, die die Statusseite zeigt (aktiv:
 * Beginn erreicht, Ende leer oder nicht überschritten). Ein ungültiger API-Schlüssel gilt als keine Anmeldung.
 */
export const servicesRead: Access = async ({ req }) => ((await mayReadAllServices(req)) ? true : activeServiceWhereNow())

/**
 * Lesen von Dienstgruppen (Issue #422): Mit dem Recht `services.read` alle, sonst nur Gruppen mit mindestens einem aktiven
 * Dienst, wie auf der Statusseite.
 */
export const serviceGroupsRead: Access = async ({ req }) => {
  if (await mayReadAllServices(req)) return true
  const { docs } = await req.payload.find({
    collection: 'services',
    where: activeServiceWhereNow(),
    pagination: false,
    depth: 0,
    select: { group: true },
    overrideAccess: true,
    req,
  })
  const ids = [...new Set(docs.map((doc) => String(typeof doc.group === 'object' && doc.group ? doc.group.id : doc.group)))]
  return ids.length === 0 ? false : { id: { in: ids } }
}

/** Angemeldet mit dem Recht. Im Testmodus sind anonyme Anfragen erlaubt. */
export const rightAccess =
  (right: Right, matrix?: RightMatrix): Access =>
  async ({ req }) =>
    allowRequest(req.user) || can(req.user as RoleUser, right, await matrixFor(req, matrix))

/** Wie `rightAccess`, eines der Rechte genügt. */
export const anyRightAccess =
  (rights: readonly Right[], matrix?: RightMatrix): Access =>
  async ({ req }) => {
    if (allowRequest(req.user)) return true
    const m = await matrixFor(req, matrix)
    return rights.some((right) => can(req.user as RoleUser, right, m))
  }

/** Feldrecht mit denselben Regeln wie `rightAccess`. */
export const rightFieldAccess =
  (right: Right, matrix?: RightMatrix): FieldAccess =>
  async ({ req }) =>
    allowRequest(req.user) || can(req.user as RoleUser, right, await matrixFor(req, matrix))

/** Nur mit dem Recht. Ein Testmodus ohne Anmeldung gilt hier nicht (Benutzerverwaltung ändert sich nie anonym). */
export const rightOnly =
  (right: Right, matrix?: RightMatrix): Access =>
  async ({ req }) =>
    can(req.user as RoleUser, right, await matrixFor(req, matrix))

/** Feldrecht nur mit dem Recht, wie `rightOnly`. */
export const rightOnlyField =
  (right: Right, matrix?: RightMatrix): FieldAccess =>
  async ({ req }) =>
    can(req.user as RoleUser, right, await matrixFor(req, matrix))

/** Mit dem Recht alle Datensätze, sonst nur der eigene. Ohne Anmeldung nichts. */
export const rightOrSelf =
  (right: Right, matrix?: RightMatrix): Access =>
  async ({ req }) => {
    const { user } = req
    if (!user) return false
    if (can(user as RoleUser, right, await matrixFor(req, matrix))) return true
    return { id: { equals: user.id } }
  }

/** Kennungen der betroffenen Dienste eines gespeicherten Dokuments. */
const serviceIdsOf = (doc: unknown): string[] => {
  const list = (doc as { affectedServices?: unknown } | null)?.affectedServices
  if (!Array.isArray(list)) return []
  return list.map((item) => String(item && typeof item === 'object' ? (item as { id: unknown }).id : item))
}

/**
 * Lesen von Störungen und Wartungen: Ohne Anmeldung und ohne das Recht wie bisher öffentlich. Wer das Recht trägt (ServiceDesk,
 * Produktmanager), sieht nur Meldungen, bei denen mindestens ein betroffener Dienst in einer erlaubten Gruppe liegt.
 */
export const groupScopedRead =
  (right: Right, matrix?: RightMatrix): Access =>
  async ({ req }) => {
    const { user } = req
    const u = user as RoleUser
    if (!user || hasRole(u, ROLE_ADMIN)) return true
    const m = await matrixFor(req, matrix)
    const areas = await areasFor(req)
    if (!can(u, right, m)) return true
    const scope = scopeOf(u, right, m, areas)
    if (scope === 'all') return true
    if (scope.length === 0) return false
    return { 'affectedServices.group': { in: scope } }
  }

/**
 * Ändern und Löschen von Störungen und Wartungen: nur wenn alle betroffenen Dienste des gespeicherten Stands in erlaubten
 * Gruppen liegen. Eine Sammelaktion ohne Kennung ist nur Admins und dem Bereich „alle“ erlaubt. Der neue Stand wird beim
 * Speichern in `validateGroupScope` geprüft.
 */
export const groupScopedWrite =
  (collection: 'incidents' | 'maintenances', right: Right, matrix?: RightMatrix): Access =>
  async ({ req, id }) => {
    const { user, payload } = req
    if (allowRequest(user)) return true
    const u = user as RoleUser
    if (hasRole(u, ROLE_ADMIN)) return true
    const m = await matrixFor(req, matrix)
    const areas = await areasFor(req)
    if (!can(u, right, m)) return false
    const scope = scopeOf(u, right, m, areas)
    if (scope === 'all') return true
    if (id === undefined || id === null || scope.length === 0) return false
    const doc = await payload.findByID({ collection, id, depth: 0, overrideAccess: true, disableErrors: true, req })
    if (!doc) return false
    const groups = await groupIdsOfServices(payload, serviceIdsOf(doc), req)
    return scopeAllowsRight(u, right, groups ?? [], 'all', m, areas)
  }

/** Recht, an dem Entwürfe und Benachrichtigungen hängen. */
const NOTIFICATIONS = 'notifications.manage' as const

/**
 * Lesen von Benachrichtigungen: Admin alles, ServiceDesk Entwürfe und Benachrichtigungen, deren Störung oder Wartung
 * mindestens einen Dienst einer erlaubten Gruppe betrifft (wie `groupScopedRead` bei den Meldungen). Ohne Bezug nur Admin
 * und der Bereich „alle“.
 */
export const notificationScopedRead =
  (matrix?: RightMatrix): Access =>
  async ({ req }) => {
    const { user } = req
    if (allowRequest(user)) return true
    const u = user as RoleUser
    if (hasRole(u, ROLE_ADMIN)) return true
    const m = await matrixFor(req, matrix)
    const areas = await areasFor(req)
    if (!can(u, NOTIFICATIONS, m)) return false
    const scope = scopeOf(u, NOTIFICATIONS, m, areas)
    if (scope === 'all') return true
    if (scope.length === 0) return false
    const where: Where = {
      or: [
        { 'relatedIncident.affectedServices.group': { in: scope } },
        { 'relatedMaintenance.affectedServices.group': { in: scope } },
      ],
    }
    return where
  }

/** Darf der Benutzer mit diesem Bezugsobjekt (Störung oder Wartung) eine Benachrichtigung bearbeiten? */
const notificationScopeAllows = async (
  payload: Payload,
  user: RoleUser,
  notification: { relatedIncident?: unknown; relatedMaintenance?: unknown },
  req: PayloadRequest,
  matrix: RightMatrix,
  areas: AreaMap,
): Promise<boolean> => {
  const groups = await notificationGroupIds(payload, notification, req)
  return scopeAllowsRight(user, NOTIFICATIONS, groups ?? [], 'all', matrix, areas)
}

/**
 * Anlegen von Benachrichtigungen über die Schnittstelle: Das Bezugsobjekt muss im Bereich des Benutzers liegen, nur
 * Dienste seiner Gruppen. Die automatisch angelegten Entwürfe zu Störungen und Wartungen laufen über die lokale
 * Schnittstelle und prüft dieser Zugriff nicht (die Dienste sind dort schon geprüft).
 */
export const notificationScopedCreate =
  (matrix?: RightMatrix): Access =>
  async ({ req, data }) => {
    const { user, payload } = req
    if (allowRequest(user)) return true
    const u = user as RoleUser
    if (hasRole(u, ROLE_ADMIN)) return true
    const m = await matrixFor(req, matrix)
    const areas = await areasFor(req)
    if (!can(u, NOTIFICATIONS, m)) return false
    return notificationScopeAllows(payload, u, data ?? {}, req, m, areas)
  }

/**
 * Ändern und Löschen von Benachrichtigungen: Das Bezugsobjekt des gespeicherten Stands muss im Bereich liegen, beim Ändern
 * auch ein neues Bezugsobjekt. Eine Sammelaktion ohne Kennung ist nur Admins und dem Bereich „alle“ erlaubt.
 */
export const notificationScopedWrite =
  (matrix?: RightMatrix): Access =>
  async ({ req, id, data }) => {
    const { user, payload } = req
    if (allowRequest(user)) return true
    const u = user as RoleUser
    if (hasRole(u, ROLE_ADMIN)) return true
    const m = await matrixFor(req, matrix)
    const areas = await areasFor(req)
    if (!can(u, NOTIFICATIONS, m)) return false
    if (scopeOf(u, NOTIFICATIONS, m, areas) === 'all') return true
    if (id === undefined || id === null) return false
    const stored = await payload.findByID({ collection: 'notifications', id, depth: 0, overrideAccess: true, disableErrors: true, req })
    if (!stored) return false
    if (!(await notificationScopeAllows(payload, u, stored, req, m, areas))) return false
    const incoming = data as { relatedIncident?: unknown; relatedMaintenance?: unknown } | undefined
    if (incoming && (incoming.relatedIncident !== undefined || incoming.relatedMaintenance !== undefined)) {
      return notificationScopeAllows(payload, u, { ...stored, ...incoming }, req, m, areas)
    }
    return true
  }

/** Statusprotokoll lesen (`statuslog.read`): Admin und Produktmanager, der Produktmanager nur für Dienste seiner Gruppen. */
export const statusEventsRead =
  (matrix?: RightMatrix): Access =>
  async ({ req }) => {
    const { user } = req
    if (allowRequest(user)) return true
    const u = user as RoleUser
    if (hasRole(u, ROLE_ADMIN)) return true
    const m = await matrixFor(req, matrix)
    const areas = await areasFor(req)
    if (!can(u, 'statuslog.read', m)) return false
    const scope = scopeOf(u, 'statuslog.read', m, areas)
    if (scope === 'all') return true
    if (scope.length === 0) return false
    return { 'service.group': { in: scope } }
  }

/** Feldrecht: nur Admins lesen oder ändern das Feld, etwa die Rollen eines Benutzers. */
export const adminOnlyField: FieldAccess = ({ req: { user } }) => hasRole(user as RoleUser, ROLE_ADMIN)

/**
 * Dienstgruppen der Dienste mit den Kennungen `serviceIds`, ohne Doppelte. `null`, wenn ein Dienst fehlt oder keine
 * Gruppe hat: Dann darf nur ein Admin handeln (siehe `scopeAllows`).
 */
export async function groupIdsOfServices(payload: Payload, serviceIds: string[], req?: PayloadRequest): Promise<number[] | null> {
  const ids = [...new Set(serviceIds)]
  if (ids.length === 0) return []
  const found = await payload.find({ collection: 'services', where: { id: { in: ids } }, depth: 0, pagination: false, overrideAccess: true, req })
  if (found.docs.length < ids.length) return null
  const groups = new Set<number>()
  for (const service of found.docs) {
    const group = (service as { group?: number | { id: number } | null }).group
    if (group === null || group === undefined) return null
    groups.add(Number(typeof group === 'object' ? group.id : group))
  }
  return [...groups]
}

/**
 * Dienstgruppen der Störung und der Wartung, zu denen ein Benachrichtigungsentwurf gehört. Über die Schnittstelle lassen
 * sich beide Bezüge zugleich setzen: Es zählen die Gruppen von beiden. Eine leere Liste ohne Bezug, `null`, wenn ein
 * Bezugsobjekt fehlt oder ein Dienst keine Gruppe hat.
 */
export async function notificationGroupIds(
  payload: Payload,
  notification: { relatedIncident?: unknown; relatedMaintenance?: unknown },
  req?: PayloadRequest,
): Promise<number[] | null> {
  const idOf = (value: unknown): string | null => {
    if (value === null || value === undefined) return null
    return String(typeof value === 'object' ? (value as { id: unknown }).id : value)
  }
  const related = [
    ['incidents', idOf(notification.relatedIncident)],
    ['maintenances', idOf(notification.relatedMaintenance)],
  ] as const
  const groups = new Set<number>()
  for (const [collection, id] of related) {
    if (!id) continue
    const doc = await payload.findByID({ collection, id, depth: 0, overrideAccess: true, disableErrors: true, req })
    if (!doc) return null
    const found = await groupIdsOfServices(payload, serviceIdsOf(doc), req)
    if (found === null) return null
    found.forEach((group) => groups.add(group))
  }
  return [...groups]
}
