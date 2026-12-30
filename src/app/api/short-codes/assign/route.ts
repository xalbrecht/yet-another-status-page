import { NextRequest, NextResponse } from 'next/server'
import { getPayload } from 'payload'
import config from '@payload-config'
import { requireRight } from '@/lib/route-auth'
import { assignShortCode } from '@/lib/short-code-store'
import { ta } from '@/lib/i18n/admin'

/** Vergibt, ändert oder leert das Kürzel eines Dienstes (Issue #421). Körper: `{ serviceId, code }`, `code: null` leert. */
export async function POST(request: NextRequest) {
  try {
    const payload = await getPayload({ config })
    const auth = await requireRight(payload, request.headers, 'services.shortcode.write')
    if (!auth.ok) return NextResponse.json({ error: auth.message }, { status: auth.status })

    const body = (await request.json().catch(() => null)) as { serviceId?: unknown; code?: unknown } | null
    const serviceId = Number(body?.serviceId)
    if (!Number.isSafeInteger(serviceId) || serviceId < 1 || (body?.code !== null && typeof body?.code !== 'string')) {
      return NextResponse.json({ error: ta('Invalid request') }, { status: 400 })
    }
    const result = await assignShortCode(payload, auth.user, serviceId, body.code)
    return result.ok ? NextResponse.json({ ok: true }) : NextResponse.json({ error: result.message }, { status: result.status })
  } catch (error) {
    console.error('[short-codes/assign] failed:', error)
    return NextResponse.json({ error: ta('Unknown error') }, { status: 500 })
  }
}
