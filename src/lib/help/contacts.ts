import { rolesOf } from '@/lib/roles'
import { expandMarker, markerLines, markerPattern } from './markers'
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

const MARKER = markerPattern('kontakte')

/** Steht eine Markierungszeile `<!-- kontakte -->` im Text (nicht in einem Codeblock)? */
export const hasContactMarker = (md: string): boolean => markerLines(md.split('\n'), MARKER).length > 0

/**
 * Ersetzt jede Markierungszeile durch den Abschnitt der Kontakte. Ohne Kontext oder ohne sichtbaren Eintrag entfällt die Zeile,
 * damit der Kommentar nie als Text auf der Seite steht.
 */
export const expandContacts = (md: string, ctx: ContactContext | undefined, viewer: Viewer): string =>
  expandMarker(md, MARKER, ctx ? contactsMarkdown(ctx, viewer) : '')
