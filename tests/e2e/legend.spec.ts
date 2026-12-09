import { expect } from '@playwright/test'
import { test } from '../utils/test'
import { createIncident, createService, createServiceGroup, updateSettings } from '../utils/payload-helpers'
import { DEFAULT_TIMEZONE, DEFAULT_WEEK_STARTS_ON, addZonedDays, formatDateSlug, getWeekStart } from '../../src/lib/datetime'

/**
 * Legende der Störungsstufen (Issue #349): Platz und Seiten, an denen sie erscheint.
 * Die Tests ändern die Website-Einstellungen und setzen sie nach dem Lauf auf die Vorgabe zurück.
 */
const DEFAULTS = { lagebildVariant: 'off', legendPlacement: 'card', legendOnHome: true, legendOnIncident: true, legendOnHistory: true }
const legend = (page: import('@playwright/test').Page) => page.getByTestId('status-legend')
const historySlug = () => formatDateSlug(addZonedDays(getWeekStart(new Date(), DEFAULT_WEEK_STARTS_ON, DEFAULT_TIMEZONE), -7, DEFAULT_TIMEZONE), DEFAULT_TIMEZONE)

test.describe('Legende der Stufen', { tag: ['@public', '@statusseite'] }, () => {
  test.describe.configure({ mode: 'serial' })

  let incidentId = ''

  test.beforeAll(async () => {
    const id = Date.now()
    const group = await createServiceGroup({ name: `Legende Gruppe ${id}`, slug: `legende-gruppe-${id}` })
    const service = await createService({ name: `Legende Dienst ${id}`, slug: `legende-dienst-${id}`, group: group.id })
    const incident = await createIncident({
      title: `Legende Störung ${id}`,
      updates: [{ status: 'investigating', message: 'Wir prüfen.' }],
      affectedServices: [service.id],
    })
    incidentId = String(incident.shortId)
  })

  test.afterAll(async () => {
    await updateSettings(DEFAULTS)
  })

  test('Vorgabe: Karte mit Erklärung auf Startseite, Störung und Verlauf, auch ohne Lagebild und mit Lagebild', async ({ page }) => {
    for (const variant of ['off', 'a']) {
      await updateSettings({ ...DEFAULTS, lagebildVariant: variant })
      await page.goto('/')
      await expect(legend(page)).toHaveAttribute('data-variant', 'card')
      await expect(legend(page).getByText(/noticeably slower|spürbar langsamer/)).toBeVisible()
    }
    await page.goto(`/i/${incidentId}`)
    await expect(legend(page)).toHaveAttribute('data-variant', 'card')
    await page.goto(`/history/${historySlug()}`)
    await expect(legend(page)).toHaveAttribute('data-variant', 'card')
  })

  test('jedes Häkchen gilt nur für seine Seitenart', async ({ page }) => {
    await updateSettings({ ...DEFAULTS, legendOnHome: false })
    await page.goto('/')
    await expect(legend(page)).toHaveCount(0)
    await page.goto(`/i/${incidentId}`)
    await expect(legend(page)).toHaveCount(1)

    await updateSettings({ ...DEFAULTS, legendOnIncident: false })
    await page.goto(`/i/${incidentId}`)
    await expect(legend(page)).toHaveCount(0)
    await page.goto(`/history/${historySlug()}`)
    await expect(legend(page)).toHaveCount(1)

    await updateSettings({ ...DEFAULTS, legendOnHistory: false })
    await page.goto(`/history/${historySlug()}`)
    await expect(legend(page)).toHaveCount(0)
    await page.goto('/')
    await expect(legend(page)).toHaveCount(1)
  })

  test('Namen sichtbar, die Erklärung klappt per Knopf auf und zu', async ({ page }) => {
    await updateSettings({ ...DEFAULTS, legendPlacement: 'compact' })
    await page.goto('/')
    const box = legend(page)
    await expect(box).toHaveAttribute('data-variant', 'compact')
    await expect(box.getByRole('list').first().getByText(/Severe Outage|Schwerer Ausfall/)).toBeVisible()
    const button = box.getByRole('button')
    await expect(button).toHaveAttribute('aria-expanded', 'false')
    await expect(box.getByText(/The service is not usable for users|nicht nutzbar/)).toBeHidden()
    await button.click()
    await expect(button).toHaveAttribute('aria-expanded', 'true')
    await expect(box.getByText(/The service is not usable for users|nicht nutzbar/)).toBeVisible()
    await button.click()
    await expect(box.getByText(/The service is not usable for users|nicht nutzbar/)).toBeHidden()
  })

  test('Box in der rechten Spalte nur mit Lagebild, sonst Karte', async ({ page }) => {
    await updateSettings({ ...DEFAULTS, legendPlacement: 'side', lagebildVariant: 'a' })
    await page.goto('/')
    await expect(legend(page)).toHaveAttribute('data-variant', 'side')
    await expect(page.getByTestId('status-layout').getByTestId('status-legend')).toHaveCount(1)
    await page.goto(`/i/${incidentId}`)
    await expect(legend(page)).toHaveAttribute('data-variant', 'card')

    await updateSettings({ ...DEFAULTS, legendPlacement: 'side', lagebildVariant: 'off' })
    await page.goto('/')
    await expect(legend(page)).toHaveAttribute('data-variant', 'card')
  })
})
