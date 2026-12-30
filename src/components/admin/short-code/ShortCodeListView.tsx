'use client'

import React from 'react'
import { useAdminText } from '@/lib/i18n/admin-client'
import type { CodeOverview } from '@/lib/short-code-history'
import { ShortCodeHistory } from './ShortCodeHistory'

export type ShortCodeListViewProps = {
  codes: CodeOverview[]
  open: string | null
  confirmation: string
  busy: boolean
  error: string
  formatTime: (iso: string) => string
  onOpen: (code: string) => void
  onConfirmation: (value: string) => void
  onRelease: () => void
  onCancel: () => void
}

export function ShortCodeListView(props: ShortCodeListViewProps) {
  const ta = useAdminText()
  return (
    <div className="short-code-list">
      <h1>{ta('Short codes')}</h1>
      {props.codes.length === 0 && <p>{ta('No short code has been assigned yet.')}</p>}
      {props.codes.map((item) => (
        <section key={item.code} className="short-code-list__item" data-testid={`short-code-${item.code}`}>
          <h2>{item.code}</h2>
          <p>
            {item.released
              ? ta('Released')
              : item.holder !== null
                ? `${ta('Used by')}: ${item.holder}`
                : `${ta('Blocked')}: ${item.lastService}${item.deleted ? ` (${ta('deleted')})` : ''}`}
          </p>
          <ShortCodeHistory lines={item.lines} formatTime={props.formatTime} perCode />
          {item.holder === null && !item.released && props.open !== item.code && (
            <button type="button" className="short-code__button" onClick={() => props.onOpen(item.code)}>
              {ta('Release')}
            </button>
          )}
          {props.open === item.code && (
            <div className="short-code__confirm" role="alertdialog">
              <p>{ta('External systems may still use this short code. After the release another service can get it. Type the short code to confirm.')}</p>
              <input
                className="short-code__input"
                aria-label={ta('Short code')}
                value={props.confirmation}
                maxLength={4}
                autoComplete="off"
                onChange={(event) => props.onConfirmation(event.target.value)}
              />
              <button type="button" className="short-code__button" disabled={props.busy || props.confirmation !== item.code} data-testid="short-code-release-confirm" onClick={props.onRelease}>
                {ta('Release now')}
              </button>
              <button type="button" className="short-code__button" disabled={props.busy} onClick={props.onCancel}>
                {ta('Cancel')}
              </button>
              {props.error && (
                <p className="short-code__error" role="alert">
                  {props.error}
                </p>
              )}
            </div>
          )}
        </section>
      ))}
    </div>
  )
}
