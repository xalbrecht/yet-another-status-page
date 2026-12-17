import { findServicesAndGroups } from '@/lib/api/v1/queries'
import { serializeGroupList } from '@/lib/api/v1/serializers'
import { handle, json } from '@/lib/api/v1/respond'

export const dynamic = 'force-dynamic'
export { OPTIONS } from '@/lib/api/v1/respond'

export const GET = handle(async (request) => {
  const { groups, services } = await findServicesAndGroups()
  return json(request, { data: serializeGroupList(groups, services) })
})
