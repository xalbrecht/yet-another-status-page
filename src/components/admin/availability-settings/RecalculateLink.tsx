'use client'

import React from 'react'
import Link from 'next/link'
import { useAdminText } from '@/lib/i18n/admin-client'

/** Hinweis über den Regeln (Issue #312): Geänderte Regeln wirken erst nach der Nachrechnung, die Seite dafür liegt im Menü darunter. */
export const RecalculateLink: React.FC = () => {
  const ta = useAdminText()
  return (
    <p className="field-description" data-testid="recalculate-link">
      {ta('Changed rules take effect only after the old incidents were recalculated.')}{' '}
      <Link href="/admin/protokoll-pflege">{ta('Open "Recalculate old incidents"')}</Link>
    </p>
  )
}
