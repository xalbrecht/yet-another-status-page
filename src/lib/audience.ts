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

/** Vorlage mit Auswahl ersetzt die ganze Wahl, „alle“ in der Vorlage lässt eine schon getroffene Wahl stehen (#443). */
export function applyTemplateAudience(current: Audience, template: Audience): Audience {
  return template.audience === 'selected' ? resolveAudience(template) : current
}

const AUDIENCE_IDS_MAX = 1000

export type AudienceInput = { audience?: 'selected'; audienceGroups?: number[]; audienceSubscribers?: number[]; templateId?: number }

const isId = (value: unknown): value is number => Number.isInteger(value) && (value as number) > 0

/**
 * Empfängerwahl aus dem Anfragekörper der geführten Seiten. Fehlerhafte Felder kommen in `errors`. Mit `templateId` darf
 * die Auswahl leer ankommen: Einzelne aus der Vorlage kennt die Seite ohne Recht auf Abonnenten nicht.
 */
export function checkAudienceInput(body: Record<string, unknown>, errors: string[]): AudienceInput {
  const result: AudienceInput = {}
  const templateId = body.templateId
  if (templateId !== undefined && templateId !== null) {
    if (isId(templateId)) result.templateId = templateId
    else errors.push('templateId')
  }
  const audience = body.audience
  if (audience === undefined || audience === null || audience === 'all') return result
  if (audience !== 'selected') {
    errors.push('audience')
    return result
  }
  result.audience = 'selected'
  let invalid = false
  for (const key of ['audienceGroups', 'audienceSubscribers'] as const) {
    const value = body[key] ?? []
    if (Array.isArray(value) && value.length <= AUDIENCE_IDS_MAX && value.every(isId)) result[key] = [...new Set(value)]
    else {
      errors.push(key)
      invalid = true
    }
  }
  if (!invalid && result.templateId === undefined && audienceIsEmpty(result)) errors.push('audienceGroups')
  return result
}
