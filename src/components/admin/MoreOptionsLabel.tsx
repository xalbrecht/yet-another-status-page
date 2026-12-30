'use client'

import { useDocumentInfo, useFormFields } from '@payloadcms/ui'
import { useAdminText } from '@/lib/i18n/admin-client'
import { moreOptionsSummary, type MoreOptionsText } from '@/lib/more-options'

/** Kopfzeile von „Weitere Optionen“: Eine eingeklappte Wahl bleibt so sichtbar (Issue #460). */
export function MoreOptionsLabel() {
  const ta = useAdminText()
  const { collectionSlug } = useDocumentInfo()
  const audience = useFormFields(([fields]) => fields.audience?.value)
  const autoStart = useFormFields(([fields]) => fields.autoStartOnSchedule?.value)
  const autoComplete = useFormFields(([fields]) => fields.autoCompleteOnSchedule?.value)

  const texts: Record<MoreOptionsText, string> = {
    'who is notified': ta('who is notified'),
    'automatic start and completion': ta('automatic start and completion'),
    'Notifies a chosen audience': ta('Notifies a chosen audience'),
    'No automatic start': ta('No automatic start'),
    'No automatic completion': ta('No automatic completion'),
  }
  const { inUse, offers } = moreOptionsSummary({ audience, autoStart, autoComplete }, collectionSlug ?? '')

  return (
    <span>
      {ta('More options')}
      <span style={{ fontWeight: 'normal', opacity: 0.7, marginLeft: '0.75em' }}>
        {inUse.length > 0 ? inUse.map((key) => texts[key]).join(' · ') : offers.map((key) => texts[key]).join(', ')}
      </span>
    </span>
  )
}
