import { test, expect, type Page } from '@playwright/test'
import { ADMIN_STORAGE_STATE, resetAdminPreferences, warmUpAdmin } from '../utils/admin-auth'
import { updateSettings } from '../utils/payload-helpers'

/**
 * Website-Einstellungen als Reiter (Issue #310). Die Reiter sind unbenannt: Feldnamen und gespeicherte Werte bleiben.
 * Geprüft wird, dass jedes Feld unter dem richtigen Reiter erreichbar ist, dass Speichern keinen anderen Wert ändert
 * und dass die Felder, die von einer Auswahl abhängen, erscheinen und verschwinden. Sprache: Englisch oder Deutsch.
 */
const ORIGIN = process.env.PLAYWRIGHT_BASE_URL || 'http://localhost:3000'
test.use({ storageState: ADMIN_STORAGE_STATE, extraHTTPHeaders: { Origin: ORIGIN } })

/** Reiter (englisch, deutsch) und die Felder darin, wie im Issue. */
const TABS: Array<{ label: RegExp; fields: string[] }> = [
  { label: /^(General|Allgemein)$/, fields: ['siteName', 'siteDescription', 'footerText', 'metaTitle', 'metaDescription', 'historyMetaTitle', 'historyMetaDescription'] },
  { label: /^(Start page|Startseite)$/, fields: ['lagebildVariant', 'maintenanceTerminalRetentionHours'] },
  { label: /^(Refresh|Aktualisierung)$/, fields: ['autoRefreshMinutes'] },
  { label: /^(Appearance|Erscheinungsbild)$/, fields: ['favicon', 'logoLight', 'logoDark'] },
  { label: /^(Localization|Lokalisierung)$/, fields: ['timezone', 'locale', 'weekStartsOn'] },
  { label: /^(Status message|Statusmeldung)$/, fields: ['maintenanceModeEnabled', 'customStatusMessage'] },
  { label: /^(Availability report|Verfügbarkeitsbericht)$/, fields: ['availabilityTarget', 'reportHeatEndedStyle', 'reportSheetActiveStyle', 'classificationRules'] },
]

const tabButton = (page: Page, label: RegExp) => page.locator('.tabs-field__tab-button', { hasText: label })
// Das Textfeld mit Formatierung (footerText) trägt keine Feld-ID, es steht als Editor im Feld
const field = (page: Page, name: string) => (name === 'footerText' ? page.locator('.rich-text-lexical').first() : page.locator(`#field-${name}`))

async function openSettings(page: Page) {
  await page.goto('/admin/globals/settings', { waitUntil: 'load' })
  await expect(page.locator('.tabs-field__tabs')).toBeVisible({ timeout: 60000 })
  await page.waitForFunction(() => Object.keys(document.querySelector('.tabs-field__tab-button') ?? {}).some((k) => k.startsWith('__reactProps')))
}

test.describe('Admin: Website-Einstellungen in Reitern', { tag: ['@admin', '@system'] }, () => {
  test.describe.configure({ mode: 'serial', timeout: 120_000 })

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(240000)
    const page = await browser.newPage({ storageState: ADMIN_STORAGE_STATE })
    await warmUpAdmin(page)
    await page.close()
  })

  // Payload merkt sich je Benutzer, welche Abschnitte zu sind: vor jedem Test auf den Ausgangszustand
  test.beforeEach(async ({ request }) => { await resetAdminPreferences(request) })

  test('sieben Reiter, jedes Feld steht unter seinem Reiter', async ({ page }) => {
    await updateSettings({ lagebildVariant: 'a', autoRefreshMinutes: 'off' })
    await openSettings(page)
    await expect(page.locator('.tabs-field__tab-button')).toHaveCount(TABS.length)
    for (const tab of TABS) {
      await tabButton(page, tab.label).click()
      // Die Felder der Suchmaschinen stehen in einem zugeklappten Abschnitt unter „Allgemein“
      if (tab.fields.includes('metaTitle')) await page.locator('button.collapsible__toggle--collapsed:visible').first().click()
      for (const name of tab.fields) await expect(field(page, name), `${tab.label} → ${name}`).toBeVisible()
    }
    // Felder, die nur bei Lagebild A und B wirken, stehen unter „Startseite“
    await tabButton(page, TABS[1].label).click()
    for (const name of ['lagebildPeriodDays', 'lagebildBarHours', 'statusBoxEntries', 'statusBoxContent', 'statusBoxesPlacement']) {
      await expect(field(page, name)).toBeVisible()
    }
  })

  test('Speichern ändert keinen anderen Wert', async ({ page, request }) => {
    const before = (await (await request.get('/api/globals/settings?depth=0')).json()) as Record<string, unknown>
    await openSettings(page)
    const name = field(page, 'siteName')
    const original = await name.inputValue()
    await name.fill(`${original} Reiter`)
    await page.locator('#action-save').click()
    await expect.poll(async () => ((await (await request.get('/api/globals/settings?depth=0')).json()) as { siteName: string }).siteName).toBe(`${original} Reiter`)
    const after = (await (await request.get('/api/globals/settings?depth=0')).json()) as Record<string, unknown>
    const strip = ({ updatedAt: _u, siteName: _s, ...rest }: Record<string, unknown>) => rest
    expect(strip(after)).toEqual(strip(before))
    await updateSettings({ siteName: original })
  })

  test('Reiter Aktualisierung: Zwischenspeicher nur bei „Aus“', async ({ page }) => {
    await updateSettings({ lagebildVariant: 'a', autoRefreshMinutes: 'off' })
    await openSettings(page)
    await tabButton(page, TABS[2].label).click()
    await expect(field(page, 'lagebildCacheMinutes')).toBeVisible()
    await updateSettings({ autoRefreshMinutes: '5' })
    await openSettings(page)
    await tabButton(page, TABS[2].label).click()
    await expect(field(page, 'lagebildCacheMinutes')).toHaveCount(0)
    await expect(field(page, 'autoRefreshShowInterval')).toBeVisible()
    await updateSettings({ autoRefreshMinutes: 'off' })
  })

  test('Reiter Startseite: Felder für das Lagebild sind bei „Liste (Original)“ ausgeblendet', async ({ page }) => {
    await updateSettings({ lagebildVariant: 'off' })
    await openSettings(page)
    await tabButton(page, TABS[1].label).click()
    await expect(field(page, 'lagebildVariant')).toBeVisible()
    await expect(field(page, 'maintenanceTerminalRetentionHours')).toBeVisible()
    for (const name of ['lagebildPeriodDays', 'lagebildBarHours', 'statusBoxEntries', 'statusBoxContent', 'statusBoxesPlacement']) {
      await expect(field(page, name)).toHaveCount(0)
    }
    await updateSettings({ lagebildVariant: 'a' })
  })
})
