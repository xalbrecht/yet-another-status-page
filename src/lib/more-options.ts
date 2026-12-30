// Kopfzeile von „Weitere Optionen“ (Issue #460): Solange nichts gesetzt ist, nennt sie das Angebot, sonst das Gesetzte.
// Reine Logik, die Texte sind Schlüssel für useAdminText().

export type MoreOptionsValues = { audience?: unknown; autoStart?: unknown; autoComplete?: unknown }

export type MoreOptionsText =
  | 'who is notified'
  | 'automatic start and completion'
  | 'Notifies a chosen audience'
  | 'No automatic start'
  | 'No automatic completion'

export function moreOptionsSummary(values: MoreOptionsValues, collectionSlug: string): { inUse: MoreOptionsText[]; offers: MoreOptionsText[] } {
  const inUse: MoreOptionsText[] = []
  if (values.audience === 'selected') inUse.push('Notifies a chosen audience')
  if (values.autoStart === false) inUse.push('No automatic start')
  if (values.autoComplete === false) inUse.push('No automatic completion')

  const offers: MoreOptionsText[] = ['who is notified']
  if (collectionSlug === 'maintenances') offers.push('automatic start and completion')
  return { inUse, offers }
}
