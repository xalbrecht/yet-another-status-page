import { expect, type Page } from '@playwright/test'
import { test } from '../utils/test'
import { ADMIN_STORAGE_STATE, warmUpAdmin } from '../utils/admin-auth'
import { createIncident } from '../utils/payload-helpers'

/**
 * Vereinfachte Formulare (Issue #460): Selten gebrauchte Angaben liegen eingeklappt am Ende, Kurz-ID und Zeitpunkt der
 * Behebung erscheinen erst beim gespeicherten Datensatz. Die Prüfungen nehmen deutsche wie englische Texte an.
 */
const HEADER = /More options|Weitere Optionen/

test.describe('Formulare: weitere Optionen', { tag: ['@admin', '@stoerungen', '@wartungen'] }, () => {
  test.use({ storageState: ADMIN_STORAGE_STATE })

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(240000)
    const page = await browser.newPage({ storageState: ADMIN_STORAGE_STATE })
    await warmUpAdmin(page)
    await page.close()
  })

  const header = (page: Page) => page.locator('.collapsible__toggle-wrap', { hasText: HEADER })
  const toggle = (page: Page) => header(page).locator('button.collapsible__toggle')

  test('neue Störung: Empfänger eingeklappt, Kurz-ID und Behebungszeit fehlen', async ({ page }) => {
    await page.goto('/admin/collections/incidents/create')
    await expect(header(page)).toBeVisible()
    await expect(header(page)).toContainText(/who is notified|wer benachrichtigt wird/)
    await expect(page.locator('#field-audience')).toBeHidden()
    await expect(page.locator('#field-status')).toBeVisible()
    await expect(page.locator('#field-shortId')).toHaveCount(0)
    await expect(page.locator('#field-resolvedAt')).toHaveCount(0)
    await toggle(page).click()
    await expect(page.locator('#field-audience')).toBeVisible()
  })

  test('neue Wartung: auch die Schalter nach Zeitplan sind eingeklappt', async ({ page }) => {
    await page.goto('/admin/collections/maintenances/create')
    await expect(header(page)).toContainText(/automatic start and completion|automatischer Beginn und Abschluss/)
    await expect(page.locator('#field-autoStartOnSchedule')).toBeHidden()
    await toggle(page).click()
    await page.locator('#field-autoStartOnSchedule').uncheck()
    await expect(header(page)).toContainText(/No automatic start|Kein automatischer Beginn/)
  })

  test('gespeicherte Störung: Kurz-ID sichtbar, Status folgt dem letzten Update', async ({ page }) => {
    const incident = await createIncident({
      title: `Optionen Störung ${Date.now()}`,
      updates: [{ status: 'investigating', message: 'Prüfung läuft' }],
    })
    await page.goto(`/admin/collections/incidents/${incident.id}`)
    await expect(page.locator('#field-shortId')).toBeVisible()
    const sidebar = page.locator('#field-status')
    await expect(sidebar).toContainText(/Investigating|Wird untersucht/)

    // Ohne Speichern: Die Seitenleiste zeigt den Status des letzten Updates im Formular
    const update = page.locator('#field-updates__0__status')
    await update.locator('.rs__control').click()
    await update.locator('.rs__option', { hasText: /^(Resolved|Behoben)$/ }).click()
    await expect(sidebar).toContainText(/Resolved|Behoben/)

    // Eine neue Zeile ohne Status leert die Anzeige nicht, mit Status gilt sie, nach dem Löschen wieder die erste
    await page.locator('#field-updates button.array-field__add-row').click()
    const second = page.locator('#field-updates__1__status')
    await expect(second).toBeVisible()
    await expect(sidebar).toContainText(/Resolved|Behoben/)
    await second.locator('.rs__control').click()
    await second.locator('.rs__option', { hasText: /^(Monitoring|Wird beobachtet)$/ }).click()
    await expect(sidebar).toContainText(/Monitoring|Wird beobachtet/)
    await page.locator('#updates-row-1 .array-actions__button').click()
    await page.locator('.popup__content .array-actions__remove:visible').click()
    await expect(second).toHaveCount(0)
    await expect(sidebar).toContainText(/Resolved|Behoben/)
    // Speichern: Nach dem Neuladen zeigt die Seitenleiste denselben Status, und es bleibt keine Dokumentsperre
    const saved = page.waitForResponse((r) => r.request().method() === 'PATCH' && r.url().includes(`/api/incidents/${incident.id}`))
    await page.locator('#action-save').click()
    expect((await saved).ok()).toBe(true)
    await page.reload()
    await expect(sidebar).toContainText(/Resolved|Behoben/)
    await expect(page.locator('#field-resolvedAt')).toBeVisible()
  })

  test('ein Fehler im eingeklappten Abschnitt bleibt sichtbar', async ({ page, request }) => {
    const title = `Optionen Fehler ${Date.now()}`
    await page.goto('/admin/collections/incidents/create')
    await page.locator('#field-title').fill(title)
    await page.locator('#field-updates button.array-field__add-row').click()
    const update = page.locator('#field-updates__0__status')
    await update.locator('.rs__control').click()
    await update.locator('.rs__option', { hasText: /^(Investigating|Wird untersucht)$/ }).click()
    await page.locator('#field-updates__0__message').fill('Prüfung läuft')
    await toggle(page).click()
    await page.locator('#field-audience .rs__control').click()
    await page.locator('#field-audience .rs__option', { hasText: /Selected|Ausgewählte/ }).click()
    await toggle(page).click()
    await expect(page.locator('#field-audience')).toBeHidden()

    await page.locator('#action-save').click()
    await expect(header(page)).toContainText(/Notifies a chosen audience|Benachrichtigt ausgewählte Empfänger/)
    await expect(header(page).locator('xpath=ancestor::div[contains(@class,"collapsible")][1]')).toHaveClass(/error/)
    const found = await (await request.get(`/api/incidents?where[title][equals]=${encodeURIComponent(title)}`)).json()
    expect(found.totalDocs).toBe(0)
  })
})
