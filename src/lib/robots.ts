type IndexingSetting = { searchIndexing?: boolean | null }

/** Suchmaschinen dürfen die Seite aufnehmen, außer der Haken unter Einstellungen → SEO ist aus (#437). */
export const indexingAllowed = (settings: IndexingSetting) => settings.searchIndexing !== false

/** Für Antworten ohne Platz für eine Meta-Angabe (Feed, Kalender). */
export const robotsHeaders = (settings: IndexingSetting): Record<string, string> =>
  indexingAllowed(settings) ? {} : { 'X-Robots-Tag': 'noindex, nofollow' }
