import MarkdownIt from 'markdown-it'
import type { HelpPageMeta } from './manifest'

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
 * Wandelt Markdown der Hilfe in HTML. Der Text kommt vom Betreiber und wird öffentlich ausgeliefert: rohes HTML ist aus, Links
 * und Bilder folgen einer Positivliste. Bilder müssen relativ sein und laufen über `assetUrl` (rechtegeprüfte Route).
 */
export function renderMarkdown(md: string, options: { assetUrl: (file: string) => string }): string {
  const parser = new MarkdownIt({ html: false, linkify: false, breaks: false })
  parser.validateLink = linkAllowed
  parser.renderer.rules.image = (tokens, index) => {
    const token = tokens[index]
    const src = token.attrGet('src') ?? ''
    if (!isRelative(src)) return ''
    const file = decode(src).replace(/^\.\//, '')
    return `<img src="${parser.utils.escapeHtml(options.assetUrl(file))}" alt="${parser.utils.escapeHtml(token.content)}" loading="lazy">`
  }
  const defaultLinkOpen = parser.renderer.rules.link_open ?? ((tokens, index, opts, _env, self) => self.renderToken(tokens, index, opts))
  parser.renderer.rules.link_open = (tokens, index, opts, env, self) => {
    const href = tokens[index].attrGet('href') ?? ''
    if (/^https:/i.test(href)) {
      tokens[index].attrSet('target', '_blank')
      tokens[index].attrSet('rel', 'noopener noreferrer')
    }
    return defaultLinkOpen(tokens, index, opts, env, self)
  }
  return parser.render(md)
}

/** Fragen und Antworten einer FAQ-Datei: jede Überschrift der Ebene 2 ist eine Frage, der Text bis zur nächsten die Antwort. */
export function splitFaq(md: string): Array<{ question: string; answerMd: string }> {
  const result: Array<{ question: string; lines: string[] }> = []
  let fence: string | null = null
  for (const line of md.split(/\r?\n/)) {
    const marker = /^\s*(```|~~~)/.exec(line)?.[1]
    if (marker) fence = fence === null ? marker : fence === marker ? null : fence
    const heading = fence === null ? /^##\s+(.+?)\s*#*\s*$/.exec(line) : null
    if (heading) result.push({ question: heading[1], lines: [] })
    else result.at(-1)?.lines.push(line)
  }
  return result.map(({ question, lines }) => ({ question, answerMd: lines.join('\n').trim() }))
}

/** Text ohne Auszeichnung für die Suche. Linkziele und Bildquellen zählen nicht, Alternativtexte und Linktexte schon. */
export function plainText(md: string): string {
  const parser = new MarkdownIt({ html: false })
  const parts: string[] = []
  for (const token of parser.parse(md, {})) {
    if (token.type === 'fence' || token.type === 'code_block') parts.push(token.content)
    for (const child of token.children ?? []) {
      if (child.type === 'text' || child.type === 'code_inline') parts.push(child.content)
      else if (child.type === 'softbreak' || child.type === 'hardbreak') parts.push(' ')
      else if (child.type === 'image') parts.push(child.content)
    }
    if (token.type.endsWith('_close')) parts.push(' ')
  }
  return parts.join('').replace(/\s+/g, ' ').trim()
}

export type SearchEntry = { id: string; title: string; text: string }

/** Eintrag je Seite für die Suchliste: Kennung, Titel und Klartext. */
export const searchEntries = (pages: Array<{ meta: HelpPageMeta; markdown: string }>): SearchEntry[] =>
  pages.map(({ meta, markdown }) => ({ id: meta.id, title: meta.title, text: plainText(markdown) }))

const fold = (value: string): string => value.normalize('NFC').toLowerCase()

/** Trifft die Anfrage Titel oder Text? Teilstring ohne Beachtung der Schreibweise, nie ein regulärer Ausdruck. Leere Anfrage trifft alles. */
export function matches(entry: { title: string; text: string }, query: string): boolean {
  const needle = fold(query).trim()
  return needle === '' || fold(entry.title).includes(needle) || fold(entry.text).includes(needle)
}
