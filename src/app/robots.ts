import type { MetadataRoute } from 'next'

/**
 * Das Abrufen bleibt auch bei abgeschalteter Indexierung erlaubt (#437): Eine Suchmaschine muss die Seite lesen,
 * um ihr `noindex` zu sehen und vorhandene Treffer zu entfernen.
 * Logo, Favicon und Bilder der Hilfe liegen unter `/api` und sind ausgenommen, die längere Regel gewinnt.
 */
export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: '*', allow: ['/', '/api/media/file/', '/api/help/asset/'], disallow: ['/admin', '/api'] } }
}
