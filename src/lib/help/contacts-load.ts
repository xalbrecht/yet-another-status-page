import type { ContactContext, HelpContact } from './contacts'

/** Schlüssel der Texte des Abschnitts (`locales/*.json`). */
export type ContactTextKey = 'help.contacts' | 'help.contactEmail' | 'help.contactPhone' | 'help.contactInternal'

type Row = { label?: string | null; name?: string | null; email?: string | null; phone?: string | null; note?: string | null; visibility?: string | null }

/**
 * Kontext der Kontakte aus den Einstellungen (Feld `helpContacts`). Zeilen ohne Bezeichnung entfallen. Eine unbekannte oder fehlende
 * Sichtbarkeit gilt als „intern“: Im Zweifel sieht ein Besucher weniger. `t` liefert die Texte in der Sprache der Hilfe.
 */
export function contactContext(settings: object, t: (key: ContactTextKey) => string): ContactContext {
  const rows = (settings as { helpContacts?: Row[] | null }).helpContacts ?? []
  const contacts: HelpContact[] = rows
    .filter((row) => typeof row?.label === 'string' && row.label.trim() !== '')
    .map((row) => ({
      label: row.label as string,
      name: row.name,
      email: row.email,
      phone: row.phone,
      note: row.note,
      visibility: row.visibility === 'public' ? 'public' : 'internal',
    }))
  return {
    contacts,
    labels: { heading: t('help.contacts'), email: t('help.contactEmail'), phone: t('help.contactPhone'), internal: t('help.contactInternal') },
  }
}
