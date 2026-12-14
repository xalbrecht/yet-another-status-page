import { rolesOf } from '@/lib/roles'
import type { Viewer } from './store'

/** Ein Kontakt der Hilfe (Issue #384). Die Liste pflegt der Administrator in den Einstellungen. */
export type HelpContact = {
  label: string
  name?: string | null
  email?: string | null
  phone?: string | null
  note?: string | null
  visibility: 'public' | 'internal'
}

/** Texte des Abschnitts in der Sprache der Hilfe. */
export type ContactLabels = { heading: string; email: string; phone: string; internal: string }

export type ContactContext = { contacts: HelpContact[]; labels: ContactLabels }

/** Interne Kontakte sehen nur Konten mit mindestens einer Rolle. Alle anderen sehen öffentliche Kontakte. */
export const canSeeInternal = (viewer: Viewer): boolean => viewer.kind === 'user' && rolesOf(viewer.user).length > 0

export const hasInternalContacts = (ctx: ContactContext | undefined): boolean => !!ctx?.contacts.some((contact) => contact.visibility === 'internal')

export function visibleContacts(ctx: ContactContext, viewer: Viewer): HelpContact[] {
  const internal = canSeeInternal(viewer)
  return ctx.contacts.filter((contact) => contact.visibility === 'public' || internal)
}

/** Jedes ASCII-Satzzeichen mit `\` davor (CommonMark erlaubt das), Leerraum und Zeilenumbrüche zu einem Leerzeichen. */
const escapeMd = (value: string): string => value.replace(/\s+/g, ' ').trim().replace(/[!-/:-@[-`{-~]/g, '\\$&')

/** Eine E-Mail-Adresse ohne Zeichen, die ein Markdown-Linkziel brechen oder im `mailto:`-Ziel Betreff und Text vorbelegen (`?`, `&`, `#`). */
const EMAIL = /^[^\s@<>()[\]\\",;:?&#]+@[^\s@<>()[\]\\",;:?&#]+\.[^\s@<>()[\]\\",;:?&#]+$/

/** Markdown des Abschnitts für den Betrachter, leer ohne sichtbaren Eintrag (dann entfällt auch die Überschrift). */
export function contactsMarkdown(ctx: ContactContext, viewer: Viewer): string {
  const shown = visibleContacts(ctx, viewer)
  if (shown.length === 0) return ''
  const blocks = shown.map((contact) => {
    const title = escapeMd(contact.label) + (contact.visibility === 'internal' ? ` \\(${escapeMd(ctx.labels.internal)}\\)` : '')
    const lines: string[] = []
    if (contact.name?.trim()) lines.push(escapeMd(contact.name))
    const email = contact.email?.trim()
    if (email) lines.push(`${escapeMd(ctx.labels.email)}: ${EMAIL.test(email) ? `[${escapeMd(email)}](mailto:${email})` : escapeMd(email)}`)
    if (contact.phone?.trim()) lines.push(`${escapeMd(ctx.labels.phone)}: ${escapeMd(contact.phone)}`)
    if (contact.note?.trim()) lines.push(escapeMd(contact.note))
    return `### ${title}\n\n${lines.join('  \n')}`
  })
  return `## ${escapeMd(ctx.labels.heading)}\n\n${blocks.join('\n\n')}`
}

const MARKER = /^ {0,3}<!--\s*kontakte\s*-->\s*$/
/** Öffnender Zaun mit dem Rest der Zeile (Info-Text). Bei Backticks darf der Info-Text keinen Backtick enthalten, sonst ist es Inline-Code. */
const FENCE_OPEN = /^ {0,3}(`{3,}|~{3,})(.*)$/
/** Schließender Zaun: nur Zaunzeichen, kein Info-Text. */
const FENCE_CLOSE = /^ {0,3}(`{3,}|~{3,})\s*$/

/** Zeilennummern der Markierung außerhalb von Codeblöcken. */
function markerLines(lines: string[]): number[] {
  const found: number[] = []
  let fence: string | null = null
  lines.forEach((line, index) => {
    if (fence) {
      const close = FENCE_CLOSE.exec(line)
      if (close && close[1][0] === fence[0] && close[1].length >= fence.length) fence = null
      return
    }
    const open = FENCE_OPEN.exec(line)
    if (open && !(open[1][0] === '`' && open[2].includes('`'))) fence = open[1]
    else if (MARKER.test(line)) found.push(index)
  })
  return found
}

/** Steht eine Markierungszeile `<!-- kontakte -->` im Text (nicht in einem Codeblock)? */
export const hasContactMarker = (md: string): boolean => markerLines(md.split('\n')).length > 0

/**
 * Ersetzt jede Markierungszeile durch den Abschnitt der Kontakte. Ohne Kontext oder ohne sichtbaren Eintrag entfällt die Zeile,
 * damit der Kommentar nie als Text auf der Seite steht.
 */
export function expandContacts(md: string, ctx: ContactContext | undefined, viewer: Viewer): string {
  const lines = md.split('\n')
  const marks = new Set(markerLines(lines))
  if (marks.size === 0) return md
  const section = ctx ? contactsMarkdown(ctx, viewer) : ''
  const blank = (line: string | undefined): boolean => line === undefined || line.trim() === ''
  const out: string[] = []
  lines.forEach((line, index) => {
    if (!marks.has(index)) {
      out.push(line)
      return
    }
    if (section === '') {
      // Die Zeile entfällt. Stehen Leerzeilen davor und danach, bleibt nur eine, der übrige Text der Seite bleibt unberührt.
      if (blank(lines[index - 1]) && blank(lines[index + 1]) && index + 1 < lines.length) marks.add(index + 1)
      return
    }
    // Der Abschnitt steht von Leerzeilen umgeben, sonst hinge der folgende Text am letzten Kontakt
    if (index > 0 && !blank(out[out.length - 1])) out.push('')
    out.push(section)
    if (!blank(lines[index + 1])) out.push('')
  })
  return out.join('\n')
}
