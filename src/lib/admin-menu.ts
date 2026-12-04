import { DEFAULT_MATRIX, can, type RightMatrix } from '@/lib/rights'
import type { RoleUser } from '@/lib/roles'
import { isStatusLogMaintenanceDisabled } from '@/lib/status-log-maintenance'

/** Sichtbarkeit der Menüpunkte, die nicht zu einer Sammlung gehören (Issue #309). Entspricht den Rechten der Seiten. */
export type AdminMenuVisibility = {
  /** Gruppe „Verfügbarkeit“ mit dem Verfügbarkeitsbericht: Recht `report.view` (Vorgabe: Administrator und Produktmanager). */
  availability: boolean
  /** Einstellungen Verfügbarkeitsbericht (Global `availability-settings`): Recht `report-settings.manage` (Vorgabe: nur Administrator). */
  reportSettings: boolean
  /** Statusprotokoll (Sammlung `service-status-events`): Recht `statuslog.read` (Vorgabe: Administrator und Produktmanager). */
  statusLog: boolean
  /** „Alte Störungen nachrechnen“: Recht `statuslog.rebuild` (Vorgabe: nur Administrator), und nur solange die Pflege nicht abgeschaltet ist. */
  recompute: boolean
  /** Gruppe „Hilfsfunktionen“: nur sichtbar, wenn mindestens ein Punkt darin sichtbar ist. */
  helpers: boolean
}

export function adminMenuVisibility(
  user: RoleUser,
  options: { statusLogMaintenanceDisabled?: boolean; matrix?: RightMatrix } = {},
): AdminMenuVisibility {
  const disabled = options.statusLogMaintenanceDisabled ?? isStatusLogMaintenanceDisabled()
  const matrix = options.matrix ?? DEFAULT_MATRIX
  const statusLog = can(user, 'statuslog.read', matrix)
  const recompute = !disabled && can(user, 'statuslog.rebuild', matrix)
  return {
    availability: can(user, 'report.view', matrix),
    reportSettings: can(user, 'report-settings.manage', matrix),
    statusLog,
    recompute,
    helpers: statusLog || recompute,
  }
}
