import { cookies } from 'next/headers'
import { Megaphone } from 'lucide-react'
import { getTicker } from '@/lib/payload'
import { TICKER_DISMISS_COOKIE, environmentOf, tickerFor, type TickerEnvironment, type TickerPage, type TickerView } from '@/lib/ticker'
import { translatorsFor } from '@/lib/i18n/server'
import { ta } from '@/lib/i18n/admin'
import { TickerFrame } from './TickerFrame'
import './Ticker.css'

/** Texte der Zeilen: Die Statusseite nutzt die Sprache der Anwendung, der Admin-Bereich sein eigenes Wörterbuch. */
function labels(admin: boolean) {
  if (admin) {
    return {
      notice: ta('Notice'),
      dismiss: ta('Hide ticker'),
      pause: ta('Notice, moving. Focus stops the movement.'),
      env: { test: ta('Test system'), dev: ta('Development system') } as Record<Exclude<TickerEnvironment, 'none'>, string>,
    }
  }
  const { t } = translatorsFor()
  return {
    notice: t('ticker.notice'),
    dismiss: t('ticker.dismiss'),
    pause: t('ticker.pause'),
    env: { test: t('ticker.envTest'), dev: t('ticker.envDev') } as Record<Exclude<TickerEnvironment, 'none'>, string>,
  }
}

/** Violette Zeile über allen Seiten: Kennzeichnung der Umgebung. Nicht schließbar, unabhängig vom Laufband. */
export async function EnvironmentBar({ admin = false }: { admin?: boolean }) {
  const environment = environmentOf(await getTicker())
  if (!environment) return null
  return (
    <div className="ticker-env" data-testid="ticker-env" data-environment={environment}>
      {labels(admin).env[environment]}
    </div>
  )
}

function Content({ view, hidden = false }: { view: TickerView; hidden?: boolean }) {
  if (view.link) {
    return (
      <a href={view.link} tabIndex={hidden ? -1 : undefined} rel="noopener">
        {view.text}
      </a>
    )
  }
  return <>{view.text}</>
}

/**
 * Laufband für eine Seitenart (Issue #398). Der Server entscheidet (Schalter, Zeitfenster, Seitenart, geschlossen) und
 * zeichnet den Text mit; das Band selbst ist reines CSS. Der Text steht einmal als `role="status"` im Dokument, die
 * Wiederholungen für das Band sind `aria-hidden`.
 */
export async function TickerBar({ page }: { page: TickerPage }) {
  const view = tickerFor(await getTicker(), page)
  if (!view) return null
  const dismissed = (await cookies()).get(TICKER_DISMISS_COOKIE)?.value
  if (view.dismissible && dismissed === view.key) return null

  const l = labels(page === 'admin')
  return (
    <TickerFrame tickerKey={view.key} style={view.style} dismissible={view.dismissible} dismissLabel={l.dismiss} label={l.notice} duration={view.duration}>
      <Megaphone className="ticker-icon" size={18} aria-hidden="true" />
      <div className="ticker-viewport" data-running={view.running ? '' : undefined} tabIndex={view.running ? 0 : undefined} role={view.running ? 'group' : undefined} aria-label={view.running ? l.pause : undefined}>
        {view.running ? (
          <div className="ticker-track">
            {Array.from({ length: view.copies * 2 }, (_, i) => (
              <span key={i} className="ticker-copy" aria-hidden={i === 0 ? undefined : true}>
                <Content view={view} hidden={i !== 0} />
              </span>
            ))}
          </div>
        ) : (
          <div className="ticker-still">
            <Content view={view} />
          </div>
        )}
      </div>
    </TickerFrame>
  )
}
