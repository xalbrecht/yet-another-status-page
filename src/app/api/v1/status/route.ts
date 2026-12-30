import { getSettings, getStatusMessage } from '@/lib/payload'
import { computeOverallStatus } from '@/core/status'
import { findIncidents, findMaintenanceServiceIds, findMaintenances, findServicesAndGroups } from '@/delivery/api/v1/queries'
import { serializeIncident, serializeMaintenance, serializeServiceGroups } from '@/delivery/api/v1/serializers'
import { handle, json, parseQuery, ProblemError } from '@/delivery/api/v1/respond'
import { serviceFilterQuerySchema, type PublicStatus } from '@/delivery/api/v1/schemas'
import { filterServices, hasServiceFilter } from '@/delivery/api/v1/service-filter'

export const dynamic = 'force-dynamic'
export { OPTIONS } from '@/delivery/api/v1/respond'

export const GET = handle(async (request) => {
  const filter = parseQuery(request, serviceFilterQuerySchema)
  const [settings, statusMessage, { groups, services: allServices }, maintenanceServiceIds] = await Promise.all([
    getSettings(),
    getStatusMessage(),
    findServicesAndGroups(),
    findMaintenanceServiceIds(),
  ])

  // Bei einer Suche (Issue #421) zählen nur die gefundenen Dienste. Kein Treffer ist ein Fehler, sonst sähe ein
  // Tippfehler wie „in Betrieb“ aus.
  const filtered = hasServiceFilter(filter)
  const services = filtered ? filterServices(allServices, filter) : allServices
  if (filtered && services.length === 0) throw new ProblemError(404, 'Not Found', 'No service matches the query')
  const serviceIds = filtered ? services.map((service) => service.id) : undefined
  const [incidents, maintenances] = await Promise.all([
    findIncidents({ status: 'active', page: 1, limit: 50 }, serviceIds),
    findMaintenances({ status: 'active', page: 1, limit: 50 }, serviceIds),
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
