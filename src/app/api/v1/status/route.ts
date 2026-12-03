import { getSettings, getStatusMessage } from '@/lib/payload'
import { computeOverallStatus } from '@/lib/status-data'
import { findIncidents, findMaintenanceServiceIds, findMaintenances, findServicesAndGroups } from '@/lib/api/v1/queries'
import { serializeIncident, serializeMaintenance, serializeServiceGroups } from '@/lib/api/v1/serializers'
import { handle, json } from '@/lib/api/v1/respond'
import type { PublicStatus } from '@/lib/api/v1/schemas'

export const dynamic = 'force-dynamic'
export { OPTIONS } from '@/lib/api/v1/respond'

export const GET = handle(async (request) => {
  const [settings, statusMessage, { groups, services }, incidents, maintenances, maintenanceServiceIds] = await Promise.all([
    getSettings(),
    getStatusMessage(),
    findServicesAndGroups(),
    findIncidents({ status: 'active', page: 1, limit: 50 }),
    findMaintenances({ status: 'active', page: 1, limit: 50 }),
    findMaintenanceServiceIds(),
  ])

  const body: PublicStatus = {
    status: computeOverallStatus(services, statusMessage),
    message: statusMessage.customStatusMessage || null,
    siteName: settings.siteName,
    serviceGroups: serializeServiceGroups(groups, services, maintenanceServiceIds),
    activeIncidents: incidents.docs.map(serializeIncident),
    activeMaintenances: maintenances.docs.map(serializeMaintenance),
  }

  return json(request, { data: body })
})
