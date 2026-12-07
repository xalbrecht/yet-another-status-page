import { expect, request as pwRequest, type APIRequestContext } from '@playwright/test'
import { test } from '../utils/test'
import { ADMIN_STORAGE_STATE } from '../utils/admin-auth'

/**
 * Einstellungen Verfügbarkeitsbericht (Issue #312): Zielwert, Darstellung und die Regeln für alte Störungen stehen im
 * Global `availability-settings`, nicht mehr in den Website-Einstellungen. Nur Administratoren lesen und ändern sie.
 */
const ORIGIN = process.env.PLAYWRIGHT_BASE_URL || 'http://localhost:3000'
test.use({ storageState: ADMIN_STORAGE_STATE, extraHTTPHeaders: { Origin: ORIGIN } })

const PASSWORD = 'e2e-bericht-Passwort-1'
const unique = () => `${Date.now()}-${Math.floor(Math.random() * 1e6)}`
const URL_PATH = '/api/globals/availability-settings'
type Rule = { field: string; match: string; classification: string; words: string }
type StoredSettings = { availabilityTarget: number; reportHeatEndedStyle: string; reportSheetActiveStyle: string; classificationRules: Array<Rule & { id: string }> }
const RULES: Rule[] = [
  { field: 'title', match: 'contains', classification: 'maintenance', words: 'wartung, wartungsarbeiten' },
  { field: 'updates', match: 'starts', classification: 'major', words: 'komplett ausgefallen' },
  { field: 'title', match: 'starts', classification: 'none', words: 'test' },
]
const save = (request: APIRequestContext, data: Record<string, unknown>) => request.post(URL_PATH, { data })
const read = async (request: APIRequestContext) => (await (await request.get(`${URL_PATH}?depth=0`)).json()) as StoredSettings

test.describe('Einstellungen Verfügbarkeitsbericht', { tag: ['@admin', '@bericht'] }, () => {
  test.describe.configure({ mode: 'serial' })
  test.afterAll(async ({ request }) => {
    await save(request, { availabilityTarget: 99, reportHeatEndedStyle: 'label', reportSheetActiveStyle: 'marks', classificationRules: [] })
  })

  test('Zielwert, beide Darstellungen und die Regeln samt Reihenfolge bleiben erhalten', async ({ request }) => {
    expect((await save(request, { availabilityTarget: 99.5, reportHeatEndedStyle: 'hatch', reportSheetActiveStyle: 'hints', classificationRules: RULES })).status()).toBe(200)
    const stored = await read(request)
    expect(stored.availabilityTarget).toBe(99.5)
    expect(stored.reportHeatEndedStyle).toBe('hatch')
    expect(stored.reportSheetActiveStyle).toBe('hints')
    expect(stored.classificationRules.map(({ field, match, classification, words }) => ({ field, match, classification, words }))).toEqual(RULES)
  })

  test('die Website-Einstellungen enthalten die vier Felder nicht mehr', async ({ request }) => {
    const settings = (await (await request.get('/api/globals/settings?depth=0')).json()) as Record<string, unknown>
    for (const name of ['availabilityTarget', 'reportHeatEndedStyle', 'reportSheetActiveStyle', 'classificationRules']) {
      expect(settings, name).not.toHaveProperty(name)
    }
  })

  test('der Administrator sieht die Seite, mit Verweis auf die Nachrechnung', async ({ page }) => {
    await page.goto('/admin/globals/availability-settings', { waitUntil: 'load', timeout: 120000 })
    await expect(page.locator('[data-testid="recalculate-link"] a[href="/admin/protokoll-pflege"]')).toBeVisible({ timeout: 60000 })
  })

  test('die Nachrechnung verweist auf die neue Seite', async ({ page }) => {
    await page.goto('/admin/protokoll-pflege', { waitUntil: 'load', timeout: 120000 })
    await expect(page.locator('a[href="/admin/globals/availability-settings"]').first()).toBeVisible({ timeout: 60000 })
    await expect(page.getByTestId('rule-count')).toContainText(String(RULES.length))
  })

  for (const role of ['servicedesk', 'produktmanager'] as const) {
    test(`${role}: kein Lesen und kein Ändern, auch nicht über die Schnittstelle`, async ({ request }) => {
      const email = `bericht-${role}-${unique()}@example.com`
      const created = await request.post('/api/users', { data: { email, password: PASSWORD, roles: [role], assignments: [{ role, areas: ['all'] }] } })
      expect(created.status()).toBe(201)
      const id = (await created.json()).doc.id as number
      const client = await pwRequest.newContext({ baseURL: ORIGIN, extraHTTPHeaders: { Origin: ORIGIN } })
      try {
        expect((await client.post('/api/users/login', { data: { email, password: PASSWORD } })).status()).toBe(200)
        expect((await client.get(URL_PATH)).status()).toBe(403)
        expect((await save(client, { availabilityTarget: 50 })).status()).toBe(403)
        expect((await read(request)).availabilityTarget).toBe(99.5)
      } finally {
        await client.dispose()
        await request.delete(`/api/users/${id}`)
      }
    })
  }
})
