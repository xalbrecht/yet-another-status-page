'use client'

import React from 'react'
import { useAdminText } from '@/lib/i18n/admin-client'
import type { HistoryLine } from '@/lib/short-code-history'
import { ShortCodeHistory } from './ShortCodeHistory'

export type ShortCodeFieldViewProps = {
  current: string
  input: string
  canEdit: boolean
  lines: HistoryLine[]
  confirming: boolean
  busy: boolean
  error: string
  formatTime: (iso: string) => string
  onInput: (value: string) => void
  onRequest: () => void
  onConfirm: () => void
  onCancel: () => void
}

export function ShortCodeFieldView(props: ShortCodeFieldViewProps) {
  const ta = useAdminText()
  if (!props.canEdit) {
    return (
      <div className="short-code">
        <span className="short-code__label">{ta('Short code')}</span>
        <span data-testid="short-code-value">{props.current || '–'}</span>
      </div>
    )
  }
  return (
    <div className="short-code">
      <label className="short-code__label" htmlFor="short-code-input">
        {ta('Short code')}
      </label>
      <div className="short-code__row">
        <input
          id="short-code-input"
          className="short-code__input"
          value={props.input}
          maxLength={4}
          autoComplete="off"
          disabled={props.busy}
          onChange={(event) => props.onInput(event.target.value)}
          // Die Eingabetaste darf nicht das Formular des Dienstes absenden
          onKeyDown={(event) => {
            if (event.key !== 'Enter') return
            event.preventDefault()
            if (props.input !== props.current) props.onRequest()
          }}
        />
        <button type="button" className="short-code__button" disabled={props.busy || props.input === props.current} onClick={props.onRequest}>
          {ta('Save short code')}
        </button>
      </div>
      <p className="short-code__hint">{ta('4 characters: A–Z and 0–9. Saved on its own, independent of the form.')}</p>
      {props.confirming && (
        <div className="short-code__confirm" role="alertdialog">
          <p>{ta('External systems must be updated. The old short code stays blocked for other services.')}</p>
          <button type="button" className="short-code__button" disabled={props.busy} onClick={props.onConfirm}>
            {ta('Confirm')}
          </button>
          <button type="button" className="short-code__button" disabled={props.busy} onClick={props.onCancel}>
            {ta('Cancel')}
          </button>
        </div>
      )}
      {props.error && (
        <p className="short-code__error" role="alert">
          {props.error}
        </p>
      )}
      <ShortCodeHistory lines={props.lines} formatTime={props.formatTime} />
    </div>
  )
}
