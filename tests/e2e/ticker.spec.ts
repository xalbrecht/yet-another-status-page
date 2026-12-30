import { expect, type Page } from '@playwright/test'
import { test } from '../utils/test'
import { ADMIN_STORAGE_STATE, warmUpAdmin } from '../utils/admin-auth'
import { TICKER_DEFAULTS, createIncident, createService, createServiceGroup, updateTicker } from '../utils/payload-helpers'
import { DEFAULT_TIMEZONE, DEFAULT_WEEK_STARTS_ON, addZonedDays, formatDateSlug, getWeekStart } from '../../src/lib/datetime'

/**
 * Laufband und Kennzeichnung der Umgebung (Issue #398). Die Tests ändern das Global `ticker` und setzen es nach dem
 * Lauf auf die Vorgabe zurück (Laufband aus, keine Kennzeichnung).
 */
const ORIGIN = process.env.PLAYWRIGHT_BASE_URL || 'http://localhost:3000'
const LONG = 'Tagesmeldung: Heute von 18:00 bis 20:00 Uhr Wartung am Mailsystem. Die Zustellung kann sich verzögern.'
const SHORT = 'Heute Wartung ab 18:00 Uhr.'
const ticker = (page: Page) => page.getByTestId('ticker')
const env = (page: Page) => page.getByTestId('ticker-env')
const historySlug = () => formatDateSlug(addZonedDays(getWeekStart(new Date(), DEFAULT_WEEK_STARTS_ON, DEFAULT_TIMEZONE), -7, DEFAULT_TIMEZONE), DEFAULT_TIMEZONE)
const on = (extra: Record<string, unknown> = {}) => ({ ...TICKER_DEFAULTS, enabled: true, text: LONG, ...extra })
const isoIn = (ms: number) => new Date(Date.now() + ms).toISOString()

