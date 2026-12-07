'use client'

import React, { useEffect, useState } from 'react'
import { useDocumentInfo } from '@payloadcms/ui'
import { useAdminText } from '@/lib/i18n/admin-client'
import { draftQueryUrl, draftTarget, type DraftOwner } from '@/lib/notifications/draft-link'
import './DraftNotice.scss'

/**
 * Feld oberhalb des Formulars einer Störung oder Wartung: nennt die offenen Entwürfe der Benachrichtigung und
 * führt zu ihnen. Lädt nach jedem Speichern neu, damit ein beim Speichern angelegter Entwurf sofort erscheint.
 */
export const DraftNotice: React.FC = () => {
  const ta = useAdminText()
  const { id, collectionSlug, lastUpdateTime } = useDocumentInfo()
  const [draftIds, setDraftIds] = useState<Array<string | number>>([])

  useEffect(() => {
    if (!id || (collectionSlug !== 'incidents' && collectionSlug !== 'maintenances')) return
    let cancelled = false
    fetch(draftQueryUrl(collectionSlug, id), { credentials: 'same-origin' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { docs?: Array<{ id: string | number }> } | null) => {
        if (!cancelled) setDraftIds((data?.docs ?? []).map((doc) => doc.id))
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [id, collectionSlug, lastUpdateTime])

  if (!id || (collectionSlug !== 'incidents' && collectionSlug !== 'maintenances')) return null
  const owner: DraftOwner = collectionSlug
  const target = draftTarget(owner, id, draftIds)
  if (!target) return null

  const text =
    draftIds.length === 1
      ? ta('1 notification draft is waiting for review and sending.')
      : ta('{count} notification drafts are waiting for review and sending.').replace('{count}', String(draftIds.length))

  return (
    <div className="draft-notice" role="status" data-testid="draft-notice">
      <span>{text}</span>
      <a className="draft-notice__link" href={target}>
        {ta('Review and send the notification')}
      </a>
    </div>
  )
}
