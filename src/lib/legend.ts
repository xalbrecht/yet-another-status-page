// Legende der Störungsstufen (Issue #349): Platz und Seiten, an denen sie erscheint. Reine Logik ohne Abhängigkeiten,
// damit Server und Test dieselbe Regel nutzen.

export const LEGEND_PLACEMENTS = ['card', 'compact', 'side'] as const
export type LegendPlacement = (typeof LEGEND_PLACEMENTS)[number]
export type LegendPage = 'home' | 'incident' | 'history'

/** Darstellung, in der die Legende gezeichnet wird: die rechte Spalte gibt es nur als Box „side“. */
export type LegendVariant = LegendPlacement

type LegendSettings = {
  legendPlacement?: string | null
  legendOnHome?: boolean | null
  legendOnIncident?: boolean | null
  legendOnHistory?: boolean | null
}

const FLAG: Record<LegendPage, keyof LegendSettings> = {
  home: 'legendOnHome',
  incident: 'legendOnIncident',
  history: 'legendOnHistory',
}

/**
 * Gibt die Darstellung der Legende für eine Seite zurück, oder null, wenn sie dort nicht erscheint.
 * Fehlende Werte (Einstellung noch nie gespeichert) gelten als Vorgabe: Karte, auf allen drei Seitenarten.
 * „side“ braucht eine rechte Spalte, die nur die Startseite mit Lagebild hat (`hasSideColumn`); sonst gilt „card“.
 */
export function legendFor(settings: LegendSettings | null | undefined, page: LegendPage, hasSideColumn = false): LegendVariant | null {
  const on = settings?.[FLAG[page]]
  if (on === false) return null
  const placement = LEGEND_PLACEMENTS.find((p) => p === settings?.legendPlacement) ?? 'card'
  if (placement === 'side' && !hasSideColumn) return 'card'
  return placement
}
