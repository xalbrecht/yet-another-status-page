import { hasAnyRole, hasRole, type RoleUser } from '@/lib/roles'
import { isStatusLogMaintenanceDisabled } from '@/lib/status-log-maintenance'

/** Sichtbarkeit der Menüpunkte, die nicht zu einer Sammlung gehören (Issue #309). Entspricht den Rechten der Seiten. */
export type AdminMenuVisibility = {
  /** Gruppe „Verfügbarkeit“ mit dem Verfügbarkeitsbericht: Administrator und Produktmanager. */
  availability: boolean
  /** Einstellungen Verfügbarkeitsbericht (Global `availability-settings`): nur Administrator. */
  reportSettings: boolean
  /** Statusprotokoll (Sammlung `service-status-events`): Administrator und Produktmanager. */
  statusLog: boolean
  /** „Alte Störungen nachrechnen“: nur Administrator, und nur solange die Pflege nicht abgeschaltet ist. */
  recompute: boolean
  /** Gruppe „Hilfsfunktionen“: nur sichtbar, wenn mindestens ein Punkt darin sichtbar ist. */
  helpers: boolean
}

export function adminMenuVisibility(
  user: RoleUser,
  options: { statusLogMaintenanceDisabled?: boolean } = {},
): AdminMenuVisibility {
  const disabled = options.statusLogMaintenanceDisabled ?? isStatusLogMaintenanceDisabled()
  const reportReaders = hasAnyRole(user, ['admin', 'produktmanager'])
  const recompute = !disabled && hasRole(user, 'admin')
  return { availability: reportReaders, reportSettings: hasRole(user, 'admin'), statusLog: reportReaders, recompute, helpers: reportReaders || recompute }
}
