import { legendItems, legendTitleKey } from '@/components/status/legend-items'
import type { Translate } from '@/lib/i18n/core'

/**
 * Legende der Störungsstufen in der Hilfe (Issue #389). Ein Serverbaustein ohne Browserskript: Er läuft in der öffentlichen Hilfe
 * und im Admin-Bereich, wo weder Tailwind noch der Übersetzer der Statusseite zur Verfügung stehen. Stufen, Symbole und Texte
 * kommen aus derselben Liste wie bei `StatusLegend`, nur die Gestaltung steht in `help.css`.
 */
export function HelpLegend({ t }: { t: Translate }) {
  return (
    <section className="help-legend" aria-label={t(legendTitleKey)} data-testid="help-legend">
      <p className="help-legend-title">{t(legendTitleKey)}</p>
      <ul className="help-legend-list">
        {legendItems.map((item) => {
          const Icon = item.icon
          return (
            <li key={item.status} className="help-legend-item" data-status={item.status}>
              <Icon className="help-legend-icon" aria-hidden="true" width={16} height={16} />
              <span>
                <span className="help-legend-name">{t(item.labelKey)}</span>
                {item.hintKey ? <> – {t(item.hintKey)}</> : null}
              </span>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
