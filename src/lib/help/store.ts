import { readFile, realpath, stat } from 'node:fs/promises'
import { dirname, join, sep } from 'node:path'
import { can, type RightMatrix } from '@/lib/rights'
import { rolesOf, type RoleUser } from '@/lib/roles'
import { removeLegend } from './legend'
import { contactsMarkdown, expandContacts, hasContactMarker, type ContactContext } from './contacts'
import { parseManifest, type HelpPageMeta } from './manifest'
import { pageImages, plainText } from './render'
import type { SearchEntry } from './search'

/** Wer die Hilfe liest: anonym (öffentliche Statusseite) oder ein angemeldetes Konto mit seiner Rechtematrix (Admin-Bereich). */
export type Viewer = { kind: 'anon' } | { kind: 'user'; user: RoleUser; matrix: RightMatrix }

export type HelpIndex = { language: string; dir: string; pages: HelpPageMeta[] }
export type HelpAudience = 'public' | 'admin'

const FALLBACK_LANGUAGE = 'de'
const LOG = '[help]'

/** Hilfeordner: `HELP_DIR`, sonst `help` im Arbeitsverzeichnis der Anwendung (im Image die Standardhilfe). */
export const helpRoot = (): string => process.env.HELP_DIR || join(process.cwd(), 'help')

/**
 * Liste je Sprachordner im Speicher. Die Inhaltsliste wird neu gelesen, sobald sich ihr Zeitstempel ändert (kein Neustart nötig).
 * Welche Seitendateien es gibt, prüft der Server alle `RECHECK_MS` neu: Wird ein Volume per Kopie aktualisiert, kommt `index.json`
 * oft vor den Seitendateien, und eine zu früh gemeldete fehlende Datei soll nicht bis zum Neustart festhängen.
 */
type CacheEntry = { mtimeMs: number; checkedAt: number; pages: HelpPageMeta[]; index: HelpIndex }
const cache = new Map<string, CacheEntry>()
const RECHECK_MS = 10_000
/** Ordner, für die schon gemeldet wurde, dass keine Hilfe darin liegt (je Ordner eine Zeile im Log, nicht je Anfrage). */
const reported = new Set<string>()

const insideOf = (base: string, path: string): boolean => path === base || path.startsWith(base + sep)

/** Echter Pfad der Datei, wenn sie innerhalb von `base` liegt (Symlinks aufgelöst), sonst `null`. */
async function realInside(base: string, relative: string): Promise<string | null> {
  try {
    const [realBase, real] = await Promise.all([realpath(base), realpath(join(base, relative))])
    return insideOf(realBase, real) ? real : null
  } catch {
    return null
  }
}

async function readIndex(language: string, dir: string, now: number): Promise<HelpIndex | null> {
  const file = join(dir, 'index.json')
  let mtimeMs: number
  try {
    mtimeMs = (await stat(file)).mtimeMs
  } catch {
    return null
  }
  const key = `${dir}\0${language}`
  let entry = cache.get(key)
  if (!entry || entry.mtimeMs !== mtimeMs) {
    let raw: unknown = null
    try {
      raw = JSON.parse(await readFile(file, 'utf8'))
    } catch (error) {
      console.warn(`${LOG} ${file} nicht lesbar: ${(error as Error).message}`)
    }
    const { pages, warnings } = parseManifest(raw)
    for (const warning of warnings) console.warn(`${LOG} ${file}: ${warning}`)
    entry = { mtimeMs, checkedAt: Number.NEGATIVE_INFINITY, pages, index: { language, dir, pages: [] } }
    cache.set(key, entry)
  }
  if (now - entry.checkedAt >= RECHECK_MS) {
    const existing: HelpPageMeta[] = []
    for (const page of entry.pages) {
      if (await realInside(dir, page.file)) existing.push(page)
      else console.warn(`${LOG} ${file}: Seite „${page.id}“ entfällt, Datei „${page.file}“ fehlt oder liegt außerhalb des Ordners`)
    }
    entry.index = { language, dir, pages: existing }
    entry.checkedAt = now
  }
  return entry.index
}

/** Standardhilfe des Images (`help` im Arbeitsverzeichnis), wenn der Ordner des Betreibers keine Hilfe enthält. */
const defaultRoot = (): string => join(process.cwd(), 'help')

/**
 * Lädt die Inhaltsliste der Sprache, fehlt der Sprachordner, die von `de`. Enthält der Ordner des Betreibers (`root`) keine Hilfe,
 * gilt die Standardhilfe (`fallbackRoot`, `null` schaltet das ab), und das Log nennt den Ordner einmal. Auch ohne beides ist die
 * Liste leer statt eines Fehlers: Die Hilfe ist eine Zugabe und darf die Anwendung nie stoppen.
 */
export async function loadHelpIndex(
  language: string,
  root: string = helpRoot(),
  fallbackRoot: string | null = defaultRoot(),
  now: number = Date.now(),
): Promise<HelpIndex> {
  const languages = language === FALLBACK_LANGUAGE ? [language] : [language, FALLBACK_LANGUAGE]
  const roots = fallbackRoot && fallbackRoot !== root ? [root, fallbackRoot] : [root]
  for (const candidate of roots) {
    for (const lang of languages) {
      const found = await readIndex(lang, join(candidate, lang), now)
      if (found) return found
    }
    if (!reported.has(candidate)) {
      reported.add(candidate)
      console.warn(`${LOG} keine Hilfe in „${candidate}“ gefunden (erwartet: <Ordner>/${language}/index.json)${candidate === root && roots.length > 1 ? ', es gilt die Standardhilfe' : ''}`)
    }
  }
  return { language, dir: join(root, language), pages: [] }
}

