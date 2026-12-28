import { expect, type APIRequestContext, type Page } from '@playwright/test'
import { test } from '../utils/test'

/**
 * Schalter „Suchmaschinen dürfen die Seite indexieren“ (#437). `robots.txt` erlaubt in beiden Stellungen das Abrufen,
 * sonst läse eine Suchmaschine das `noindex` nie.
 */
test.describe.configure({ mode: 'serial' })

// Nicht `/history`: Die Weiterleitung auf die Vorwoche läuft erst im Browser und bricht sonst das nächste Öffnen ab
const PAGES = ['/', '/help', '/history/2026-12-01']
const FEEDS = ['/feed.atom', '/maintenances.ics']

test.describe('Indexierung durch Suchmaschinen', { tag: ['@public', '@schnittstelle'] }, () => {
  const setIndexing = async (request: APIRequestContext, searchIndexing: boolean) => {
    const response = await request.post('/api/globals/settings', { data: { searchIndexing } })
    expect(response.ok(), await response.text()).toBeTruthy()
  }
  const robotsMeta = (page: Page) => page.locator('meta[name="robots"]')

  const expectRobotsTxt = async (request: APIRequestContext) => {
    const response = await request.get('/robots.txt')
    expect(response.status()).toBe(200)
    const body = await response.text()
    expect(body).toContain('Allow: /')
    // Logo, Favicon und Bilder der Hilfe liegen unter /api und bleiben abrufbar
    expect(body).toContain('Allow: /api/media/file/')
    expect(body).toContain('Allow: /api/help/asset/')
    expect(body).toContain('Disallow: /admin')
    expect(body).toContain('Disallow: /api')
    expect(body).not.toMatch(/^Disallow: \/$/m)
  }

  // Ohne JavaScript liest ein Crawler nur den Kopf des rohen HTML, nicht nachgereichte Angaben im Rumpf
  const expectNoindexInHead = async (request: APIRequestContext, path: string) => {
    const response = await request.get(path, { headers: { 'user-agent': 'Mozilla/5.0 (compatible; Googlebot/2.1)' } })
    const html = await response.text()
    expect(html.slice(0, html.indexOf('</head>')), path).toContain('<meta name="robots" content="noindex, nofollow"')
  }

  test.afterAll(async ({ request }) => {
    await setIndexing(request, true)
  })

  test('an: keine noindex-Angabe und keine Kopfzeile', async ({ page, request }) => {
    await setIndexing(request, true)
    for (const path of PAGES) {
      await page.goto(path)
      await expect(robotsMeta(page), path).toHaveCount(0)
    }
    for (const path of FEEDS) {
      expect((await request.get(path)).headers()['x-robots-tag'], path).toBeUndefined()
    }
    await expectRobotsTxt(request)
  })

  test('aus: Seiten und Feeds bitten, nicht aufgenommen zu werden', async ({ page, request }) => {
    await setIndexing(request, false)
    for (const path of PAGES) {
      await page.goto(path)
      await expect(robotsMeta(page).first(), path).toHaveAttribute('content', 'noindex, nofollow')
    }
    for (const path of FEEDS) {
      const response = await request.get(path)
      expect(response.status(), path).toBe(200)
      expect(response.headers()['x-robots-tag'], path).toBe('noindex, nofollow')
    }
    for (const path of PAGES) await expectNoindexInHead(request, path)
    const unchanged = await request.get('/feed.atom', { headers: { 'if-none-match': '*' } })
    expect(unchanged.status()).toBe(304)
    expect(unchanged.headers()['x-robots-tag']).toBe('noindex, nofollow')
    await expectRobotsTxt(request)
  })

  test('die Abmeldeseite trägt immer noindex', async ({ page, request }) => {
    await setIndexing(request, true)
    await page.goto('/unsubscribe/unbekannter-token-0000')
    await expect(robotsMeta(page).first()).toHaveAttribute('content', 'noindex, nofollow')
    await expectNoindexInHead(request, '/unsubscribe/unbekannter-token-0000')
  })
})
