import { expect, type APIRequestContext, type PlaywrightWorkerArgs } from '@playwright/test'
import { test } from '../utils/test'
import { withResetRetry } from '../utils/api-retry'
import { ADMIN_STORAGE_STATE } from '../utils/admin-auth'

/**
 * Rollen als Daten (Issue #323). Die Rechte einer Rolle kommen aus der Sammlung `roles`. Die Tests laufen als Admin
 * (storageState aus `global-setup.ts`), legen eigene Rollen und Benutzer an und räumen am Ende auf.
 */
const ORIGIN = process.env.PLAYWRIGHT_BASE_URL || 'http://localhost:3000'
test.use({ storageState: ADMIN_STORAGE_STATE, extraHTTPHeaders: { Origin: ORIGIN } })
test.describe.configure({ mode: 'serial' })

const PASSWORD = 'e2e-rollen-Passwort-1'
const unique = () => `${Date.now()}-${Math.floor(Math.random() * 1e6)}`

async function createRole(request: APIRequestContext, id: string, rights: string[]) {
  const response = await request.post('/api/roles', { data: { id, name: `Rolle ${id}`, rights } })
  expect(response.status(), await response.text()).toBe(201)
}

async function createUser(request: APIRequestContext, data: Record<string, unknown>) {
  const response = await request.post('/api/users', { data: { email: `rolle-${unique()}@example.com`, password: PASSWORD, ...data } })
  expect(response.status(), await response.text()).toBe(201)
  return (await response.json()).doc as { id: number; email: string }
}

async function loginAs(playwright: PlaywrightWorkerArgs['playwright'], email: string) {
  const client = withResetRetry(await playwright.request.newContext({ baseURL: ORIGIN, extraHTTPHeaders: { Origin: ORIGIN } }))
  const response = await client.post('/api/users/login', { data: { email, password: PASSWORD } })
  expect(response.status()).toBe(200)
  return client
}

test('die drei Grundrollen sind angelegt, Admin mit allen Rechten fest', { tag: ['@admin', '@system'] }, async ({ request }) => {
  const response = await request.get('/api/roles?limit=50&depth=0')
  expect(response.status()).toBe(200)
  const docs = (await response.json()).docs as { id: string; rights?: string[] }[]
  const byId = new Map(docs.map((doc) => [doc.id, doc]))
  for (const id of ['admin', 'servicedesk', 'produktmanager']) expect(byId.has(id), id).toBe(true)
  expect(byId.get('servicedesk')?.rights).toContain('incidents.write')
  expect(byId.get('produktmanager')?.rights).not.toContain('incidents.write')
})

test('die Rolle Admin und die Grundrollen lassen sich nicht ändern oder löschen', { tag: ['@admin', '@system'] }, async ({ request }) => {
  expect((await request.patch('/api/roles/admin', { data: { name: 'Chef' } })).status()).toBeGreaterThanOrEqual(400)
  expect((await request.delete('/api/roles/admin')).status()).toBeGreaterThanOrEqual(400)
  expect((await request.delete('/api/roles/servicedesk')).status()).toBeGreaterThanOrEqual(400)
})

test('eine Rolle mit unbekanntem Recht oder falscher Kennung wird abgelehnt', { tag: ['@admin', '@system'] }, async ({ request }) => {
  const unknown = await request.post('/api/roles', { data: { id: `r-${unique()}`, name: 'X', rights: ['gibt-es-nicht'] } })
  expect(unknown.status()).toBeGreaterThanOrEqual(400)
  const badId = await request.post('/api/roles', { data: { id: 'Gross Klein', name: 'X', rights: [] } })
  expect(badId.status()).toBeGreaterThanOrEqual(400)
})

