import type { MetadataRoute } from 'next'

/**
 * Das Abrufen bleibt auch bei abgeschalteter Indexierung erlaubt (#437): Eine Suchmaschine muss die Seite lesen,
 * um ihr `noindex` zu sehen und vorhandene Treffer zu entfernen.
 */
export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: '*', allow: '/', disallow: ['/admin', '/api'] } }
}
