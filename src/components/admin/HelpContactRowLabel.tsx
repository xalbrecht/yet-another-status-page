'use client'

import React from 'react'
import { useRowLabel } from '@payloadcms/ui'
import { useAdminText } from '@/lib/i18n/admin-client'

/**
 * Beschriftung einer Zeile der Kontaktliste in den Einstellungen (Issue #384): Bezeichnung und Sichtbarkeit, damit man die
 * Einträge in der zugeklappten Liste unterscheidet. Ohne Bezeichnung steht „Kontakt“ mit der Nummer der Zeile.
 */
export const HelpContactRowLabel: React.FC = () => {
  const ta = useAdminText()
  const { data, rowNumber } = useRowLabel<{ label?: string; visibility?: string }>()
  const label = data?.label?.trim() || `${ta('Contact')} ${String((rowNumber ?? 0) + 1).padStart(2, '0')}`
  return (
    <span data-testid="help-contact-row-label">
      {label} ({data?.visibility === 'internal' ? ta('Internal') : ta('Public')})
    </span>
  )
}
