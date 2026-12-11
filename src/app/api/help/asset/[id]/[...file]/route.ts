import { NextResponse } from 'next/server'
import { getPayload } from 'payload'
import { headers } from 'next/headers'
import config from '@payload-config'
import { getTranslators } from '@/lib/i18n/server'
import { loadAsset } from '@/lib/help/serve'
import { loadHelpIndex } from '@/lib/help/store'
import { viewerFromHeaders } from '@/lib/help/viewer'

export const dynamic = 'force-dynamic'

const notFound = () => new NextResponse('Not found', { status: 404 })

/**
 * Bild einer Hilfeseite (Issue #366). Der Server prüft, ob der Betrachter die Seite sehen darf und ob ihr Text das Bild einbindet,
 * und liefert dann die Datei. Unbekannte Seite, fehlendes Recht, nicht eingebundenes Bild, fehlende Datei und fremde Endung
 * ergeben dieselbe Antwort 404.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string; file: string[] }> }) {
  const { id, file } = await params
  const payload = await getPayload({ config })
  const viewer = await viewerFromHeaders(payload, await headers())
  const index = await loadHelpIndex(getTranslators().lang)
  const asset = await loadAsset(index, id, file.join('/'), viewer)
  return asset ? new NextResponse(asset.body, { headers: asset.headers }) : notFound()
}
