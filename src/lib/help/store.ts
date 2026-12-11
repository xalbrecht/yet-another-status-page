import { readFile, realpath, stat } from 'node:fs/promises'
import { dirname, join, sep } from 'node:path'
import { can, type RightMatrix } from '@/lib/rights'
import { rolesOf, type RoleUser } from '@/lib/roles'
import { parseManifest, type HelpPageMeta } from './manifest'
import { pageImages, searchEntries } from './render'
import type { SearchEntry } from './search'

/** Wer die Hilfe liest: anonym (öffentliche Statusseite) oder ein angemeldetes Konto mit seiner Rechtematrix (Admin-Bereich). */
export type Viewer = { kind: 'anon' } | { kind: 'user'; user: RoleUser; matrix: RightMatrix }

export type HelpIndex = { language: string; dir: string; pages: HelpPageMeta[] }
export type HelpAudience = 'public' | 'admin'

const FALLBACK_LANGUAGE = 'de'
const LOG = '[help]'

/** Hilfeordner: `HELP_DIR`, sonst `help` im Arbeitsverzeichnis der Anwendung (im Image die Standardhilfe). */
export const helpRoot = (): string => process.env.HELP_DIR || join(process.cwd(), 'help')

/** Liste je Sprachordner im Speicher, neu gelesen, sobald sich der Zeitstempel von `index.json` ändert (kein Neustart nötig). */
const cache = new Map<string, { mtimeMs: number; index: HelpIndex }>()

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

async function readIndex(language: string, dir: string): Promise<{ mtimeMs: number; index: HelpIndex } | null> {
  const file = join(dir, 'index.json')
  let mtimeMs: number
  try {
    mtimeMs = (await stat(file)).mtimeMs
  } catch {
    return null
  }
  const key = `${dir}\0${language}`
  const hit = cache.get(key)
  if (hit && hit.mtimeMs === mtimeMs) return hit
  let raw: unknown = null
  try {
    raw = JSON.parse(await readFile(file, 'utf8'))
  } catch (error) {
    console.warn(`${LOG} ${file} nicht lesbar: ${(error as Error).message}`)
  }
  const { pages, warnings } = parseManifest(raw)
  for (const warning of warnings) console.warn(`${LOG} ${file}: ${warning}`)
  const existing: HelpPageMeta[] = []
  for (const page of pages) {
    if (await realInside(dir, page.file)) existing.push(page)
    else console.warn(`${LOG} ${file}: Seite „${page.id}“ entfällt, Datei „${page.file}“ fehlt oder liegt außerhalb des Ordners`)
  }
  const entry = { mtimeMs, index: { language, dir, pages: existing } }
  cache.set(key, entry)
  return entry
}

/**
 * Lädt die Inhaltsliste der Sprache, fehlt der Sprachordner, die von `de`. Ohne Ordner und bei kaputter Datei ist die Liste leer:
 * Die Hilfe ist eine Zugabe und darf die Anwendung nie stoppen.
 */
export async function loadHelpIndex(language: string, root: string = helpRoot()): Promise<HelpIndex> {
  for (const lang of language === FALLBACK_LANGUAGE ? [language] : [language, FALLBACK_LANGUAGE]) {
    const found = await readIndex(lang, join(root, lang))
    if (found) return found.index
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

/** Text einer Seite, nur wenn sie für den Betrachter sichtbar ist. Unbekannt, unsichtbar und unlesbar ergeben dasselbe `null`. */
export async function readPage(
  index: HelpIndex,
  id: string,
  audience: HelpAudience,
  viewer: Viewer,
): Promise<{ meta: HelpPageMeta; markdown: string } | null> {
  const meta = visiblePages(index, audience, viewer).find((page) => page.id === id)
  if (!meta) return null
  const path = await realInside(index.dir, meta.file)
  if (!path) return null
  try {
    return { meta, markdown: await readFile(path, 'utf8') }
  } catch {
    return null
  }
}

/** Echter Pfad eines Bildes im Ordner der Seite, sonst `null` (`..`, absolute Pfade, Symlinks nach außen, fehlende Datei). */
export async function resolveAsset(index: HelpIndex, meta: HelpPageMeta, file: string): Promise<string | null> {
  if (file === '' || file.includes('\0') || file.startsWith('/') || file.includes('\\')) return null
  return realInside(dirname(join(index.dir, meta.file)), file)
}

/**
 * Suchliste für den Browser: Kennung, Titel und Klartext der Seiten, die der Betrachter sehen darf. Für die Admin-Hilfe ohne Konto
 * mit Rolle ergibt sie `null` (die Route antwortet dann 401), damit niemand erfährt, ob es Admin-Seiten gibt.
 */
export async function buildSearchIndex(index: HelpIndex, audience: HelpAudience, viewer: Viewer): Promise<SearchEntry[] | null> {
  if (audience === 'admin' && (viewer.kind !== 'user' || rolesOf(viewer.user).length === 0)) return null
  const pages = await Promise.all(visiblePages(index, audience, viewer).map((meta) => readPage(index, meta.id, audience, viewer)))
  return searchEntries(pages.filter((page): page is NonNullable<typeof page> => page !== null))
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
