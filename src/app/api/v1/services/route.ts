import { findMaintenanceServiceIds, findServicesAndGroups } from '@/delivery/api/v1/queries'
import { serializeService } from '@/delivery/api/v1/serializers'
import { handle, json, parseQuery } from '@/delivery/api/v1/respond'
import { serviceFilterQuerySchema } from '@/delivery/api/v1/schemas'
import { filterServices } from '@/delivery/api/v1/service-filter'

export const dynamic = 'force-dynamic'
export { OPTIONS } from '@/delivery/api/v1/respond'

export const GET = handle(async (request) => {
  const filter = parseQuery(request, serviceFilterQuerySchema)
  const [{ services }, maintenanceServiceIds] = await Promise.all([findServicesAndGroups(), findMaintenanceServiceIds()])
  return json(request, { data: filterServices(services, filter).map((service) => serializeService(service, maintenanceServiceIds.has(String(service.id)))) })
})
