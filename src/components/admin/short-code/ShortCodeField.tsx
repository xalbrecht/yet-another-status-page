'use client'

import React, { useCallback, useEffect, useState } from 'react'
import { useDocumentInfo } from '@payloadcms/ui'
import { useAdminText } from '@/lib/i18n/admin-client'
import { historyLines, type HistoryEntry } from '@/lib/short-code-history'
import { ShortCodeFieldView } from './ShortCodeFieldView'
import { useShortCodeTime } from './useShortCodeTime'
import './ShortCode.scss'

/**
 * Feld „Kürzel“ im Formular eines Dienstes (Issue #421). Es speichert über `/api/short-codes/assign`, nicht mit dem
 * Formular. Ändern darf, wer den Verlauf lesen darf: Die Route antwortet sonst mit 403.
 */
export const ShortCodeField: React.FC = () => {
  const ta = useAdminText()
  const formatTime = useShortCodeTime()
  const { id, initialData } = useDocumentInfo()
  const stored = String((initialData as { shortCode?: string | null } | undefined)?.shortCode ?? '')
  const [current, setCurrent] = useState(stored)
  const [input, setInput] = useState(stored)
  const [entries, setEntries] = useState<HistoryEntry[] | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    if (!id) return
    const res = await fetch(`/api/short-codes/history?service=${encodeURIComponent(String(id))}`)
    setEntries(res.ok ? ((await res.json()).entries as HistoryEntry[]) : null)
  }, [id])

  useEffect(() => {
    load().catch(() => setEntries(null))
  }, [load])

  if (!id) {
    return (
      <div className="short-code">
        <span className="short-code__label">{ta('Short code')}</span>
        <p className="short-code__hint">{ta('A short code can be set after the service has been created.')}</p>
      </div>
    )
  }

  const save = async () => {
    setBusy(true)
    setError('')
    try {
      const code = input === '' ? null : input
      const res = await fetch('/api/short-codes/assign', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ serviceId: id, code }),
      })
      if (res.ok) {
        setCurrent(input)
        await load()
      } else {
        setError(((await res.json().catch(() => null)) as { error?: string } | null)?.error ?? ta('Unknown error'))
      }
    } catch {
      setError(ta('Unknown error'))
    } finally {
      setBusy(false)
      setConfirming(false)
    }
  }

  return (
    <ShortCodeFieldView
      current={current}
      input={input}
      canEdit={entries !== null}
      lines={historyLines(entries ?? [])}
      confirming={confirming}
      busy={busy}
      error={error}
      formatTime={formatTime}
      onInput={(value) => {
        setInput(value)
        setError('')
        setConfirming(false)
      }}
      onRequest={() => setConfirming(true)}
      onConfirm={save}
      onCancel={() => setConfirming(false)}
    />
  )
}
