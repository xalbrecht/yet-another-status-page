import type { Where } from 'payload'
import { getCachedPayload } from '@/lib/payload'
import { activeServiceWhereNow } from '@/lib/service-lifecycle'
import { noticeMaintenanceWhere, runningMaintenanceServiceIds, toNoticeMaintenance } from '@/lib/maintenance-notice'
import type { IncidentListQuery, MaintenanceListQuery } from './schemas'

export const ACTIVE_INCIDENT_WHERE: Where = { status: { not_equals: 'resolved' } }
export const ACTIVE_MAINTENANCE_WHERE: Where = { status: { in: ['upcoming', 'in_progress'] } }

function incidentWhere(query: Omit<IncidentListQuery, 'page' | 'limit'>, serviceIds?: number[]): Where {
  const and: Where[] = []
  if (query.status === 'active') and.push(ACTIVE_INCIDENT_WHERE)
  else if (query.status) and.push({ status: { equals: query.status } })
  if (query.service) and.push({ 'affectedServices.slug': { equals: query.service } })
  if (query.shortCode) and.push({ 'affectedServices.shortCode': { equals: query.shortCode } })
  if (serviceIds) and.push({ affectedServices: { in: serviceIds } })
  if (query.from) and.push({ createdAt: { greater_than_equal: query.from } })
  if (query.to) and.push({ createdAt: { less_than_equal: query.to } })
  return { and }
}

function maintenanceWhere(query: Omit<MaintenanceListQuery, 'page' | 'limit'>, serviceIds?: number[]): Where {
  const and: Where[] = []
  if (query.status === 'active') and.push(ACTIVE_MAINTENANCE_WHERE)
  else if (query.status) and.push({ status: { equals: query.status } })
  if (query.service) and.push({ 'affectedServices.slug': { equals: query.service } })
  if (query.shortCode) and.push({ 'affectedServices.shortCode': { equals: query.shortCode } })
  if (serviceIds) and.push({ affectedServices: { in: serviceIds } })
  if (query.from) {
    and.push({
      or: [
        { scheduledEndAt: { greater_than_equal: query.from } },
        { scheduledStartAt: { greater_than_equal: query.from } },
      ],
    })
  }
  if (query.to) and.push({ scheduledStartAt: { less_than_equal: query.to } })
  return { and }
}

export async function findIncidents(query: IncidentListQuery, serviceIds?: number[]) {
  const payload = await getCachedPayload()
  return payload.find({
    collection: 'incidents',
    where: incidentWhere(query, serviceIds),
    sort: '-createdAt',
    depth: 1,
    page: query.page,
    limit: query.limit,
  })
}

export async function findIncident(shortId: string) {
  const payload = await getCachedPayload()
  const result = await payload.find({
    collection: 'incidents',
    where: { shortId: { equals: shortId } },
    depth: 1,
    limit: 1,
  })
  return result.docs[0] ?? null
}

export async function findMaintenances(query: MaintenanceListQuery, serviceIds?: number[]) {
  const payload = await getCachedPayload()
  return payload.find({
    collection: 'maintenances',
    where: maintenanceWhere(query, serviceIds),
    // Active ones ascending by start makes the "what's next" read natural; everything else newest first.
    sort: query.status === 'active' || query.status === 'upcoming' ? 'scheduledStartAt' : '-scheduledStartAt',
    depth: 1,
    page: query.page,
    limit: query.limit,
  })
}

export async function findMaintenance(shortId: string) {
  const payload = await getCachedPayload()
  const result = await payload.find({
    collection: 'maintenances',
    where: { shortId: { equals: shortId } },
    depth: 1,
    limit: 1,
  })
  return result.docs[0] ?? null
}

/**
 * Ids der Dienste in einer laufenden Wartung. Der Status wird beim Lesen nach Zeitplan umgestellt, deshalb liest die
 * Abfrage wie die Statusseite auch bevorstehende Wartungen im Vorlauf und prüft den gelesenen Status.
 */
export async function findMaintenanceServiceIds(): Promise<Set<string>> {
  const payload = await getCachedPayload()
  const result = await payload.find({
    collection: 'maintenances',
    where: noticeMaintenanceWhere(Date.now()),
    depth: 0,
    pagination: false,
  })
  return runningMaintenanceServiceIds(result.docs.map(toNoticeMaintenance))
}

export async function findServicesAndGroups() {
  const payload = await getCachedPayload()
  const [groups, services] = await Promise.all([
    payload.find({ collection: 'service-groups', sort: '_order', pagination: false }),
    payload.find({ collection: 'services', where: activeServiceWhereNow(), sort: '_order', depth: 1, pagination: false }),
  ])
  return { groups: groups.docs, services: services.docs }
}
