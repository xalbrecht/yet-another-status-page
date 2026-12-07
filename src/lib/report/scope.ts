import { DEFAULT_MATRIX, scopeOf, type RightMatrix } from '@/lib/rights'
import type { AreaMap, GroupScope, RoleUser } from '@/lib/roles'

/**
 * Dienstgruppen, die ein Benutzer im Verfügbarkeitsbericht sieht: Admin alle, Produktmanager seinen Bereich.
 * Ohne Benutzer (anonyme Anfrage im Testmodus) gilt wie bisher alles.
 */
export const reportScopeOf = (user: RoleUser, matrix: RightMatrix = DEFAULT_MATRIX, areas: AreaMap = {}): GroupScope =>
  user ? scopeOf(user, 'report.view', matrix, areas) : 'all'
