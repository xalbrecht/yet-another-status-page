import { expect, type Page } from '@playwright/test'
import { test } from '../utils/test'
import { ADMIN_STORAGE_STATE, warmUpAdmin } from '../utils/admin-auth'
import { createIncident, createService, createServiceGroup, updateService, updateSettings } from '../utils/payload-helpers'

/**
 * Eigene Statusnamen aus den Einstellungen (Issue #458). Ein leeres Feld zeigt den Text der Sprachdatei.
 * Die Prüfungen nehmen deutsche wie englische Texte an.
 */
const EMPTY = {
  service: { operational: '', degraded: '', partial: '', major: '', maintenance: '' },
  incident: { investigating: '', identified: '', monitoring: '', resolved: '', ongoing: '' },
  maintenance: { upcoming: '', in_progress: '', completed: '', cancelled: '' },
}

test.describe('Eigene Statusnamen', { tag: ['@public', '@statusseite', '@lagebild'] }, () => {
  test.describe.configure({ mode: 'serial' })

  const id = Date.now()
  const groupName = `Namen Gruppe ${id}`
  const serviceName = `Namen Dienst ${id}`
  let serviceId: number

  test.beforeAll(async () => {
    await updateSettings({ statusLabels: EMPTY, lagebildVariant: 'off' })
    const group = await createServiceGroup({ name: groupName, icon: 'Server' })
    const service = await createService({ name: serviceName, group: group.id })
    serviceId = service.id
    await updateService(serviceId, { status: 'degraded' })
    await createIncident({
      title: `Namen Störung ${id}`,
      updates: [{ status: 'investigating', message: 'Prüfung läuft' }],
    })
  })

  test.afterAll(async () => {
    await updateService(serviceId, { status: 'operational' })
    await updateSettings({ statusLabels: EMPTY, lagebildVariant: 'off' })
  })

  // Liste: Die Gruppe ist aufgeklappt, weil ein Dienst gestört ist
  const listGroup = (page: Page) => page.getByRole('main').locator('div.animate-fade-in', { hasText: groupName }).first()

  test('leere Felder zeigen den Text der Sprachdatei', async ({ page }) => {
    await updateSettings({ statusLabels: EMPTY })
    await page.goto('/')
    await expect(listGroup(page).getByText(/^(Impairment|Beeinträchtigung)$/).first()).toBeVisible()
    await expect(page.getByRole('main')).not.toContainText('E2E-Langsam')
  })

  test('eigene Namen wirken auf Liste, Legende, Störung und Feed', async ({ page, request }) => {
    await updateSettings({
      statusLabels: { ...EMPTY, service: { degraded: 'E2E-Langsam' }, incident: { investigating: 'E2E-Pruefung' } },
    })
    await page.goto('/')
    await expect(listGroup(page).getByText('E2E-Langsam').first()).toBeVisible()
    // Legende und Dienst zeigen denselben Namen, der Text der Sprachdatei steht nirgends mehr
    await expect(page.getByRole('main').getByText(/^(Impairment|Beeinträchtigung)$/)).toHaveCount(0)
    await expect(page.getByRole('main').getByText('E2E-Pruefung').first()).toBeVisible()
    const feed = await (await request.get('/feed.atom')).text()
    expect(feed).toContain('E2E-Pruefung')
  })

  test('im Lagebild wirkt ein neuer Name trotz Zwischenspeicher sofort', async ({ page }) => {
    await updateSettings({ statusLabels: EMPTY, lagebildVariant: 'a' })
    await page.goto('/')
    const view = page.getByTestId('lagebild-a')
    await expect(view.getByText(new RegExp(`(Impairment|Beeinträchtigung): ${groupName}`)).first()).toBeVisible()

    await updateSettings({ statusLabels: { ...EMPTY, service: { degraded: 'E2E-Traege' } } })
    await page.goto('/')
    await expect(view.getByText(`E2E-Traege: ${groupName}`).first()).toBeVisible()
  })

  test('die Schnittstelle liefert weiter die festen Werte', async ({ request }) => {
    await updateSettings({ statusLabels: { ...EMPTY, service: { degraded: 'E2E-Langsam' } } })
    const body = await (await request.get('/api/v1/services')).text()
    expect(body).toContain('"degraded"')
    expect(body).not.toContain('E2E-Langsam')
  })
})

test.describe('Einstellungen: Statusnamen', { tag: ['@admin', '@system'] }, () => {
  test.use({ storageState: ADMIN_STORAGE_STATE })

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(240000)
    const page = await browser.newPage({ storageState: ADMIN_STORAGE_STATE })
    await warmUpAdmin(page)
    await page.close()
  })

  test('leere Felder zeigen den Text der Sprachdatei als Platzhalter', async ({ page }) => {
    await updateSettings({ statusLabels: EMPTY })
    await page.goto('/admin/globals/settings')
    await page.getByRole('button', { name: /^(Appearance|Erscheinungsbild)$/ }).click()
    const field = page.locator('input#field-statusLabels__service__degraded')
    await expect(field).toHaveValue('')
    await expect(field).toHaveAttribute('placeholder', /^(Impairment|Beeinträchtigung)$/)
  })
})
