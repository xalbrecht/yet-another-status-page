'use client'

import React, { useState } from 'react'
import { useRouter } from 'next/navigation'
import { useAdminText } from '@/lib/i18n/admin-client'
import type { CodeOverview } from '@/lib/short-code-history'
import { ShortCodeListView } from './ShortCodeListView'
import { useShortCodeTime } from './useShortCodeTime'

export function ShortCodeList(props: { codes: CodeOverview[] }) {
  const ta = useAdminText()
  const formatTime = useShortCodeTime()
  const router = useRouter()
  const [open, setOpen] = useState<string | null>(null)
  const [confirmation, setConfirmation] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const close = () => {
    setOpen(null)
    setConfirmation('')
    setError('')
  }

  const release = async () => {
    setBusy(true)
    setError('')
    try {
      const res = await fetch('/api/short-codes/release', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: open, confirmation }),
      })
      if (res.ok) {
        close()
        router.refresh()
      } else {
        setError(((await res.json().catch(() => null)) as { error?: string } | null)?.error ?? ta('Unknown error'))
      }
    } catch {
      setError(ta('Unknown error'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <ShortCodeListView
      codes={props.codes}
      open={open}
      confirmation={confirmation}
      busy={busy}
      error={error}
      formatTime={formatTime}
      onOpen={(code) => {
        close()
        setOpen(code)
      }}
      onConfirmation={setConfirmation}
      onRelease={release}
      onCancel={close}
    />
  )
}
