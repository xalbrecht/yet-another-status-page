import { expect } from '@playwright/test'
import { test } from '../utils/test'
import { createMaintenance, createService, createServiceGroup, updateService } from '../utils/payload-helpers'

/**
 * Wartungsleiste (Issue #217): Unter dem Statusbanner steht eine zweite, blaue Leiste, solange ein angezeigter Dienst in
 * einer laufenden Wartung steht. Sie zählt die Dienste mit und ohne erwartete Einschränkung. Das Banner bleibt unverändert.
 * Die Testdaten sind geteilt, deshalb prüfen die Tests Texte und Zeilen, keine Gesamtzahlen (die decken die Unit-Tests ab).
 * Die Testumgebung läuft auf Englisch.
 */
const HOUR = 3600_000
const iso = (offsetMs: number) => new Date(Date.now() + offsetMs).toISOString()

async function setup(label: string) {
  const id = Date.now()
  const group = await createServiceGroup({ name: `Leiste ${label} ${id}`, icon: 'Server' })
  const service = await createService({ name: `Leistendienst ${label} ${id}`, group: group.id })
  return { service }
}

const running = (serviceId: number, affectsService: boolean) =>
  createMaintenance({
    title: `Leiste ${Date.now()}`,
    status: 'in_progress',
    scheduledStartAt: iso(-HOUR),
    scheduledEndAt: iso(HOUR),
    affectedServices: [serviceId],
    affectsService,
  })

test.describe('Wartungsleiste', { tag: ['@public', '@wartungen'] }, () => {
  test('laufende Wartung mit Auswirkung: Leiste nennt Einschränkungen, Marke den Zusatz', async ({ page }) => {
    const { service } = await setup('mit')
    await running(service.id, true)

    await page.goto('/')
    await expect(page.getByTestId('maintenance-bar')).toContainText('Maintenance in progress')
    await expect(page.getByTestId('maintenance-bar')).toContainText(/with expected restrictions/)
    const row = page.getByTestId('service-row').filter({ hasText: service.name })
    await expect(row.getByTestId('service-maintenance')).toContainText(/Maintenance until .*, restricted availability/)
  })

  test('laufende Wartung ohne Auswirkung: Leiste zählt den Dienst ohne Einschränkung, Marke ohne Zusatz', async ({ page }) => {
    const { service } = await setup('ohne')
    await running(service.id, false)

    await page.goto('/')
    await expect(page.getByTestId('maintenance-bar')).toContainText(/without restrictions/)
    const row = page.getByTestId('service-row').filter({ hasText: service.name })
    await expect(row.getByTestId('service-maintenance')).toContainText(/Maintenance until/)
    await expect(row.getByTestId('service-maintenance')).not.toContainText('restricted availability')
  })

  test('bevorstehende Wartung zeigt am Dienst keinen Zusatz „restricted availability“', async ({ page }) => {
    const { service } = await setup('bald')
    await createMaintenance({
      title: `Bald ${Date.now()}`,
      status: 'upcoming',
      scheduledStartAt: iso(2 * HOUR),
      scheduledEndAt: iso(4 * HOUR),
      affectedServices: [service.id],
      affectsService: true,
    })

    await page.goto('/')
    const row = page.getByTestId('service-row').filter({ hasText: service.name })
    // Die Marke ist da (bevorstehend: „Maintenance <Beginn> – <Ende>“), aber ohne den Zusatz einer laufenden Wartung
    await expect(row.getByTestId('service-maintenance')).toContainText(/^\s*Maintenance /)
    await expect(row.getByTestId('service-maintenance')).not.toContainText('restricted availability')
  })

  test('vorzeitig auf „In Arbeit“ gesetzte Wartung mit Beginn in drei Tagen erscheint trotzdem', async ({ page }) => {
    const { service } = await setup('vorgezogen')
    await createMaintenance({
      title: `Vorgezogen ${Date.now()}`,
      status: 'in_progress',
      scheduledStartAt: iso(72 * HOUR),
      scheduledEndAt: iso(76 * HOUR),
      affectedServices: [service.id],
    })

    await page.goto('/')
    const row = page.getByTestId('service-row').filter({ hasText: service.name })
    await expect(row.getByTestId('service-maintenance')).toContainText(/Maintenance until/)
    await expect(page.getByTestId('maintenance-bar')).toBeVisible()
  })

  test('Wartung mit Auswirkung und Störung: Dienst behält seinen Zustand, Leiste bleibt sichtbar', async ({ page }) => {
    const { service } = await setup('stoerung')
    await updateService(service.id, { status: 'partial' })
    await running(service.id, true)

    await page.goto('/')
    // Der Text des Banners hängt von allen Diensten der geteilten Testdaten ab (andere Tests lassen „major“ zurück),
    // deshalb zählt hier der Zustand des eigenen Dienstes: Die Wartung ändert ihn nicht.
    await expect(page.getByTestId('maintenance-bar')).toBeVisible()
    const row = page.getByTestId('service-row').filter({ hasText: service.name })
    await expect(row).toContainText('Partial Outage')
    await expect(row.getByTestId('service-maintenance')).toContainText(/restricted availability/)
  })
})
