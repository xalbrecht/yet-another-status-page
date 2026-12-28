/**
 * Empfängerwahl einer Meldung (#441): alle Abonnenten oder eine Auswahl aus Abonnentengruppen und einzelnen Abonnenten.
 * Reine Funktionen ohne Payload, damit auch Client-Komponenten sie laden dürfen.
 */
export type Audience = { audience?: 'all' | 'selected' | null; audienceGroups?: unknown[] | null; audienceSubscribers?: unknown[] | null }

export type ResolvedAudience = { audience: 'all' | 'selected'; audienceGroups: number[]; audienceSubscribers: number[] }

const ids = (values: unknown[] | null | undefined): number[] => [
  ...new Set(
    (values ?? [])
      .map((value) => (value && typeof value === 'object' ? (value as { id: unknown }).id : value))
      .filter((value) => value !== null && value !== undefined && value !== '')
      .map(Number),
  ),
]

/** Kennungen als Zahlen. Ohne Angabe gilt „alle“, dann zählen keine Listen. */
export function resolveAudience(source: Audience | null | undefined): ResolvedAudience {
  if (source?.audience !== 'selected') return { audience: 'all', audienceGroups: [], audienceSubscribers: [] }
  return { audience: 'selected', audienceGroups: ids(source.audienceGroups), audienceSubscribers: ids(source.audienceSubscribers) }
}

/** Eine Auswahl ohne Gruppe und ohne Abonnent erreicht niemanden. Sie fällt nie auf „alle“ zurück. */
export function audienceIsEmpty(source: Audience | null | undefined): boolean {
  const { audience, audienceGroups, audienceSubscribers } = resolveAudience(source)
  return audience === 'selected' && audienceGroups.length === 0 && audienceSubscribers.length === 0
}

/** Erreichen beide Einstellungen dieselben Empfänger (ohne Blick auf die Mitglieder)? */
export function sameAudience(a: Audience | null | undefined, b: Audience | null | undefined): boolean {
  const key = (source: Audience | null | undefined) => {
    const { audience, audienceGroups, audienceSubscribers } = resolveAudience(source)
    return JSON.stringify([audience, audienceGroups.sort((x, y) => x - y), audienceSubscribers.sort((x, y) => x - y)])
  }
  return key(a) === key(b)
}