/** Seiten, die der Betrachter in dieser Zielgruppe sehen darf. Admin-Seiten verlangen ein Konto mit Rolle und, falls angegeben, das Recht. */
export function visiblePages(index: HelpIndex, audience: HelpAudience, viewer: Viewer): HelpPageMeta[] {
  return index.pages.filter((page) => {
    if (page.audience !== audience) return false
    if (audience === 'public') return true
    if (viewer.kind !== 'user' || rolesOf(viewer.user).length === 0) return false
    return page.right ? can(viewer.user, page.right, viewer.matrix) : true
  })
}

/**
 * Text einer Seite, nur wenn sie für den Betrachter sichtbar ist. Unbekannt, unsichtbar und unlesbar ergeben dasselbe `null`.
 * Die Markierung `<!-- kontakte -->` wird durch die Kontakte ersetzt, die der Betrachter sehen darf (Issue #384). Ohne `contacts` und
 * in FAQ-Seiten entfällt sie.
 */
export async function readPage(
  index: HelpIndex,
  id: string,
  audience: HelpAudience,
  viewer: Viewer,
  contacts?: ContactContext,
): Promise<{ meta: HelpPageMeta; markdown: string } | null> {
  const meta = visiblePages(index, audience, viewer).find((page) => page.id === id)
  if (!meta) return null
  const path = await realInside(index.dir, meta.file)
  if (!path) return null
  try {
    const raw = await readFile(path, 'utf8')
    // In FAQ-Seiten entfallen beide Markierungen (Kontakte, Legende): Der Kommentar steht nie als Text auf der Seite
    const markdown = meta.kind === 'faq' ? removeLegend(expandContacts(raw, undefined, viewer)) : expandContacts(raw, contacts, viewer)
    return { meta, markdown }
  } catch {
    return null
  }
}

/** Echter Pfad eines Bildes im Ordner der Seite, sonst `null` (`..`, absolute Pfade, Symlinks nach außen, fehlende Datei). */
export async function resolveAsset(index: HelpIndex, meta: HelpPageMeta, file: string): Promise<string | null> {
  if (file === '' || file.includes('\0') || file.startsWith('/') || file.includes('\\')) return null
  return realInside(dirname(join(index.dir, meta.file)), file)
}

/** Klartext je Seitendatei für die Suchliste. Er wird neu gebaut, sobald sich Zeitstempel oder Größe der Datei ändern. */
const textCache = new Map<string, { mtimeMs: number; size: number; text: string; marker: boolean }>()

/** Klartext der Seite ohne die Markierung der Kontakte, dazu ob die Seite sie enthält. Die Kontakte hängen je Betrachter an, nie im Zwischenspeicher. */
async function searchText(index: HelpIndex, meta: HelpPageMeta): Promise<{ text: string; marker: boolean } | null> {
  const path = await realInside(index.dir, meta.file)
  if (!path) return null
  try {
    const { mtimeMs, size } = await stat(path)
    const cached = textCache.get(path)
    if (cached && cached.mtimeMs === mtimeMs && cached.size === size) return cached
    const markdown = await readFile(path, 'utf8')
    const entry = { mtimeMs, size, text: plainText(expandContacts(markdown, undefined, { kind: 'anon' })), marker: hasContactMarker(markdown) }
    textCache.set(path, entry)
    return entry
  } catch {
    return null
  }
}

/**
 * Suchliste für den Browser: Kennung, Titel und Klartext der Seiten, die der Betrachter sehen darf. Für die Admin-Hilfe ohne Konto
 * mit Rolle ergibt sie `null` (die Route antwortet dann 401), damit niemand erfährt, ob es Admin-Seiten gibt. Die Rechteprüfung läuft
 * bei jedem Aufruf, nur der Klartext der Dateien kommt aus dem Zwischenspeicher.
 */
export async function buildSearchIndex(
  index: HelpIndex,
  audience: HelpAudience,
  viewer: Viewer,
  contacts?: ContactContext,
): Promise<SearchEntry[] | null> {
  if (audience === 'admin' && (viewer.kind !== 'user' || rolesOf(viewer.user).length === 0)) return null
  const entries = await Promise.all(
    visiblePages(index, audience, viewer).map(async (meta) => {
      const found = await searchText(index, meta)
      if (found === null) return null
      const extra = found.marker && contacts && meta.kind !== 'faq' ? plainText(contactsMarkdown(contacts, viewer)) : ''
      return { id: meta.id, title: meta.title, text: extra ? `${found.text} ${extra}` : found.text }
    }),
  )
  return entries.filter((entry): entry is SearchEntry => entry !== null)
}

/**
 * Pfad eines Bildes für eine Seite (Bildroute). Gilt nur, wenn der Betrachter die Seite sehen darf und der Text der Seite das Bild
 * einbindet: Eine Seite im Wurzelordner der Sprache erreicht sonst jedes Bild darunter, auch die der Admin-Seiten.
 */
export async function resolvePageAsset(index: HelpIndex, id: string, file: string, viewer: Viewer): Promise<{ path: string; audience: HelpAudience } | null> {
  const meta = index.pages.find((page) => page.id === id)
  if (!meta) return null
  const page = await readPage(index, id, meta.audience, viewer)
  if (!page || !pageImages(page.markdown).includes(file)) return null
  const path = await resolveAsset(index, meta, file)
  return path ? { path, audience: meta.audience } : null
}
