import { DEFAULT_MATRIX, can, scopeOf, type RightMatrix } from '@/lib/rights'
import type { AreaMap, GroupScope, RoleUser } from '@/lib/roles'

/** Art einer Meldung im Assistenten „Neu erstellen mit Vorlage“. */
export type WizardKind = 'incident' | 'maintenance'

/**
 * Was ein Konto im Assistenten anlegen darf (Issue #285). Die Rechte folgen den Sammlungen:
 * Störungen legen Admin und ServiceDesk an, Wartungen zusätzlich der Produktmanager.
 * Die Bereiche gelten je Art: Hat ein Konto beide Rollen, gilt für Störungen nur der Bereich des ServiceDesk.
 */
export function wizardAccess(user: RoleUser, matrix: RightMatrix = DEFAULT_MATRIX, areas: AreaMap = {}): { kinds: WizardKind[]; incidentScope: GroupScope; maintenanceScope: GroupScope } {
  const kinds: WizardKind[] = []
  if (can(user, 'incidents.write', matrix)) kinds.push('incident')
  if (can(user, 'maintenances.write', matrix)) kinds.push('maintenance')
  return {
    kinds,
    incidentScope: scopeOf(user, 'incidents.write', matrix, areas),
    maintenanceScope: scopeOf(user, 'maintenances.write', matrix, areas),
  }
}

/** Die gewünschte Art, wenn sie erlaubt ist, sonst die erste erlaubte. */
export function wizardKind(requested: unknown, allowed: readonly WizardKind[]): WizardKind {
  return allowed.find((kind) => kind === requested) ?? allowed[0]
}
