import { CheckCircle2, AlertTriangle, AlertCircle, XCircle, Wrench } from 'lucide-react'

/**
 * Die fünf Stufen der Legende mit Symbol, Textschlüsseln und Farbe. Die Legende der Statusseite (`StatusLegend`) und die der Hilfe
 * (`HelpLegend`, Issue #389) zeichnen aus derselben Liste, es gibt keinen zweiten Text. Die drei Störungsstufen tragen eine Erklärung,
 * Betriebsbereit und Wartung nur den Namen.
 */
export type LegendItem = {
  icon: typeof CheckCircle2
  status: 'operational' | 'maintenance' | 'degraded' | 'partial' | 'major'
  labelKey: 'status.operational' | 'status.maintenance' | 'status.degraded' | 'status.partial' | 'status.major'
  hintKey?: 'status.degradedHint' | 'status.partialHint' | 'status.majorHint'
  colorClass: string
}

export const legendItems: LegendItem[] = [
  { icon: CheckCircle2, status: 'operational', labelKey: 'status.operational', colorClass: 'text-status-operational' },
  { icon: Wrench, status: 'maintenance', labelKey: 'status.maintenance', colorClass: 'text-status-maintenance' },
  { icon: AlertTriangle, status: 'degraded', labelKey: 'status.degraded', hintKey: 'status.degradedHint', colorClass: 'text-status-degraded' },
  { icon: AlertCircle, status: 'partial', labelKey: 'status.partial', hintKey: 'status.partialHint', colorClass: 'text-status-partial' },
  { icon: XCircle, status: 'major', labelKey: 'status.major', hintKey: 'status.majorHint', colorClass: 'text-status-major' },
]

/** Titel der Legende. */
export const legendTitleKey = 'legend.title' as const
