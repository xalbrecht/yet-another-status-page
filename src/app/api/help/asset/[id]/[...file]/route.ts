import { readFile } from 'node:fs/promises'
import { NextResponse } from 'next/server'
import { getPayload } from 'payload'
import { headers } from 'next/headers'
import config from '@payload-config'
import { getTranslators } from '@/lib/i18n/server'
import { assetContentType } from '@/lib/help/asset'
import { loadHelpIndex, resolvePageAsset } from '@/lib/help/store'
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
  const relative = file.join('/')
  const type = assetContentType(relative)
  if (!type) return notFound()
  const payload = await getPayload({ config })
  const viewer = await viewerFromHeaders(payload, await headers())
  const index = await loadHelpIndex(getTranslators().lang)
  const asset = await resolvePageAsset(index, id, relative, viewer)
  if (!asset) return notFound()
  try {
    const body = await readFile(asset.path)
    return new NextResponse(new Uint8Array(body), {
      headers: {
        'Content-Type': type,
        'Content-Disposition': 'inline',
        'X-Content-Type-Options': 'nosniff',
        // SVG darf keine Skripte der eigenen Herkunft ausführen
        'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox",
        'Cache-Control': asset.audience === 'admin' ? 'private, no-store' : 'public, max-age=300',
      },
    })
  } catch {
    return notFound()
  }
}
