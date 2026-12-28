import { expect, type APIRequestContext, type PlaywrightWorkerArgs } from '@playwright/test'
import { test } from '../utils/test'
import { withResetRetry } from '../utils/api-retry'
import { ADMIN_STORAGE_STATE } from '../utils/admin-auth'

/**
 * Abonnentengruppen (#439): anlegen, Mitglieder zuordnen, Rechte je Rolle.
 */
// Payload nimmt das Cookie nur an, wenn die Anfrage einen Origin der erlaubten Adresse trägt
const ORIGIN = process.env.PLAYWRIGHT_BASE_URL || 'http://localhost:3000'
test.use({ storageState: ADMIN_STORAGE_STATE, extraHTTPHeaders: { Origin: ORIGIN } })

const PASSWORD = 'e2e-gruppen-Passwort-1'
const unique = () => `${Date.now()}-${Math.floor(Math.random() * 1e6)}`

async function createGroup(client: APIRequestContext, name = `Verteiler ${unique()}`) {
  return client.post('/api/subscriber-groups', { data: { name } })
}

async function loginAsDesk(request: APIRequestContext, playwright: PlaywrightWorkerArgs['playwright']) {
  const email = `gruppen-desk-${unique()}@example.com`
  const created = await request.post('/api/users', { data: { email, password: PASSWORD, roles: ['servicedesk'] } })
  expect(created.status()).toBe(201)
  const client = withResetRetry(await playwright.request.newContext({ baseURL: ORIGIN, extraHTTPHeaders: { Origin: ORIGIN } }))
  expect((await client.post('/api/users/login', { data: { email, password: PASSWORD } })).status()).toBe(200)
  return { client, id: (await created.json()).doc.id as number }
}

test.describe('Abonnentengruppen', { tag: ['@admin', '@abonnenten'] }, () => {
  test('der Admin ordnet Abonnenten zu, die Gruppe zeigt sie als Mitglieder', async ({ request }) => {
    const group = (await (await createGroup(request)).json()).doc as { id: number }
    const subscriber = await request.post('/api/subscribers', { data: { type: 'email', email: `mitglied-${unique()}@example.test`, groups: [group.id] } })
    expect(subscriber.status()).toBe(201)
    const id = (await subscriber.json()).doc.id as number

    const read = (await (await request.get(`/api/subscriber-groups/${group.id}?depth=0`)).json()) as { members?: { docs?: number[] } }
    expect(read.members?.docs).toEqual([id])
  })

  test('der Name ist eindeutig', async ({ request }) => {
    const name = `Doppelt ${unique()}`
    expect((await createGroup(request, name)).status()).toBe(201)
    expect((await createGroup(request, name)).status()).toBe(400)
  })

  test('der ServiceDesk legt Gruppen an, ändert und löscht sie, sieht aber keine Mitglieder', async ({ request, playwright }) => {
    const desk = await loginAsDesk(request, playwright)
    try {
      const created = await createGroup(desk.client)
      expect(created.status(), await created.text()).toBe(201)
      const group = (await created.json()).doc as { id: number }
      await request.post('/api/subscribers', { data: { type: 'email', email: `verborgen-${unique()}@example.test`, groups: [group.id] } })

      const read = await desk.client.get(`/api/subscriber-groups/${group.id}?depth=1`)
      expect(read.status()).toBe(200)
      expect(await read.text()).not.toContain('@example.test')
      expect((await read.json()).members).toBeUndefined()

      // Auch Filtern und Sortieren über die Mitglieder verrät keine Adresse
      for (const query of ['where[members.email][like]=example.test', 'sort=members.email&depth=1']) {
        const found = await desk.client.get(`/api/subscriber-groups?${query}`)
        const body = await found.text()
        expect(body, query).not.toContain('@example.test')
        if (query.startsWith('where')) expect(found.status() === 200 ? JSON.parse(body).docs : []).toEqual([])
      }

      expect((await desk.client.patch(`/api/subscriber-groups/${group.id}`, { data: { description: 'geändert' } })).status()).toBe(200)
      expect((await desk.client.delete(`/api/subscriber-groups/${group.id}`)).status()).toBe(200)
    } finally {
      await desk.client.dispose()
      await request.delete(`/api/users/${desk.id}`)
    }
  })
})
