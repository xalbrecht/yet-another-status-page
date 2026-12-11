import { RIGHTS, type Right } from '@/lib/rights'

/** Eine Seite der Hilfe laut Inhaltsliste `index.json` (Issue #366). */
export type HelpPageMeta = {
  id: string
  file: string
  title: string
  audience: 'public' | 'admin'
  /** Nur bei `admin`: Recht aus dem Katalog, das ein Konto für die Seite braucht. Ohne Recht genügt eine Rolle. */
  right?: Right
  kind: 'page' | 'faq'
}

export type ParsedManifest = { pages: HelpPageMeta[]; warnings: string[] }

const ID = /^[a-z0-9][a-z0-9-]{0,63}$/
const SEGMENT = /^[A-Za-z0-9][A-Za-z0-9._-]*$/

const isRecord = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value)

/** Dateiname relativ zum Sprachordner: Unterordner mit `/` erlaubt, nie `..`, nie absolut, nie `\`. */
function validFile(file: unknown): file is string {
  if (typeof file !== 'string' || file === '') return false
  return file.split('/').every((segment) => SEGMENT.test(segment) && segment !== '..' && !segment.startsWith('..'))
}

/**
 * Prüft die Inhaltsliste des Hilfeordners. Die Datei kommt vom Betreiber, ein Fehler darin darf die Anwendung nie stoppen:
 * Ungültige Einträge entfallen und erscheinen als Warnung (Aufrufer schreibt sie ins Log).
 */
export function parseManifest(raw: unknown): ParsedManifest {
  const warnings: string[] = []
  if (!isRecord(raw) || raw.version !== 1 || !Array.isArray(raw.pages)) {
    return { pages: [], warnings: ['Inhaltsliste ungültig: erwartet {"version": 1, "pages": [...]}'] }
  }
  const pages: HelpPageMeta[] = []
  const seen = new Set<string>()
  raw.pages.forEach((entry, index) => {
    const where = `Eintrag ${index + 1}`
    if (!isRecord(entry)) return void warnings.push(`${where}: kein Objekt, entfällt`)
    const { id, file, title, audience, right, kind } = entry
    if (typeof id !== 'string' || !ID.test(id)) return void warnings.push(`${where}: ungültige Kennung, entfällt`)
    if (seen.has(id)) return void warnings.push(`${where}: Kennung „${id}“ doppelt, entfällt`)
    if (!validFile(file)) return void warnings.push(`${where} („${id}“): ungültiger Dateiname, entfällt`)
    if (typeof title !== 'string' || title.trim() === '') return void warnings.push(`${where} („${id}“): Titel fehlt, entfällt`)
    if (audience !== 'public' && audience !== 'admin') return void warnings.push(`${where} („${id}“): Zielgruppe muss „public“ oder „admin“ sein, entfällt`)
    if (kind !== undefined && kind !== 'page' && kind !== 'faq') return void warnings.push(`${where} („${id}“): Art muss „page“ oder „faq“ sein, entfällt`)
    let pageRight: Right | undefined
    if (right !== undefined) {
      if (audience === 'public') {
        warnings.push(`${where} („${id}“): öffentliche Seite braucht kein Recht, Recht wird ignoriert`)
      } else if (typeof right !== 'string' || !(RIGHTS as readonly string[]).includes(right)) {
        return void warnings.push(`${where} („${id}“): unbekanntes Recht, entfällt`)
      } else {
        pageRight = right as Right
      }
    }
    seen.add(id)
    pages.push({ id, file, title: title.trim(), audience, ...(pageRight ? { right: pageRight } : {}), kind: kind === 'faq' ? 'faq' : 'page' })
  })
  return { pages, warnings }
}
