'use client'

import { useState, type ReactNode } from 'react'
import { X } from 'lucide-react'
import { TICKER_DISMISS_COOKIE } from '@/lib/ticker'

/**
 * Rahmen des Laufbands (Issue #398). Schließbar: Der Knopf merkt sich den Text bis zum Ende der Sitzung in einem
 * Cookie ohne Ablaufdatum. Der Server liest das Cookie und lässt das Band weg, solange der Text derselbe ist.
 */

export function TickerFrame({
  tickerKey,
  style,
  dismissible,
  dismissLabel,
  label,
  duration,
  children,
}: {
  tickerKey: string
  style: string
  dismissible: boolean
  dismissLabel: string
  label: string
  duration: number
  children: ReactNode
}) {
  const [hidden, setHidden] = useState(false)
  if (hidden) return null

  const dismiss = () => {
    document.cookie = `${TICKER_DISMISS_COOKIE}=${encodeURIComponent(tickerKey)}; path=/; SameSite=Lax`
    setHidden(true)
  }

  return (
    <div
      className="ticker-bar"
      data-style={style}
      data-testid="ticker"
      role="status"
      aria-label={label}
      style={{ ['--ticker-duration' as string]: `${duration}s` }}
    >
      {children}
      {dismissible && (
        <button type="button" className="ticker-close" onClick={dismiss} aria-label={dismissLabel} data-testid="ticker-dismiss">
          <X size={18} aria-hidden="true" />
        </button>
      )}
    </div>
  )
}
