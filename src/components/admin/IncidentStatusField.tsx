'use client'

import { SelectInput, useFormFields } from '@payloadcms/ui'
import type { SelectFieldClientProps } from 'payload'

/**
 * Aktueller Status in der Seitenleiste (Issue #460). Gespeichert wird er erst beim Sichern, deshalb zeigt das Feld den
 * Status des letzten Updates im Formular und folgt ihm, auch wenn eine Vorlage ihn füllt.
 */
export function IncidentStatusField({ field }: SelectFieldClientProps) {
  const status = useFormFields(([fields]) => {
    // Eine neue Zeile hat noch keinen Status: Dann gilt die letzte Zeile mit Status, die Anzeige bleibt nie leer
    for (let row = (fields.updates?.rows?.length ?? 0) - 1; row >= 0; row--) {
      const value = fields[`updates.${row}.status`]?.value
      if (value) return value
    }
    return fields.status?.value
  })

  return (
    <SelectInput
      path="status"
      name="status"
      label={field.label}
      description={field.admin?.description}
      options={field.options.map((option) => (typeof option === 'string' ? { label: option, value: option } : option))}
      value={typeof status === 'string' ? status : undefined}
      readOnly
    />
  )
}
