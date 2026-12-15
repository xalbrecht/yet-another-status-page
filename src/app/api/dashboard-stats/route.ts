import { NextResponse } from 'next/server'
import { headers } from 'next/headers'
import { getPayload } from 'payload'
import config from '@payload-config'
import { getIncidentStatus } from '@/collections/Incidents'
import { pendingSubscribersWhere } from '@/lib/subscriber-filter'
import { requireAdminAccess } from '@/lib/route-auth'
import { can, scopeOf } from '@/lib/rights'
import { areasFor } from '@/lib/areas-store'
import { matrixFor } from '@/lib/rights-store'
import type { RoleUser } from '@/lib/roles'

const none = Promise.resolve({ totalDocs: 0 })

/**
 * Ein Konto mit Rolle, aber ohne Bereich hat auf Störungen, Wartungen und Benachrichtigungen kein Leserecht: Payload wirft
 * dann „Forbidden“ (403). Für die Übersicht heißt das „nichts zu zählen“, nicht „Fehler“ (Issue #395). Andere Fehler bleiben Fehler.
 */
async function orEmpty<T>(query: Promise<T>, empty: T): Promise<T> {
  try {
    return await query
  } catch (error) {
    if ((error as { status?: number }).status === 403) return empty
    throw error
  }
}
const noCount = { totalDocs: 0 }
const noDocs = { totalDocs: 0, docs: [] as never[] }

export async function GET() {
  try {
    const payload = await getPayload({ config })
    const auth = await requireAdminAccess(payload, await headers())
    if (!auth.ok) return NextResponse.json({ error: auth.message }, { status: auth.status })
    // Abonnenten zählen nur mit `subscribers.manage`, Benachrichtigungen mit `notifications.manage` (ohne Anmeldung im Testmodus alles)
    const user = auth.user as RoleUser
    const matrix = await matrixFor({ payload })
    const canSubscribers = !user || can(user, 'subscribers.manage', matrix)
    const canNotify = !user || can(user, 'notifications.manage', matrix)
    // Störungen, Wartungen und Entwürfe zählen mit den Leserechten des Kontos, wie die Listen dahinter: ServiceDesk und
    // Produktmanager mit Gruppenliste zählen nur Meldungen ihrer Dienstgruppen (Issue #286). Ohne Anmeldung (Testmodus) zählt alles.
    const asUser = user ? { user, overrideAccess: false } : {}
    // Konto mit Gruppenliste (ServiceDesk, Produktmanager): Neben der Zahl des Bereichs steht die Gesamtzahl über alle Gruppen
    const scoped = Boolean(user) && scopeOf(user, 'incidents.read', matrix, await areasFor({ payload })) !== 'all'

    // Fetch all stats in parallel
    const [
      pendingNotifications,
      scheduledNotifications,
      emailSubscribers,
      smsSubscribers,
      pendingSubscribers,
      allIncidents,
      upcomingMaintenances,
    ] = await Promise.all([
      // Draft notifications
      canNotify ? orEmpty(payload.count({
        collection: 'notifications',
        where: { status: { equals: 'draft' } },
        ...asUser,
      }), noCount) : none,
      // Scheduled notifications
      canNotify ? orEmpty(payload.count({
        collection: 'notifications',
        where: { status: { equals: 'scheduled' } },
        ...asUser,
      }), noCount) : none,
      // Email subscribers (active only)
      canSubscribers ? payload.count({
        collection: 'subscribers',
        where: {
          and: [
            { type: { equals: 'email' } },
            { active: { equals: true } },
          ],
        },
      }) : none,
      // SMS subscribers (active only)
      canSubscribers ? payload.count({
        collection: 'subscribers',
        where: {
          and: [
            { type: { equals: 'sms' } },
            { active: { equals: true } },
          ],
        },
      }) : none,
      // Subscribers waiting for approval (email also: address confirmation)
      canSubscribers ? payload.count({
        collection: 'subscribers',
        where: pendingSubscribersWhere(),
      }) : none,
      // Fetch all incidents to compute active count
      // (Incidents don't have a top-level status field - it's derived from updates)
      orEmpty(payload.find({
        collection: 'incidents',
        limit: 0, // We only need docs for filtering, not pagination
        ...asUser,
      }), noDocs as never),
      // Upcoming maintenances
      orEmpty(payload.count({
        collection: 'maintenances',
        where: {
          or: [
            { status: { equals: 'upcoming' } },
            { status: { equals: 'in_progress' } },
          ],
        },
        ...asUser,
      }), noCount),
    ])

    // Count active incidents (status derived from last update, not 'resolved')
    const countActive = (docs: typeof allIncidents.docs) =>
      docs.filter((incident) => getIncidentStatus(incident.updates as Array<{ status?: string }> | undefined) !== 'resolved').length
    const activeIncidentsCount = countActive(allIncidents.docs)

    // Gesamtzahlen über alle Gruppen (ohne Rechte des Kontos): nur für Konten mit Gruppenliste, sonst gleich der eigenen Zahl.
    // Es sind reine Mengen, keine Inhalte.
    const everything = scoped
      ? await Promise.all([
          payload.find({ collection: 'incidents', limit: 0, depth: 0 }),
          payload.count({ collection: 'maintenances', where: { or: [{ status: { equals: 'upcoming' } }, { status: { equals: 'in_progress' } }] } }),
          canNotify ? payload.count({ collection: 'notifications', where: { status: { equals: 'draft' } } }) : none,
          canNotify ? payload.count({ collection: 'notifications', where: { status: { equals: 'scheduled' } } }) : none,
        ])
      : null

    return NextResponse.json({
      pendingNotifications: pendingNotifications.totalDocs,
      scheduledNotifications: scheduledNotifications.totalDocs,
      emailSubscribers: emailSubscribers.totalDocs,
      smsSubscribers: smsSubscribers.totalDocs,
      pendingSubscribers: pendingSubscribers.totalDocs,
      activeIncidents: activeIncidentsCount,
      upcomingMaintenances: upcomingMaintenances.totalDocs,
      scoped,
      activeIncidentsTotal: everything ? countActive(everything[0].docs) : activeIncidentsCount,
      upcomingMaintenancesTotal: everything ? everything[1].totalDocs : upcomingMaintenances.totalDocs,
      pendingNotificationsTotal: everything ? everything[2].totalDocs : pendingNotifications.totalDocs,
      scheduledNotificationsTotal: everything ? everything[3].totalDocs : scheduledNotifications.totalDocs,
    })
  } catch (error) {
    console.error('Dashboard stats error:', error)
    return NextResponse.json(
      { error: 'Failed to fetch dashboard stats' },
      { status: 500 }
    )
  }
}
