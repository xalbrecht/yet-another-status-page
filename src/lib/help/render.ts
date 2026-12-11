import MarkdownIt from 'markdown-it'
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
 * Wandelt Markdown der Hilfe in HTML. Der Text kommt vom Betreiber und wird öffentlich ausgeliefert: rohes HTML ist aus, Links
 * und Bilder folgen einer Positivliste. Bilder müssen relativ sein und laufen über `assetUrl` (rechtegeprüfte Route).
 */
export function renderMarkdown(md: string, options: { assetUrl: (file: string) => string }): string {
  const parser = new MarkdownIt({ html: false, linkify: false, breaks: false })
  parser.validateLink = linkAllowed
  parser.renderer.rules.image = (tokens, index) => {
    const token = tokens[index]
    const src = String(token.attrGet('src') ?? '')
    if (!isRelative(src)) return ''
    const file = decode(src).replace(/^\.\//, '')
    return `<img src="${parser.utils.escapeHtml(options.assetUrl(file))}" alt="${parser.utils.escapeHtml(token.content)}" loading="lazy">`
  }
  const defaultLinkOpen = parser.renderer.rules.link_open ?? ((tokens, index, opts, _env, self) => self.renderToken(tokens, index, opts))
  parser.renderer.rules.link_open = (tokens, index, opts, env, self) => {
    const href = String(tokens[index].attrGet('href') ?? '')
    if (/^https:/i.test(href)) {
      tokens[index].attrSet('target', '_blank')
      tokens[index].attrSet('rel', 'noopener noreferrer')
    }
    return defaultLinkOpen(tokens, index, opts, env, self)
  }
  return parser.render(md)
}

/** Relative Bilder, die der Text einbindet (ohne `./`, dekodiert). Nur diese Dateien darf die Bildroute für die Seite ausliefern. */
export function pageImages(md: string): string[] {
  const found = new Set<string>()
  const walk = (tokens: ReturnType<InstanceType<typeof MarkdownIt>['parse']>) => {
    for (const token of tokens) {
      if (token.type === 'image') {
        const src = String(token.attrGet('src') ?? '')
        if (isRelative(src)) found.add(decode(src).replace(/^\.\//, ''))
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
  for (const token of parser.parse(md, {})) {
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
