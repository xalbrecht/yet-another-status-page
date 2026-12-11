import { readFile } from 'node:fs/promises'
import { NextResponse } from 'next/server'
import { getPayload } from 'payload'
import { headers } from 'next/headers'
import config from '@payload-config'
import { getTranslators } from '@/lib/i18n/server'
import { assetContentType } from '@/lib/help/asset'
import { loadHelpIndex, resolveAsset, visiblePages } from '@/lib/help/store'
import { viewerFromHeaders } from '@/lib/help/viewer'

export const dynamic = 'force-dynamic'

const notFound = () => new NextResponse('Not found', { status: 404 })

/**
 * Bild einer Hilfeseite (Issue #366). Der Server prüft zuerst, ob der Betrachter die Seite sehen darf, und liefert dann die Datei
 * aus dem Ordner dieser Seite. Unbekannte Seite, fehlendes Recht, fehlende Datei und fremde Endung ergeben dieselbe Antwort 404.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string; file: string[] }> }) {
  const { id, file } = await params
  const relative = file.join('/')
  const type = assetContentType(relative)
  if (!type) return notFound()
  const payload = await getPayload({ config })
  const viewer = await viewerFromHeaders(payload, await headers())
  const index = await loadHelpIndex(getTranslators().lang)
  const meta = index.pages.find((page) => page.id === id)
  if (!meta || !visiblePages(index, meta.audience, viewer).some((page) => page.id === id)) return notFound()
  const path = await resolveAsset(index, meta, relative)
  if (!path) return notFound()
  try {
    const body = await readFile(path)
    return new NextResponse(new Uint8Array(body), {
      headers: {
        'Content-Type': type,
        'Content-Disposition': 'inline',
        'X-Content-Type-Options': 'nosniff',
        // SVG darf keine Skripte der eigenen Herkunft ausführen
        'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox",
        'Cache-Control': meta.audience === 'admin' ? 'private, no-store' : 'public, max-age=300',
      },
    })
  } catch {
    return notFound()
  }
}
