/** Suche der Hilfe ohne Abhängigkeiten, damit auch Client-Komponenten sie laden können (kein Markdown-Parser im Browser-Bündel). */
export type SearchEntry = { id: string; title: string; text: string }

const fold = (value: string): string => value.normalize('NFC').toLowerCase()

/** Trifft die Anfrage Titel oder Text? Teilstring ohne Beachtung der Schreibweise, nie ein regulärer Ausdruck. Leere Anfrage trifft alles. */
export function matches(entry: { title: string; text: string }, query: string): boolean {
  const needle = fold(query).trim()
  return needle === '' || fold(entry.title).includes(needle) || fold(entry.text).includes(needle)
}