test.describe('Laufband auf der Statusseite', { tag: ['@public', '@laufband'] }, () => {
  test.describe.configure({ mode: 'serial' })

  let incidentId = ''

  test.beforeAll(async () => {
    const id = Date.now()
    const group = await createServiceGroup({ name: `Laufband Gruppe ${id}`, slug: `laufband-gruppe-${id}` })
    const service = await createService({ name: `Laufband Dienst ${id}`, slug: `laufband-dienst-${id}`, group: group.id })
    const incident = await createIncident({
      title: `Laufband Störung ${id}`,
      updates: [{ status: 'investigating', message: 'Wir prüfen.' }],
      affectedServices: [service.id],
    })
    incidentId = String(incident.shortId)
  })

  test.afterAll(async () => {
    await updateTicker(TICKER_DEFAULTS)
  })

  test('Vorgabe: ohne Einschalten erscheint nichts, auch nicht mit Text', async ({ page }) => {
    await updateTicker({ ...TICKER_DEFAULTS, text: LONG })
    await page.goto('/')
    await expect(ticker(page)).toHaveCount(0)
    await expect(env(page)).toHaveCount(0)
  })

  test('ein langer Text läuft, der Text steht einmal als Statusmeldung im Dokument', async ({ page }) => {
    await updateTicker(on({ style: 'warn' }))
    await page.goto('/')
    await expect(ticker(page)).toBeVisible()
    await expect(ticker(page)).toHaveAttribute('data-style', 'warn')
    await expect(ticker(page)).toHaveAttribute('role', 'status')
    await expect(ticker(page).locator('.ticker-track')).toHaveCount(1)
    await expect(ticker(page).locator('.ticker-copy').first()).toHaveText(LONG)
    // Nur die erste Kopie ist für Hilfsmittel sichtbar
    expect(await ticker(page).locator('.ticker-copy[aria-hidden="true"]').count()).toBeGreaterThanOrEqual(1)
    await expect(ticker(page).locator('.ticker-copy').first()).not.toHaveAttribute('aria-hidden', 'true')
    const animation = await ticker(page).locator('.ticker-track').evaluate((el) => getComputedStyle(el).animationName)
    expect(animation).toBe('ticker-run')
  })

  test('ein kurzer Text steht ruhig in der Mitte', async ({ page }) => {
    await updateTicker(on({ text: SHORT, style: 'neutral' }))
    await page.goto('/')
    await expect(ticker(page).locator('.ticker-still')).toHaveText(SHORT)
    await expect(ticker(page).locator('.ticker-track')).toHaveCount(0)
  })

  test('bei reduzierter Bewegung steht der lange Text still und nur einmal da', async ({ page }) => {
    await updateTicker(on())
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('/')
    const track = ticker(page).locator('.ticker-track')
    await expect(track).toBeVisible()
    expect(await track.evaluate((el) => getComputedStyle(el).animationName)).toBe('none')
    await expect(ticker(page).locator('.ticker-copy[aria-hidden="true"]').first()).toBeHidden()
  })

  test('jedes Häkchen gilt nur für seine Seitenart', async ({ page }) => {
    await updateTicker(on({ showOnHome: false }))
    await page.goto('/')
    await expect(ticker(page)).toHaveCount(0)
    await page.goto(`/i/${incidentId}`)
    await expect(ticker(page)).toHaveCount(1)

    await updateTicker(on({ showOnIncident: false }))
    await page.goto(`/i/${incidentId}`)
    await expect(ticker(page)).toHaveCount(0)
    await page.goto(`/history/${historySlug()}`)
    await expect(ticker(page)).toHaveCount(1)

    await updateTicker(on({ showOnHistory: false }))
    await page.goto(`/history/${historySlug()}`)
    await expect(ticker(page)).toHaveCount(0)
    await page.goto('/')
    await expect(ticker(page)).toHaveCount(1)
  })

  const TOKEN_PAGES = ['/confirm/abcdefghijklmnop', '/unsubscribe/abcdefghijklmnop', '/subscription/abcdefghijklmnop']

  test('die Hilfe und die Seiten zur Anmeldung zeigen das Laufband mit dem Häkchen „Startseite“ (#402)', async ({ page }) => {
    await updateTicker(on())
    for (const url of ['/help', '/help/lesen', ...TOKEN_PAGES]) {
      await page.goto(url)
      await expect(ticker(page), url).toHaveCount(1)
    }
  })

  test('Häkchen „Startseite“ aus blendet das Laufband auch in der Hilfe und auf den Seiten zur Anmeldung aus (#402)', async ({ page }) => {
    await updateTicker(on({ showOnHome: false }))
    for (const url of ['/help', ...TOKEN_PAGES]) {
      await page.goto(url)
      await expect(ticker(page), url).toHaveCount(0)
    }
  })

  test('Schließen in der Hilfe gilt auch auf der Startseite und auf der Bestätigungsseite (#402)', async ({ page }) => {
    await updateTicker(on({ text: `${LONG} Hilfe.` }))
    await page.goto('/help')
    await page.waitForFunction(() => Object.keys(document.querySelector('[data-testid="ticker-dismiss"]') ?? {}).some((k) => k.startsWith('__reactProps')))
    await page.getByTestId('ticker-dismiss').click()
    await expect(ticker(page)).toHaveCount(0)
    await page.goto('/')
    await expect(ticker(page)).toHaveCount(0)
    await page.goto(TOKEN_PAGES[0])
    await expect(ticker(page)).toHaveCount(0)
  })

  test('das Zeitfenster entscheidet: vorbei oder noch nicht begonnen blendet aus, gültig zeigt', async ({ page }) => {
    await updateTicker(on({ showUntil: isoIn(-60_000) }))
    await page.goto('/')
    await expect(ticker(page)).toHaveCount(0)

    await updateTicker(on({ showFrom: isoIn(3_600_000) }))
    await page.goto('/')
    await expect(ticker(page)).toHaveCount(0)

    await updateTicker(on({ showFrom: isoIn(-3_600_000), showUntil: isoIn(3_600_000) }))
    await page.goto('/')
    await expect(ticker(page)).toHaveCount(1)
  })

  test('schließen: bleibt zu bis zum Ende der Sitzung, ein neuer Text erscheint wieder', async ({ page }) => {
    await updateTicker(on())
    await page.goto('/')
    await page.waitForFunction(() => Object.keys(document.querySelector('[data-testid="ticker-dismiss"]') ?? {}).some((k) => k.startsWith('__reactProps')))
    await page.getByTestId('ticker-dismiss').click()
    await expect(ticker(page)).toHaveCount(0)
    await page.reload()
    await expect(ticker(page)).toHaveCount(0)
    await page.goto(`/i/${incidentId}`)
    await expect(ticker(page)).toHaveCount(0)

    await updateTicker(on({ text: `${LONG} Neue Meldung.` }))
    await page.goto('/')
    await expect(ticker(page)).toHaveCount(1)
  })

  test('nicht schließbar: kein Knopf', async ({ page }) => {
    await updateTicker(on({ dismissible: false }))
    await page.goto('/')
    await expect(ticker(page)).toBeVisible()
    await expect(page.getByTestId('ticker-dismiss')).toHaveCount(0)
  })

  test('Link: der ganze Text ist klickbar, ein unsicherer Link wird abgelehnt', async ({ page }) => {
    await updateTicker(on({ link: 'https://example.org/meldung' }))
    await page.goto('/')
    const link = ticker(page).locator('a[href="https://example.org/meldung"]').first()
    await expect(link).toHaveText(LONG)
    // Die Wiederholungen für das Band lassen sich nicht per Tab erreichen
    const focusable = await ticker(page).locator('a:not([tabindex="-1"])').count()
    expect(focusable).toBe(1)

    expect(await updateTicker(on({ link: 'javascript:alert(1)' }))).toBeGreaterThanOrEqual(400)
  })

  test('Tastaturfokus stoppt das Band und stellt den ersten Text, auch den Link, ins Bild', async ({ page }) => {
    await updateTicker(on({ link: 'https://example.org/meldung', dismissible: false }))
    await page.goto('/')
    await page.waitForTimeout(2500)
    const viewport = ticker(page).locator('.ticker-viewport')
    await viewport.focus()
    expect(await ticker(page).locator('.ticker-track').evaluate((el) => getComputedStyle(el).animationName)).toBe('none')
    await ticker(page).locator('a:not([tabindex="-1"])').focus()
    const link = await ticker(page).locator('a:not([tabindex="-1"])').boundingBox()
    const area = await viewport.boundingBox()
    expect(link && area && link.x >= area.x - 1 && link.x + 1 < area.x + area.width).toBe(true)
  })

  test('der Text bleibt eine Zeile, Zeilenumbrüche werden zu Leerzeichen', async ({ page }) => {
    await updateTicker(on({ text: 'Erste Zeile\nZweite Zeile' }))
    await page.goto('/')
    await expect(ticker(page).locator('.ticker-still')).toHaveText('Erste Zeile Zweite Zeile')
  })

  test('Kennzeichnung der Umgebung: eigene Zeile, unabhängig vom Laufband, nicht schließbar', async ({ page }) => {
    await updateTicker({ ...TICKER_DEFAULTS, environment: 'test' })
    await page.goto('/')
    await expect(env(page)).toHaveAttribute('data-environment', 'test')
    await expect(env(page)).toHaveText(/test system|testsystem/i)
    await expect(ticker(page)).toHaveCount(0)

    await updateTicker(on({ environment: 'dev', showUntil: isoIn(-60_000) }))
    await page.goto(`/i/${incidentId}`)
    await expect(env(page)).toHaveAttribute('data-environment', 'dev')
    await expect(env(page)).toHaveText(/development system|entwicklungssystem/i)
    await expect(page.getByRole('button', { name: /hide|ausblenden/i })).toHaveCount(0)
  })

  test('Kennzeichnung steht über dem Laufband', async ({ page }) => {
    await updateTicker(on({ environment: 'test' }))
    await page.goto('/')
    // Bis die Seite den Ladeplatzhalter ersetzt hat, steht das Laufband unsichtbar im Dokument (Issue #462)
    await expect(env(page)).toBeVisible()
    await expect(ticker(page)).toBeVisible()
    const envBox = await env(page).boundingBox()
    const tickerBox = await ticker(page).boundingBox()
    expect(envBox && tickerBox && envBox.y + envBox.height <= tickerBox.y + 1).toBe(true)
  })
})

