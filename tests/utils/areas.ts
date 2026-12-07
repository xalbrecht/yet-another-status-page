import { expect, type APIRequestContext } from '@playwright/test'

/**
 * Legt einen Bereich (Issue #328) mit den Dienstgruppen `groups` an und liefert seine Kennung.
 * `admin` ist eine Sitzung des Admins: Bereiche legt nur er an.
 */
export async function createArea(admin: APIRequestContext, groups: number[], name = 'E2E-Bereich'): Promise<string> {
  const id = `e2e-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`
  const response = await admin.post('/api/areas', { data: { id, name: `${name} ${id}`, groups } })
  expect(response.status(), await response.text()).toBe(201)
  return id
}
