import { posix } from 'node:path'
import MarkdownIt from 'markdown-it'
import { newLegendToken, placeLegendToken, removeLegend } from './legend'
import type { HelpPageMeta } from './manifest'
import type { SearchEntry } from './search'

/** Schema am Anfang eines Ziels (`javascript:`, `https:` …). Ohne Schema und ohne `//` ist das Ziel relativ. */
const SCHEME = /^[a-z][a-z0-9+.-]*:/i
const isRelative = (url: string): boolean => !SCHEME.test(url) && !url.startsWith('//')

/** Erlaubte Linkziele: https, mailto, Anker und relative Ziele. Alles andere bleibt Text. */
const linkAllowed = (url: string): boolean => /^(https:|mailto:|#)/i.test(url) || isRelative(url)

const decode = (value: string): string => {
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}

/**
 * Pfad eines relativen Bildes im Ordner der Seite: dekodiert, `.` und `..` aufgelöst (der Browser tut das mit der Bildadresse ebenso),
 * ohne `./` am Anfang. `null`, wenn der Pfad aus dem Ordner herausführt, absolut ist oder einen Rückwärtsschrägstrich oder Steuerzeichen enthält.
 */
function imagePath(src: string): string | null {
  const path = decode(src)
  if (path.startsWith('/') || path.includes('\\') || path.includes('\0')) return null
  const normal = posix.normalize(path)
  return normal === '.' || normal === '..' || normal.startsWith('../') ? null : normal
}

/** Verweise zwischen Kapiteln: Datei der aktuellen Seite und Adresse je Seitendatei (`null`, wenn der Leser die Seite nicht sehen darf). */
export type ChapterLinks = { file: string; hrefFor: (file: string) => string | null }

/** Baut `ChapterLinks` aus den Seiten, die der Leser sehen darf. `base` ist der Pfad der Hilfe (`/help` oder `/admin/help`). */
export function chapterLinks(pages: Array<{ id: string; file: string }>, currentFile: string, base: string): ChapterLinks {
  const hrefs = new Map(pages.map((page) => [page.file, `${base}/${encodeURIComponent(page.id)}`]))
  return { file: currentFile, hrefFor: (file) => hrefs.get(file) ?? null }
}

/** Ziel einer Datei relativ zur Seite auflösen (`./`, `../`). Außerhalb des Hilfeordners ergibt `null`. */
function resolveFile(from: string, target: string): string | null {
  const parts = from.split('/').slice(0, -1)
  for (const segment of target.split('/')) {
    if (segment === '' || segment === '.') continue
    if (segment === '..') {
      if (parts.length === 0) return null
      parts.pop()
    } else parts.push(segment)
  }
  return parts.join('/')
}

/** Kennung einer Überschrift (wie auf GitHub: klein, Buchstaben und Ziffern, Leerzeichen als `-`). Leer, wenn nichts übrig bleibt. */
const headingSlug = (text: string): string =>
  text.toLowerCase().trim().replace(/[^\p{L}\p{N}\s_-]/gu, '').replace(/\s+/g, '-')

/**
 * Wandelt Markdown der Hilfe in HTML. Der Text kommt vom Betreiber und wird öffentlich ausgeliefert: rohes HTML ist aus, Links
 * und Bilder folgen einer Positivliste. Bilder müssen relativ sein und laufen über `assetUrl` (rechtegeprüfte Route).
 * Mit `links` werden relative Ziele auf `*.md` zur Adresse der Seite, ohne sichtbare Zielseite bleibt nur der Text. Mit `anchors`
 * (Vorgabe) bekommen Überschriften eine `id`, damit `seite.md#abschnitt` trifft.
 */
export function renderMarkdown(md: string, options: { assetUrl: (file: string) => string; links?: ChapterLinks; anchors?: boolean }): string {
  const parser = new MarkdownIt({ html: false, linkify: false, breaks: false })
  parser.validateLink = linkAllowed
  parser.renderer.rules.image = (tokens, index) => {
    const token = tokens[index]
    const src = String(token.attrGet('src') ?? '')
    if (!isRelative(src)) return ''
    const file = imagePath(src)
    if (file === null) return ''
    return `<img src="${parser.utils.escapeHtml(options.assetUrl(file))}" alt="${parser.utils.escapeHtml(token.content)}" loading="lazy">`
  }
  const defaultLinkOpen = parser.renderer.rules.link_open ?? ((tokens, index, opts, _env, self) => self.renderToken(tokens, index, opts))
  parser.renderer.rules.link_open = (tokens, index, opts, env, self) => {
    if (tokens[index].meta?.drop) return ''
    const href = String(tokens[index].attrGet('href') ?? '')
    if (/^https:/i.test(href)) {
      tokens[index].attrSet('target', '_blank')
      tokens[index].attrSet('rel', 'noopener noreferrer')
    }
    return defaultLinkOpen(tokens, index, opts, env, self)
  }
  parser.renderer.rules.link_close = (tokens, index, opts, _env, self) => (tokens[index].meta?.drop ? '' : self.renderToken(tokens, index, opts))
  parser.core.ruler.push('help_chapter_links', (state) => {
    const links = options.links
    if (!links) return
    for (const block of state.tokens) {
      let open: Token | null = null
      for (const child of block.children ?? []) {
        if (child.type === 'link_open') {
          open = child
          const href = String(child.attrGet('href') ?? '')
          const parts = /^([^#?]*)(?:\?[^#]*)?(#.*)?$/.exec(href)
          const path = parts ? decode(parts[1]) : ''
          if (!isRelative(href) || href.startsWith('#') || href.startsWith('/') || !/\.md$/i.test(path)) continue
          const target = resolveFile(links.file, path)
          const resolved = target === null ? null : links.hrefFor(target)
          if (resolved === null) child.meta = { drop: true }
          else child.attrSet('href', resolved + (parts?.[2] ?? ''))
        } else if (child.type === 'link_close' && open) {
          if (open.meta?.drop) child.meta = { drop: true }
          open = null
        }
      }
    }
  })
  if (options.anchors !== false) {
    parser.core.ruler.push('help_heading_ids', (state) => {
      const used = new Set(['help-search'])
      state.tokens.forEach((token, index) => {
        if (token.type !== 'heading_open') return
        const base = headingSlug(inlineText(state.tokens[index + 1]?.children ?? null))
        if (base === '') return
        let id = base
        for (let n = 1; used.has(id); n += 1) id = `${base}-${n}`
        used.add(id)
        token.attrSet('id', id)
      })
    })
  }
  return parser.render(md)
}

type RenderOptions = Parameters<typeof renderMarkdown>[1]

/**
 * Wie `renderMarkdown`, geteilt an jeder Markierung `<!-- legende -->` (Issue #389): Zwischen zwei Teilen zeichnet die Seite die Legende.
 * Der Text wird einmal gerendert, damit Überschriften-Kennungen und Kapitelverweise für die ganze Seite gelten. Ohne Markierung ein Teil.
 */
export function renderMarkdownParts(md: string, options: RenderOptions): string[] {
  const token = newLegendToken(md)
  const html = renderMarkdown(placeLegendToken(md, token), options)
  // Nur am Absatz mit dem Platzhalter trennen, der Rest des HTML bleibt, wie renderMarkdown ihn geprüft hat
  return html.split(`<p>${token}</p>\n`)
}

/** Relative Bilder, die der Text einbindet (ohne `./`, dekodiert). Nur diese Dateien darf die Bildroute für die Seite ausliefern. */
export function pageImages(md: string): string[] {
  const found = new Set<string>()
  const walk = (tokens: ReturnType<InstanceType<typeof MarkdownIt>['parse']>) => {
    for (const token of tokens) {
      if (token.type === 'image') {
        const src = String(token.attrGet('src') ?? '')
        const file = isRelative(src) ? imagePath(src) : null
        if (file !== null) found.add(file)
      }
      if (token.children) walk(token.children)
    }
  }
  walk(new MarkdownIt({ html: false }).parse(md, {}))
  return [...found]
}

type Token = ReturnType<InstanceType<typeof MarkdownIt>['parse']>[number]

/** Text einer Inline-Zeile ohne Auszeichnung: Texte, Code, Linktexte und Alternativtexte von Bildern. */
function inlineText(children: Token[] | null): string {
  const parts: string[] = []
  for (const child of children ?? []) {
    if (child.type === 'text' || child.type === 'code_inline') parts.push(child.content)
    else if (child.type === 'softbreak' || child.type === 'hardbreak') parts.push(' ')
    else if (child.type === 'image') parts.push(child.content)
  }
  return parts.join('').replace(/\s+/g, ' ').trim()
}

/**
 * Zerlegt eine FAQ-Datei an den Überschriften der Ebene 2 auf oberster Ebene, so wie der Renderer sie liest: `##` mit bis zu drei
 * Leerzeichen Einrückung und Setext-Überschriften (Zeile mit `---` darunter). Codeblöcke, Listen und Zitate zählen nicht.
 */
function parseFaq(md: string): { intro: string; items: Array<{ question: string; answerMd: string }> } {
  const lines = md.split(/\r?\n/)
  const tokens = new MarkdownIt({ html: false }).parse(md, {})
  const heads: Array<{ question: string; start: number; end: number }> = []
  tokens.forEach((token, index) => {
    if (token.type !== 'heading_open' || token.tag !== 'h2' || token.level !== 0 || !token.map) return
    heads.push({ question: inlineText(tokens[index + 1]?.children ?? null), start: token.map[0], end: token.map[1] })
  })
  const slice = (from: number, to: number) => lines.slice(from, to).join('\n').trim()
  return {
    intro: slice(0, heads[0]?.start ?? lines.length),
    items: heads.map((head, index) => ({ question: head.question, answerMd: slice(head.end, heads[index + 1]?.start ?? lines.length) })),
  }
}

/** Fragen und Antworten einer FAQ-Datei: jede Überschrift der Ebene 2 ist eine Frage, der Text bis zur nächsten die Antwort. */
export const splitFaq = (md: string): Array<{ question: string; answerMd: string }> => parseFaq(md).items

/** Text vor der ersten Frage einer FAQ-Datei (ohne Frage der ganze Text). */
export const faqIntro = (md: string): string => parseFaq(md).intro

/** Text ohne Auszeichnung für die Suche. Linkziele und Bildquellen zählen nicht, Alternativtexte und Linktexte schon. */
export function plainText(md: string): string {
  const parser = new MarkdownIt({ html: false })
  const parts: string[] = []
  for (const token of parser.parse(removeLegend(md), {})) {
    if (token.type === 'fence' || token.type === 'code_block') parts.push(token.content)
    if (token.children) parts.push(inlineText(token.children))
    if (token.type.endsWith('_close')) parts.push(' ')
  }
  return parts.join('').replace(/\s+/g, ' ').trim()
}

/** Eintrag je Seite für die Suchliste: Kennung, Titel und Klartext. */
export const searchEntries = (pages: Array<{ meta: HelpPageMeta; markdown: string }>): SearchEntry[] =>
  pages.map(({ meta, markdown }) => ({ id: meta.id, title: meta.title, text: plainText(markdown) }))

export { matches, type SearchEntry } from './search'
