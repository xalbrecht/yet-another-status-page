import { NextResponse } from 'next/server'
import { getPayload } from 'payload'
import { headers } from 'next/headers'
import config from '@payload-config'
import { getTranslators } from '@/lib/i18n/server'
import { buildSearchIndex, loadHelpIndex, type HelpAudience, type Viewer } from '@/lib/help/store'
import { hasInternalContacts } from '@/lib/help/contacts'
import { contactContext } from '@/lib/help/contacts-load'
import { viewerFromHeaders } from '@/lib/help/viewer'

export const dynamic = 'force-dynamic'

/**
 * Suchliste der Hilfe für die Sofortsuche im Browser (Issue #366): Kennung, Titel und Klartext der Seiten, die der Betrachter sehen darf.
 * `?audience=public` ist offen, `?audience=admin` verlangt ein Konto mit Rolle. Der Server filtert, der Browser bekommt nie mehr.
 */
export async function GET(request: Request) {
  const audience = new URL(request.url).searchParams.get('audience')
  if (audience !== 'public' && audience !== 'admin') return NextResponse.json({ error: 'audience must be public or admin' }, { status: 400 })
  const payload = await getPayload({ config })
  const { lang, t } = getTranslators()
  const contacts = contactContext(await payload.findGlobal({ slug: 'settings', depth: 0 }), t)
  // Die öffentliche Liste braucht nur dann ein Konto, wenn es interne Kontakte gibt: Sonst entfällt die Anmeldeprüfung.
  const viewer: Viewer = audience === 'public' && !hasInternalContacts(contacts) ? { kind: 'anon' } : await viewerFromHeaders(payload, await headers())
  const index = await loadHelpIndex(lang)
  const entries = await buildSearchIndex(index, audience as HelpAudience, viewer, contacts)
  if (!entries) return NextResponse.json({ error: 'Authentication required' }, { status: 401 })
  return NextResponse.json({ entries }, { headers: { 'Cache-Control': 'private, no-store' } })
}
