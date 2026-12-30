import type { Field } from 'payload'
import { ta } from '@/lib/i18n/admin'

/**
 * Selten gebrauchte Angaben einer Störung oder Wartung, eingeklappt am Ende, wie im Original v1.0.0 (Issue #460).
 * Die Kopfzeile nennt, was gesetzt ist. Nur Anordnung: Die Felder behalten ihre Pfade.
 */
export function moreOptions(fields: Field[]): Field {
  return {
    type: 'collapsible',
    label: ta('More options'),
    admin: {
      initCollapsed: true,
      components: { Label: '@/components/admin/MoreOptionsLabel#MoreOptionsLabel' },
    },
    fields,
  }
}
