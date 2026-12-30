import { NextRequest, NextResponse } from 'next/server'
import { getPayload, type Where } from 'payload'
import config from '@payload-config'
import { requireRight } from '@/lib/route-auth'
import { mayEditShortCode } from '@/lib/short-code-store'
import { ROLE_ADMIN, hasRole, type RoleUser } from '@/lib/roles'
import { ta } from '@/lib/i18n/admin'

/**
 * Verlauf der Kürzel, neueste zuerst (Issue #421). `?service=<id>` mit dem Recht für diesen Dienst, `?code=<Kürzel>` nur Admin.
 * Die Zeilen nennen Personen, deshalb gibt es ohne Recht nichts.
 */
export async function GET(request: NextRequest) {
  try {
    const payload = await getPayload({ config })
    const auth = await requireRight(payload, request.headers, 'services.shortcode.write')
    if (!auth.ok) return NextResponse.json({ error: auth.message }, { status: auth.status })
    const refused = () => NextResponse.json({ error: ta('You do not have permission for this action') }, { status: 403 })

    const params = request.nextUrl.searchParams
    const code = params.get('code')
    const serviceId = Number(params.get('service'))
    let where: Where
    if (code !== null) {
      if (auth.user && !hasRole(auth.user as RoleUser, ROLE_ADMIN)) return refused()
      where = { code: { equals: code } }
    } else if (Number.isSafeInteger(serviceId) && serviceId > 0) {
      const service = await payload.findByID({ collection: 'services', id: serviceId, depth: 0, overrideAccess: true, disableErrors: true })
      if (!service) return NextResponse.json({ error: ta('Service not found') }, { status: 404 })
      const groupId = typeof service.group === 'object' ? service.group.id : service.group
      if (!(await mayEditShortCode({ payload }, auth.user, groupId))) return refused()
      where = { service: { equals: serviceId } }
    } else {
      return NextResponse.json({ error: ta('Invalid request') }, { status: 400 })
    }

    const { docs } = await payload.find({ collection: 'short-code-entries', where, sort: '-id', pagination: false, depth: 0, overrideAccess: true })
    return NextResponse.json({
      entries: docs.map((doc) => ({
        id: doc.id,
        code: doc.code,
        action: doc.action,
        serviceId: doc.service ?? null,
        serviceName: doc.serviceName ?? '',
        userName: doc.userName ?? '',
        createdAt: doc.createdAt,
      })),
    })
  } catch (error) {
    console.error('[short-codes/history] failed:', error)
    return NextResponse.json({ error: ta('Unknown error') }, { status: 500 })
  }
}