test.describe('Laufband im Admin-Bereich', { tag: ['@admin', '@laufband'] }, () => {
  test.describe.configure({ mode: 'serial', timeout: 120_000 })
  test.use({ storageState: ADMIN_STORAGE_STATE, extraHTTPHeaders: { Origin: ORIGIN } })

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(240000)
    const page = await browser.newPage({ storageState: ADMIN_STORAGE_STATE })
    await warmUpAdmin(page)
    await page.close()
  })

  test.afterAll(async () => {
    await updateTicker(TICKER_DEFAULTS)
  })

  test('Laufband und Kennzeichnung stehen über der Oberfläche, das Häkchen für den Admin-Bereich schaltet nur das Laufband', async ({ page }) => {
    await updateTicker(on({ environment: 'test' }))
    await page.goto('/admin', { waitUntil: 'load' })
    await expect(ticker(page)).toBeVisible({ timeout: 60_000 })
    await expect(env(page)).toBeVisible()

    await updateTicker(on({ environment: 'test', showOnAdmin: false }))
    await page.goto('/admin', { waitUntil: 'load' })
    await expect(env(page)).toBeVisible({ timeout: 60_000 })
    await expect(ticker(page)).toHaveCount(0)
  })

  test('die Einstellungsseite bietet alle Felder und speichert', async ({ page }) => {
    await updateTicker(TICKER_DEFAULTS)
    await page.goto('/admin/globals/ticker', { waitUntil: 'load' })
    await expect(page.locator('#field-text')).toBeVisible({ timeout: 60_000 })
    for (const name of ['enabled', 'text', 'style', 'speed', 'showOnHome', 'showOnIncident', 'showOnHistory', 'showOnAdmin', 'dismissible', 'showFrom', 'showUntil', 'link', 'environment']) {
      await expect(page.locator(`#field-${name}`), name).toHaveCount(1)
    }
    await page.waitForFunction(() => Object.keys(document.querySelector('#field-text') ?? {}).some((k) => k.startsWith('__reactProps')))
    await page.locator('#field-text').fill(LONG)
    await page.locator('#field-enabled').check()
    await page.getByRole('button', { name: /^(Save|Speichern)$/ }).click()
    await expect(page.getByText(/updated successfully|erfolgreich/i).first()).toBeVisible({ timeout: 30_000 })

    const other = await page.context().browser()!.newPage()
    await other.goto(`${ORIGIN}/`)
    await expect(other.getByTestId('ticker').locator('.ticker-copy').first()).toHaveText(LONG)
    await other.close()
  })
})
