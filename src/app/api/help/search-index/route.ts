import { NextResponse } from 'next/server'
import { getPayload } from 'payload'
import { headers } from 'next/headers'
import config from '@payload-config'
import { getTranslators } from '@/lib/i18n/server'
import { buildSearchIndex, loadHelpIndex, type HelpAudience, type Viewer } from '@/lib/help/store'
import { viewerFromHeaders } from '@/lib/help/viewer'

export const dynamic = 'force-dynamic'

/**
 * Suchliste der Hilfe für die Sofortsuche im Browser (Issue #366): Kennung, Titel und Klartext der Seiten, die der Betrachter sehen darf.
 * `?audience=public` ist offen, `?audience=admin` verlangt ein Konto mit Rolle. Der Server filtert, der Browser bekommt nie mehr.
 */
export async function GET(request: Request) {
  const audience = new URL(request.url).searchParams.get('audience')
  if (audience !== 'public' && audience !== 'admin') return NextResponse.json({ error: 'audience must be public or admin' }, { status: 400 })
  // Die öffentliche Liste braucht kein Konto: Ohne Anmeldeprüfung spart sie die Datenbankabfrage je Aufruf.
  const viewer: Viewer = audience === 'public' ? { kind: 'anon' } : await viewerFromHeaders(await getPayload({ config }), await headers())
  const index = await loadHelpIndex(getTranslators().lang)
  const entries = await buildSearchIndex(index, audience as HelpAudience, viewer)
  if (!entries) return NextResponse.json({ error: 'Authentication required' }, { status: 401 })
  return NextResponse.json({ entries }, { headers: { 'Cache-Control': 'private, no-store' } })
}
