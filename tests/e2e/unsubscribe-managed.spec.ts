import { expect, type APIRequestContext } from '@playwright/test'
import { test } from '../utils/test'
import { createSubscriber } from '../utils/payload-helpers'

/**
 * Verwaltete Anmeldung (#435): Mit dem Haken am Abonnenten oder dem globalen Schalter aus wirkt kein Link aus der Mail,
 * weder zum Abmelden noch zur Gruppenwahl. Seriell, weil der globale Schalter alle Abonnenten betrifft.
 */
test.describe.configure({ mode: 'serial' })

const stamp = Date.now()
let counter = 0
const unique = () => `${stamp}-${counter++}`

type Stored = { active: boolean; allGroups: boolean; allowUnsubscribe: boolean }

test.describe('Verwaltete Anmeldung', { tag: ['@api', '@abonnenten'] }, () => {
  const fresh = () => createSubscriber({ type: 'email', email: `verwaltet-${unique()}@example.test` })

  const change = async (request: APIRequestContext, id: number, data: Record<string, unknown>) => {
    const response = await request.patch(`/api/subscribers/${id}`, { data })
    expect(response.ok(), await response.text()).toBeTruthy()
  }
  const managed = async (request: APIRequestContext) => {
    const sub = await fresh()
    await change(request, sub.id, { allowUnsubscribe: false })
    return sub
  }
  const stored = async (request: APIRequestContext, id: number) =>
    (await (await request.get(`/api/subscribers/${id}?depth=0`)).json()) as Stored

  const setGlobal = async (request: APIRequestContext, data: Record<string, unknown>) => {
    const response = await request.post('/api/globals/email-settings', { data })
    expect(response.ok(), await response.text()).toBeTruthy()
  }

  const unsubscribe = (request: APIRequestContext, token: string) => request.post('/api/unsubscribe', { data: { token } })

  test('Haken aus lehnt alle Wege ab', async ({ request }) => {
    const sub = await managed(request)
    const token = sub.unsubscribeToken
    expect((await unsubscribe(request, token)).status()).toBe(403)
    expect((await request.post(`/api/unsubscribe/${token}`, { form: { 'List-Unsubscribe': 'One-Click' } })).status()).toBe(403)
    expect((await request.get(`/api/subscription/${token}`)).status()).toBe(403)
    expect((await request.put(`/api/subscription/${token}`, { data: { allGroups: true } })).status()).toBe(403)
    const after = await stored(request, sub.id)
    expect(after.active).toBe(true)
    expect(after.allGroups).toBe(true)
  })

  test('abgemeldet und verwaltet meldet verwaltet', async ({ request }) => {
    const sub = await managed(request)
    await change(request, sub.id, { active: false })
    expect((await unsubscribe(request, sub.unsubscribeToken)).status()).toBe(403)
  })

  test('globaler Schalter aus lehnt ab, ein unbekannter Token bleibt 404', async ({ request }) => {
    const sub = await fresh()
    try {
      await setGlobal(request, { unsubscribeLinks: false })
      expect((await unsubscribe(request, sub.unsubscribeToken)).status()).toBe(403)
      expect((await request.get(`/api/subscription/${sub.unsubscribeToken}`)).status()).toBe(403)
      expect((await unsubscribe(request, 'unbekannter-token-0000')).status()).toBe(404)
      const unknown = await request.get('/api/subscription/unbekannter-token-0000')
      expect(unknown.status()).toBe(404)
      expect(await unknown.text()).toBe('')
    } finally {
      await setGlobal(request, { unsubscribeLinks: true })
    }
  })

  test('Haken wieder an: der alte Link wirkt', async ({ request }) => {
    const sub = await managed(request)
    await change(request, sub.id, { allowUnsubscribe: true })
    expect((await unsubscribe(request, sub.unsubscribeToken)).status()).toBe(200)
    expect((await stored(request, sub.id)).active).toBe(false)
  })

  test('die Seiten nennen die Verwaltung und bieten keinen Knopf', async ({ page, request }) => {
    const sub = await managed(request)
    for (const path of ['unsubscribe', 'subscription']) {
      await page.goto(`/${path}/${sub.unsubscribeToken}`)
      await expect(page.getByRole('heading', { name: /Managed Subscription|Verwaltete Anmeldung/ })).toBeVisible()
      await expect(page.getByRole('button', { name: /unsubscribe|abmelden|save|speichern/i })).toHaveCount(0)
      await expect(page.getByText(/@example\.test/)).toHaveCount(0)
    }
  })

  test('die öffentliche Anmeldung ignoriert den Haken', async ({ request }) => {
    const email = `oeffentlich-${unique()}@example.test`
    try {
      await setGlobal(request, { enabled: true, smtpHost: 'localhost', smtpPort: 1, smtpFromAddress: 'status@example.test' })
      const response = await request.post('/api/subscribe', {
        headers: { 'x-forwarded-for': `198.19.${Math.floor(Math.random() * 256)}.${1 + Math.floor(Math.random() * 254)}` },
        data: { type: 'email', email, allowUnsubscribe: false },
      })
      expect(response.status(), await response.text()).toBe(200)
      const found = await (await request.get(`/api/subscribers?where[email][equals]=${encodeURIComponent(email)}&depth=0`)).json()
      expect(found.docs).toHaveLength(1)
      expect(found.docs[0].allowUnsubscribe).toBe(true)
    } finally {
      await setGlobal(request, { enabled: false })
    }
  })
})
