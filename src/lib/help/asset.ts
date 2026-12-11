const TYPES: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  svg: 'image/svg+xml',
}

/** Inhaltstyp einer Datei des Hilfeordners, nur für Bilder. Alles andere (HTML, Skripte, Texte) ergibt `null` und wird nie ausgeliefert. */
export function assetContentType(file: string): string | null {
  const name = file.slice(file.lastIndexOf('/') + 1)
  const match = /^[^.].*\.([A-Za-z]+)$/.exec(name)
  return match ? (TYPES[match[1].toLowerCase()] ?? null) : null
}

/** Antwortkopf der Bildroute. Die Sandbox verhindert, dass ein SVG der Hilfe Skripte der eigenen Herkunft ausführt. */
export function assetHeaders(type: string, audience: 'public' | 'admin'): Record<string, string> {
  return {
    'Content-Type': type,
    'Content-Disposition': 'inline',
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox",
    'Cache-Control': audience === 'admin' ? 'private, no-store' : 'public, max-age=300',
  }
}
