import type { TranslationKey } from '@/lib/i18n'
import { makeTranslators } from '@/lib/i18n/core'
import type { Translators } from '@/lib/i18n/translators'

/**
 * Eigene Namen der Status aus Einstellungen → Erscheinungsbild (Issue #458). Felder und Spalten wie im Original v1.0.0.
 * Anders als dort haben sie keinen Vorgabewert: Ein leeres Feld zeigt den Text der Sprachdatei.
 * Nur reine Funktionen, die Globals nutzen dieses Modul.
 */
export const statusLabelKeys = {
  service: ['operational', 'degraded', 'partial', 'major', 'maintenance'],
  incident: ['investigating', 'identified', 'monitoring', 'resolved', 'ongoing'],
  maintenance: ['upcoming', 'in_progress', 'completed', 'cancelled'],
} as const

export type LabelGroup = keyof typeof statusLabelKeys

export type StoredStatusLabels = { [G in LabelGroup]?: Partial<Record<string, string | null>> | null }

// Die Dienststatus heißen in den Sprachdateien status.*
const prefixes = { service: 'status', incident: 'incident', maintenance: 'maintenance' } as const

export function statusLabelKey<G extends LabelGroup>(group: G, key: (typeof statusLabelKeys)[G][number]): TranslationKey {
  return `${prefixes[group]}.${key}` as TranslationKey
}

/** Übersetzer mit den eigenen Namen. Ohne eigene Namen kommt `base` selbst zurück. */
export function applyStatusLabels(base: Translators, stored: StoredStatusLabels | null | undefined): Translators {
  const own: Record<string, string> = {}
  for (const group of Object.keys(statusLabelKeys) as LabelGroup[]) {
    for (const key of statusLabelKeys[group]) {
      const name = stored?.[group]?.[key]?.trim()
      if (name) own[statusLabelKey(group, key)] = name
    }
  }
  if (Object.keys(own).length === 0) return base
  // Das Schild einer geplanten Wartung hat einen eigenen Schlüssel
  const upcoming = own['maintenance.upcoming']
  if (upcoming) own['maintenance.badgeUpcoming'] = upcoming
  const dictionary = { ...base.dictionary, ...own }
  return { ...base, ...makeTranslators(dictionary), dictionary }
}
