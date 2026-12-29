import { NextRequest, NextResponse } from 'next/server'
import { getPayload } from 'payload'
import config from '@payload-config'
import { requireAdminAccess } from '@/lib/route-auth'
import { releaseShortCode } from '@/lib/short-code-store'
import { ta } from '@/lib/i18n/admin'

/** Gibt ein gesperrtes Kürzel frei, nur Admin (Issue #421). Körper: `{ code, confirmation }`. */
export async function POST(request: NextRequest) {
  try {
    const payload = await getPayload({ config })
    const auth = await requireAdminAccess(payload, request.headers)
    if (!auth.ok) return NextResponse.json({ error: auth.message }, { status: auth.status })

    const body = (await request.json().catch(() => null)) as { code?: unknown; confirmation?: unknown } | null
    const result = await releaseShortCode(payload, auth.user, String(body?.code ?? ''), String(body?.confirmation ?? ''))
    return result.ok ? NextResponse.json({ ok: true }) : NextResponse.json({ error: result.message }, { status: result.status })
  } catch (error) {
    console.error('[short-codes/release] failed:', error)
    return NextResponse.json({ error: ta('Unknown error') }, { status: 500 })
  }
}
