'use client'

import React from 'react'
import { Button, useConfig, useDocumentInfo } from '@payloadcms/ui'
import { useAdminText } from '@/lib/i18n/admin-client'

/**
 * Knopf „Abbrechen“ links von „Speichern“ in der Dokumentsteuerung jeder Sammlung und jedes Globals. Er ist ein Link:
 * Payloads „Seite verlassen“-Dialog fängt Klicks auf Links bei ungespeicherten Änderungen ab, ohne Änderungen geht es sofort
 * zurück. Sammlungen führen zur Liste, Globals zum Dashboard. Ohne Recht zum Speichern gibt es nichts abzubrechen.
 */
export const CancelButton: React.FC = () => {
  const ta = useAdminText()
  const { collectionSlug, hasSavePermission } = useDocumentInfo()
  const {
    config: {
      routes: { admin },
    },
  } = useConfig()
  if (hasSavePermission === false) return null
  const href = collectionSlug ? `${admin}/collections/${collectionSlug}` : admin || '/'
  return (
    <Button buttonStyle="secondary" el="link" size="medium" to={href}>
      {ta('Cancel')}
    </Button>
  )
}