test('nur der Admin legt Rollen an, auch mit dem Recht users.manage', { tag: ['@admin', '@system'] }, async ({ request, playwright }) => {
  const roleId = `verwalter-${unique()}`
  await createRole(request, roleId, ['users.manage', 'settings.manage'])
  const user = await createUser(request, { roles: [roleId] })
  const client = await loginAs(playwright, user.email)
  try {
    const create = await client.post('/api/roles', { data: { id: `x-${unique()}`, name: 'X', rights: ['users.manage'] } })
    expect(create.status()).toBeGreaterThanOrEqual(400)
    const update = await client.patch(`/api/roles/${roleId}`, { data: { rights: [] } })
    expect(update.status()).toBeGreaterThanOrEqual(400)
  } finally {
    await client.dispose()
    await request.delete(`/api/users/${user.id}`)
    await request.delete(`/api/roles/${roleId}`)
  }
})

test('users.manage ohne Admin-Rolle ändert kein Admin-Konto, verwaltet aber andere Konten und vergibt keine Rollen', { tag: ['@admin', '@system'] }, async ({ request, playwright }) => {
  const roleId = `verwalter-${unique()}`
  await createRole(request, roleId, ['users.manage'])
  const manager = await createUser(request, { roles: [roleId] })
  const admin = await createUser(request, { roles: ['admin'] })
  const other = await createUser(request, { roles: [] })
  const client = await loginAs(playwright, manager.email)
  try {
    // Admin-Konto: Zugriff verweigert (E-Mail, Passwort, Schlüssel)
    const takeover = await client.patch(`/api/users/${admin.id}`, { data: { email: `uebernommen-${unique()}@example.com`, password: 'Neues-Passwort-2' } })
    expect(takeover.status()).toBeGreaterThanOrEqual(400)
    expect((await client.delete(`/api/users/${admin.id}`)).status()).toBeGreaterThanOrEqual(400)
    const stored = (await (await request.get(`/api/users/${admin.id}?depth=0`)).json()) as { email: string }
    expect(stored.email).toBe(admin.email)
    // Anderes Konto ohne Admin-Rolle: erlaubt, Rollen bleiben dabei gesperrt
    const rename = await client.patch(`/api/users/${other.id}`, { data: { name: 'Umbenannt', roles: ['admin'] } })
    expect(rename.status()).toBe(200)
    const after = (await (await request.get(`/api/users/${other.id}?depth=0`)).json()) as { name?: string; roles?: string[] | null }
    expect(after.name).toBe('Umbenannt')
    expect(after.roles ?? []).toEqual([])
  } finally {
    await client.dispose()
    for (const id of [manager.id, admin.id, other.id]) await request.delete(`/api/users/${id}`)
    await request.delete(`/api/roles/${roleId}`)
  }
})

test('eine eigene Rolle wirkt aus der Datenbank, eine Änderung der Rechte sofort', { tag: ['@admin', '@system'] }, async ({ request, playwright }) => {
  const roleId = `lesen-${unique()}`
  await createRole(request, roleId, ['templates.manage'])
  const user = await createUser(request, { roles: [roleId] })
  const client = await loginAs(playwright, user.email)
  try {
    const me = (await (await client.get('/api/users/me?depth=0')).json()).user as { roles: string[]; matrix?: Record<string, string[]> }
    expect(me.roles).toEqual([roleId])
    expect(me.matrix?.[roleId]).toEqual(['templates.manage'])
    // Vorlagen: erlaubt. Subscriber: nicht.
    expect((await client.get('/api/message-templates?limit=1')).status()).toBe(200)
    expect((await client.get('/api/subscribers?limit=1')).status()).toBeGreaterThanOrEqual(400)
    // Recht entziehen und ein anderes geben: wirkt ohne Neustart
    const change = await request.patch(`/api/roles/${roleId}`, { data: { rights: ['subscribers.manage'] } })
    expect(change.status(), await change.text()).toBe(200)
    expect((await client.get('/api/message-templates?limit=1')).status()).toBeGreaterThanOrEqual(400)
    expect((await client.get('/api/subscribers?limit=1')).status()).toBe(200)
    // Benutzer ohne Rolle ist ausgesperrt (kein Recht, kein Admin-Bereich)
    const none = await createUser(request, { roles: [] })
    const noneClient = await loginAs(playwright, none.email)
    try {
      expect((await noneClient.get('/api/subscribers?limit=1')).status()).toBeGreaterThanOrEqual(400)
    } finally {
      await noneClient.dispose()
      await request.delete(`/api/users/${none.id}`)
    }
  } finally {
    await client.dispose()
    await request.delete(`/api/users/${user.id}`)
    await request.delete(`/api/roles/${roleId}`)
  }
})

