import type { Incident, Maintenance, Service, ServiceGroup } from '@/payload-types'
import { lexicalToHtml, lexicalToText } from '@/lib/lexical'
import { getServerUrl } from '@/lib/utils'
import { computeOverallStatus } from '@/lib/status-data'
import type { LagebildData } from '@/lib/lagebild'
import { DEFAULT_GROUP_ICON } from '@/lib/group-icons'
import type { PublicAvailability, PublicGroup, PublicIncident, PublicMaintenance, PublicService, PublicServiceGroup } from './schemas'

type Populated<T> = Exclude<T, number>

function serviceRefs(services: Incident['affectedServices']): Array<{ slug: string; name: string; shortCode: string | null }> {
  // Relationship fields must be fetched with depth >= 1; unpopulated ids carry no slug.
  return (services ?? [])
    .filter((s): s is Populated<typeof s> => typeof s === 'object' && s !== null)
    .map((s) => ({ slug: s.slug, name: s.name, shortCode: s.shortCode ?? null }))
}

function newestFirst<T extends { createdAt: string }>(updates: T[] | null | undefined): T[] {
  return [...(updates ?? [])].reverse()
}

export function serializeIncident(doc: Incident): PublicIncident {
  const shortId = doc.shortId ?? ''
  return {
    shortId,
    title: doc.title,
    status: doc.status,
    url: `${getServerUrl()}/i/${shortId}`,
    affectedServices: serviceRefs(doc.affectedServices),
    updates: newestFirst(doc.updates).map((u) => ({
      status: u.status,
      message: u.message,
      createdAt: u.createdAt,
    })),
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
    resolvedAt: doc.resolvedAt ?? null,
  }
}

export function serializeMaintenance(doc: Maintenance): PublicMaintenance {
  const shortId = doc.shortId ?? ''
  return {
    shortId,
    title: doc.title,
    status: doc.status,
    url: `${getServerUrl()}/m/${shortId}`,
    descriptionHtml: lexicalToHtml(doc.description),
    descriptionText: lexicalToText(doc.description),
    scheduledStartAt: doc.scheduledStartAt,
    scheduledEndAt: doc.scheduledEndAt ?? null,
    duration: doc.duration ?? null,
    affectedServices: serviceRefs(doc.affectedServices),
    updates: newestFirst(doc.updates).map((u) => ({
      status: u.status,
      message: u.message,
      createdAt: u.createdAt,
    })),
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
    completedAt: doc.completedAt ?? null,
    cancelledAt: doc.cancelledAt ?? null,
  }
}

function serviceBase(doc: Service, inMaintenance: boolean): Omit<PublicService, 'group'> {
  return {
    slug: doc.slug,
    name: doc.name,
    shortCode: doc.shortCode ?? null,
    description: doc.description ?? null,
    status: doc.status,
    maintenance: inMaintenance,
    updatedAt: doc.updatedAt,
  }
}

export function serializeService(doc: Service, inMaintenance: boolean): PublicService {
  const group = typeof doc.group === 'object' && doc.group !== null ? doc.group : null
  return {
    ...serviceBase(doc, inMaintenance),
    group: { slug: group?.slug ?? '', name: group?.name ?? '' },
  }
}

function membersOf(group: ServiceGroup, services: Service[]): Service[] {
  return services.filter((s) => {
    const sg = s.group
    return typeof sg === 'object' && sg !== null ? sg.id === group.id : sg === group.id
  })
}

/** Gruppen für `GET /groups`: wie auf der Seite nur Gruppen mit mindestens einem angezeigten Dienst. */
export function serializeGroupList(groups: ServiceGroup[], services: Service[]): PublicGroup[] {
  return groups
    .map((group) => {
      const members = membersOf(group, services)
      return {
        slug: group.slug,
        name: group.name,
        description: group.description ?? null,
        icon: group.icon ?? DEFAULT_GROUP_ICON,
        status: computeOverallStatus(members, {}),
        serviceCount: members.length,
      }
    })
    .filter((group) => group.serviceCount > 0)
}

export function serializeServiceGroups(
  groups: ServiceGroup[],
  services: Service[],
  maintenanceServiceIds: Set<string>,
): PublicServiceGroup[] {
  return groups
    .map((group) => {
      const members = membersOf(group, services)
      return {
        slug: group.slug,
        name: group.name,
        description: group.description ?? null,
        icon: group.icon ?? DEFAULT_GROUP_ICON,
        status: computeOverallStatus(members, {}),
        services: members.map((member) => serviceBase(member, maintenanceServiceIds.has(String(member.id)))),
      }
    })
    .filter((group) => group.services.length > 0)
}

/** Prozentwert wie auf der Seite (`formatAvailability`): auf zwei Stellen abgerundet, 99,996 wird nicht 100. */
export function floorAvailability(value: number | null): number | null {
  return value === null ? null : Math.floor(value * 100) / 100
}

/**
 * Verfügbarkeit für `GET /availability` aus dem Lagebild der Startseite (kein zweiter Rechenweg).
 * Das Lagebild kennt Gruppen und Dienste nur mit Kennung, die Schnittstelle nennt den slug.
 */
export function serializeAvailability(
  lagebild: Pick<LagebildData, 'groups' | 'periodDays'>,
  computedAt: number,
  groups: ServiceGroup[],
  services: Service[],
): PublicAvailability {
  const groupSlugs = new Map(groups.map((group) => [String(group.id), group.slug]))
  const serviceSlugs = new Map(services.map((service) => [String(service.id), service.slug]))
  return {
    periodDays: lagebild.periodDays,
    computedAt: new Date(computedAt).toISOString(),
    groups: lagebild.groups.flatMap((group) => {
      const slug = groupSlugs.get(group.id)
      if (slug === undefined) return []
      return [
        {
          slug,
          name: group.name,
          availability: floorAvailability(group.availability),
          services: group.services.flatMap((service) => {
            const serviceSlug = serviceSlugs.get(service.id)
            return serviceSlug === undefined
              ? []
              : [{ slug: serviceSlug, name: service.name, availability: floorAvailability(service.availability) }]
          }),
        },
      ]
    }),
  }
}