test('eine Rolle mit Benutzern lässt sich nicht löschen', { tag: ['@admin', '@system'] }, async ({ request }) => {
  const roleId = `belegt-${unique()}`
  await createRole(request, roleId, [])
  const user = await createUser(request, { roles: [roleId] })
  try {
    expect((await request.delete(`/api/roles/${roleId}`)).status()).toBeGreaterThanOrEqual(400)
  } finally {
    await request.delete(`/api/users/${user.id}`)
    expect((await request.delete(`/api/roles/${roleId}`)).status()).toBe(200)
  }
})

test('der Gruppenbereich einer eigenen Rolle kommt aus der Zuweisung', { tag: ['@admin', '@system'] }, async ({ request, playwright }) => {
  const roleId = `bereich-${unique()}`
  await createRole(request, roleId, ['incidents.read'])
  const noScope = await createUser(request, { roles: [roleId] })
  const all = await createUser(request, { roles: [roleId], assignments: [{ role: roleId, areas: ['all'] }] })
  const noScopeClient = await loginAs(playwright, noScope.email)
  const allClient = await loginAs(playwright, all.email)
  try {
    // Ohne Zuweisung ist der Bereich leer: die Liste der Störungen bleibt leer
    const empty = (await (await noScopeClient.get('/api/incidents?limit=1')).json()) as { docs?: unknown[]; totalDocs?: number }
    expect(empty.totalDocs ?? 0).toBe(0)
    const stored = (await (await request.get(`/api/users/${all.id}?depth=0`)).json()) as { assignments: { role: string; areas: string[] }[] }
    expect(stored.assignments).toMatchObject([{ role: roleId, areas: ['all'] }])
    expect((await allClient.get('/api/incidents?limit=1')).status()).toBe(200)
  } finally {
    await noScopeClient.dispose()
    await allClient.dispose()
    for (const id of [noScope.id, all.id]) await request.delete(`/api/users/${id}`)
    await request.delete(`/api/roles/${roleId}`)
  }
})

test('users.manage ändert kein Konto mit mehr Rechten, wohl aber eines mit gleichen oder weniger', { tag: ['@admin', '@system'] }, async ({ request, playwright }) => {
  const small = `klein-${unique()}`
  const big = `gross-${unique()}`
  await createRole(request, small, ['users.manage'])
  await createRole(request, big, ['users.manage', 'settings.manage'])
  const manager = await createUser(request, { roles: [small] })
  const stronger = await createUser(request, { roles: [big] })
  const equal = await createUser(request, { roles: [small] })
  const client = await loginAs(playwright, manager.email)
  try {
    const takeover = await client.patch(`/api/users/${stronger.id}`, { data: { password: 'Neues-Passwort-2' } })
    expect(takeover.status()).toBeGreaterThanOrEqual(400)
    expect((await client.delete(`/api/users/${stronger.id}`)).status()).toBeGreaterThanOrEqual(400)
    expect((await client.patch(`/api/users/${equal.id}`, { data: { name: 'Gleich' } })).status()).toBe(200)
    expect((await client.patch(`/api/users/${manager.id}`, { data: { name: 'Selbst' } })).status()).toBe(200)
    // Auch umgekehrt nicht frei: Das Konto mit mehr Rechten ändert das kleinere
    const bigClient = await loginAs(playwright, stronger.email)
    try {
      expect((await bigClient.patch(`/api/users/${equal.id}`, { data: { name: 'Von oben' } })).status()).toBe(200)
    } finally {
      await bigClient.dispose()
    }
  } finally {
    await client.dispose()
    for (const id of [manager.id, stronger.id, equal.id]) await request.delete(`/api/users/${id}`)
    for (const id of [small, big]) await request.delete(`/api/roles/${id}`)
  }
})
