import { expect, type APIRequestContext, type PlaywrightWorkerArgs } from '@playwright/test'
import { test } from '../utils/test'
import { withResetRetry } from '../utils/api-retry'
import { ADMIN_STORAGE_STATE } from '../utils/admin-auth'
import { createArea } from '../utils/areas'
import { createService, createServiceGroup } from '../utils/payload-helpers'

/**
 * Bereichsadmin (Issue #335, Stufe 4b von #314). Wer `groups.assign` trägt, vergibt Bereiche an andere Benutzer, aber nur
 * Bereiche seines eigenen Bereichs. Die Tests laufen als Admin (storageState aus `global-setup.ts`), legen eigene Gruppen,
 * Bereiche, eine Rolle und Benutzer an und räumen am Ende auf.
 */
const ORIGIN = process.env.PLAYWRIGHT_BASE_URL || 'http://localhost:3000'
test.use({ storageState: ADMIN_STORAGE_STATE, extraHTTPHeaders: { Origin: ORIGIN } })
test.describe.configure({ mode: 'serial' })

const PASSWORD = 'e2e-bereichsadmin-Passwort-1'
const unique = () => `${Date.now()}-${Math.floor(Math.random() * 1e6)}`
const refused = (response: { status(): number }) => expect(response.status()).toBeGreaterThanOrEqual(400)
const row = (role: string, ...areas: string[]) => ({ role, areas })

type Assignments = { role: string; areas: string[] }[]

async function createUser(request: APIRequestContext, data: Record<string, unknown>) {
  const email = `bereichsadmin-${unique()}@example.com`
  const response = await request.post('/api/users', { data: { email, password: PASSWORD, ...data } })
  expect(response.status(), await response.text()).toBe(201)
  return { ...((await response.json()).doc as { id: number }), email }
}

async function loginAs(playwright: PlaywrightWorkerArgs['playwright'], email: string) {
  const client = withResetRetry(await playwright.request.newContext({ baseURL: ORIGIN, extraHTTPHeaders: { Origin: ORIGIN } }))
  const response = await client.post('/api/users/login', { data: { email, password: PASSWORD } })
  expect(response.status()).toBe(200)
  return client
}

const incidentBody = (title: string, services: number[]) => ({
  title,
  impact: 'partial',
  affectedServices: services,
  updates: [{ status: 'investigating', message: 'Text' }],
})

const idsOf = async (client: APIRequestContext) =>
  ((await (await client.get('/api/incidents?limit=200&depth=0')).json()) as { docs: Array<{ id: number }> }).docs.map((doc) => doc.id)

test.describe('Bereichsadmin', () => {
  const clients: APIRequestContext[] = []
  const users: number[] = []
  const areas: string[] = []
  const roles: string[] = []
  let admin: APIRequestContext
  let boss: { id: number; email: string }
  let bossClient: APIRequestContext
  const data = {} as { groupA: number; groupB: number; incA: number; incB: number; a: string; b: string; ab: string; roleId: string }

  const assignmentsOf = async (id: number) =>
    ((await (await admin.get(`/api/users/${id}?depth=0`)).json()) as { assignments?: Assignments }).assignments?.map(({ role, areas }) => ({ role, areas })) ?? []
  const rolesOf = async (id: number) => ((await (await admin.get(`/api/users/${id}?depth=0`)).json()) as { roles?: string[] }).roles ?? []
  const makeDesk = async (areaIds: string[], extra: Record<string, unknown> = {}) => {
    const user = await createUser(admin, { roles: ['servicedesk'], assignments: areaIds.length ? [row('servicedesk', ...areaIds)] : [], ...extra })
    users.push(user.id)
    return user
  }

  test.beforeAll(async ({ playwright }) => {
    admin = withResetRetry(await playwright.request.newContext({ baseURL: ORIGIN, extraHTTPHeaders: { Origin: ORIGIN }, storageState: ADMIN_STORAGE_STATE }))
    clients.push(admin)
    const id = unique()
    const startsAt = new Date(Date.now() - 5 * 86400000).toISOString()
    const groups = await Promise.all(['A', 'B'].map((name) => createServiceGroup({ name: `Bereichsadmin ${name} ${id}`, icon: 'Server' })))
    const services = await Promise.all(groups.map((group, index) => createService({ name: `Bereichsadmin D${index} ${id}`, group: group.id, startsAt })))
    data.groupA = groups[0].id
    data.groupB = groups[1].id
    const inc = async (title: string, service: number) => {
      const response = await admin.post('/api/incidents', { data: incidentBody(`${title} ${id}`, [service]) })
      expect(response.status(), await response.text()).toBe(201)
      return (await response.json()).doc.id as number
    }
    data.incA = await inc('Bereichsadmin A', services[0].id)
    data.incB = await inc('Bereichsadmin B', services[1].id)
    for (const [key, ids] of [['a', [data.groupA]], ['b', [data.groupB]], ['ab', [data.groupA, data.groupB]]] as const) {
      data[key] = await createArea(admin, [...ids], 'Bereichsadmin')
      areas.push(data[key])
    }
    // Rolle „Bereichsadmin“: Zuweisen und Benutzer verwalten. Der Benutzer trägt zusätzlich ServiceDesk, Rollen addieren sich
    data.roleId = `e2e-bereichsadmin-${Date.now().toString(36)}`
    const role = await admin.post('/api/roles', { data: { id: data.roleId, name: `E2E Bereichsadmin ${id}`, rights: ['users.manage', 'groups.assign'] } })
    expect(role.status(), await role.text()).toBe(201)
    roles.push(data.roleId)
    boss = await createUser(admin, {
      roles: ['servicedesk', data.roleId],
      assignments: [row('servicedesk', data.a), row(data.roleId, data.a)],
    })
    users.push(boss.id)
    bossClient = await loginAs(playwright, boss.email)
    clients.push(bossClient)
  })

  test.afterAll(async () => {
    for (const userId of users) await admin.delete(`/api/users/${userId}`)
    for (const role of roles) await admin.delete(`/api/roles/${role}`)
    for (const area of areas) await admin.delete(`/api/areas/${area}`)
    for (const client of clients) await client.dispose()
  })

  test('Eine Rolle mit „Zuweisen“ ohne „Benutzer“ wird abgelehnt, mit beiden Rechten angelegt', { tag: ['@admin', '@system'] }, async () => {
    const id = `e2e-ohne-${Date.now().toString(36)}`
    const refusedRole = await admin.post('/api/roles', { data: { id, name: 'Ohne Benutzer', rights: ['groups.assign'] } })
    expect(refusedRole.status()).toBe(409)
    expect(await refusedRole.text()).toMatch(/Users|Benutzer/)
    const ok = await admin.post('/api/roles', { data: { id, name: 'Mit Benutzer', rights: ['groups.assign', 'users.manage'] } })
    expect(ok.status(), await ok.text()).toBe(201)
    roles.push(id)
    // Auch nachträglich: users.manage entfernen scheitert, solange groups.assign bleibt
    expect((await admin.patch(`/api/roles/${id}`, { data: { rights: ['groups.assign'] } })).status()).toBe(409)
  })

  test('Der Bereichsadmin vergibt einen Bereich seines Bereichs, das Konto sieht danach die Meldungen der Gruppe', { tag: ['@admin', '@stoerungen'] }, async ({ playwright }) => {
    const target = await makeDesk([])
    const client = await loginAs(playwright, target.email)
    clients.push(client)
    // Ohne Zuweisung hat das Konto keinen Bereich: Lesen wird abgelehnt
    refused(await client.get('/api/incidents?limit=200&depth=0'))
    const response = await bossClient.patch(`/api/users/${target.id}`, { data: { assignments: [row('servicedesk', data.a)] } })
    expect(response.status(), await response.text()).toBe(200)
    expect(await assignmentsOf(target.id)).toEqual([row('servicedesk', data.a)])
    const ids = await idsOf(client)
    expect(ids).toContain(data.incA)
    expect(ids).not.toContain(data.incB)
  })

  test('Fremde Bereiche, „Gesamt“ und unbekannte Kennungen werden abgelehnt, das Konto bleibt unverändert', { tag: ['@admin', '@system'] }, async () => {
    const target = await makeDesk([data.a])
    for (const area of [data.b, data.ab, 'all', 'gibt-es-nicht']) {
      refused(await bossClient.patch(`/api/users/${target.id}`, { data: { assignments: [row('servicedesk', area)] } }))
      refused(await bossClient.patch(`/api/users/${target.id}`, { data: { assignments: [row('servicedesk', data.a, area)] } }))
    }
    expect(await assignmentsOf(target.id)).toEqual([row('servicedesk', data.a)])
  })

  test('Das eigene Konto bleibt unveränderlich', { tag: ['@admin', '@system'] }, async () => {
    const before = await assignmentsOf(boss.id)
    for (const next of [[row('servicedesk', data.a, data.b), row(data.roleId, data.a)], [row('servicedesk', data.a)], []]) {
      const response = await bossClient.patch(`/api/users/${boss.id}`, { data: { assignments: next } })
      expect(response.status()).toBe(409)
    }
    expect(await assignmentsOf(boss.id)).toEqual(before)
  })

  test('Die Rollenliste bleibt beim Admin, eine Zeile für eine fehlende Rolle wird abgelehnt', { tag: ['@admin', '@system'] }, async () => {
    const target = await makeDesk([data.a])
    await bossClient.patch(`/api/users/${target.id}`, { data: { roles: ['servicedesk', 'produktmanager'] } })
    expect(await rolesOf(target.id)).toEqual(['servicedesk'])
    const response = await bossClient.patch(`/api/users/${target.id}`, { data: { assignments: [row('servicedesk', data.a), row('produktmanager', data.a)] } })
    expect(response.status()).toBe(409)
    expect(await assignmentsOf(target.id)).toEqual([row('servicedesk', data.a)])
  })

  test('Ändern ohne neue Zuweisung klappt, auch wenn das Formular die unveränderten Zuweisungen mitsendet', { tag: ['@admin', '@system'] }, async () => {
    const target = await makeDesk([data.a])
    const response = await bossClient.patch(`/api/users/${target.id}`, { data: { name: 'Neuer Name', assignments: [row('servicedesk', data.a)] } })
    expect(response.status(), await response.text()).toBe(200)
    expect(await assignmentsOf(target.id)).toEqual([row('servicedesk', data.a)])
  })

  test('Ein Konto mit Zuweisung ändert den eigenen Namen, ohne dass die Auswahl der Bereiche das Speichern sperrt', { tag: ['@admin', '@system'] }, async ({ playwright }) => {
    for (const areaIds of [['all'], [data.b], [data.ab]]) {
      const own = await makeDesk(areaIds)
      const client = await loginAs(playwright, own.email)
      clients.push(client)
      const response = await client.patch(`/api/users/${own.id}`, { data: { name: 'Eigener Name' } })
      expect(response.status(), `${areaIds.join(',')}: ${await response.text()}`).toBe(200)
    }
    // Auch der Bereichsadmin ändert den eigenen Namen, obwohl eine Zeile einen Bereich außerhalb seines groups.assign-Bereichs trägt
    expect((await bossClient.patch(`/api/users/${boss.id}`, { data: { name: 'Chef' } })).status()).toBe(200)
  })

  test('Entfernen zählt wie Vergeben: ein Bereich außerhalb des eigenen Bereichs bleibt', { tag: ['@admin', '@system'] }, async ({ playwright }) => {
    const own = await makeDesk([data.a])
    expect((await bossClient.patch(`/api/users/${own.id}`, { data: { assignments: [] } })).status()).toBe(200)
    expect(await assignmentsOf(own.id)).toEqual([])
    // Ein Bereichsadmin mit ServiceDesk in a und b, aber groups.assign nur in a: das Konto ist für ihn nicht tabu, Bereich b liegt außerhalb
    const wide = await createUser(admin, { roles: ['servicedesk', data.roleId], assignments: [row('servicedesk', data.ab), row(data.roleId, data.a)] })
    users.push(wide.id)
    const wideClient = await loginAs(playwright, wide.email)
    clients.push(wideClient)
    const other = await makeDesk([data.a, data.b])
    const response = await wideClient.patch(`/api/users/${other.id}`, { data: { assignments: [row('servicedesk', data.a)] } })
    expect(response.status(), await response.text()).toBe(409)
    expect(await assignmentsOf(other.id)).toEqual([row('servicedesk', data.a, data.b)])
  })

  test('Konten mit Admin-Rolle und mit größerem Bereich sind tabu', { tag: ['@admin', '@system'] }, async () => {
    const adminUser = await createUser(admin, { roles: ['admin'] })
    users.push(adminUser.id)
    refused(await bossClient.patch(`/api/users/${adminUser.id}`, { data: { assignments: [row('admin', data.a)] } }))
    refused(await bossClient.patch(`/api/users/${adminUser.id}`, { data: { email: `neu-${unique()}@example.com` } }))
    const wide = await makeDesk([data.ab])
    refused(await bossClient.patch(`/api/users/${wide.id}`, { data: { assignments: [row('servicedesk', data.a)] } }))
    expect(await assignmentsOf(wide.id)).toEqual([row('servicedesk', data.ab)])
  })

  test('Die Ablehnung eines Kontos mit mehr Rechten nennt den Grund (409), nicht „Something went wrong“', { tag: ['@admin', '@system'] }, async () => {
    const adminUser = await createUser(admin, { roles: ['admin'] })
    users.push(adminUser.id)
    const wide = await makeDesk([data.ab])
    const attempts = [
      bossClient.patch(`/api/users/${adminUser.id}`, { data: { email: `neu-${unique()}@example.com` } }),
      bossClient.patch(`/api/users/${wide.id}`, { data: { email: `neu-${unique()}@example.com` } }),
      bossClient.delete(`/api/users/${adminUser.id}`),
    ]
    for (const attempt of attempts) {
      const response = await attempt
      const text = await response.text()
      expect(response.status(), text).toBe(409)
      expect(text).toContain('more rights than your own')
    }
  })

  test('Ein neues Konto legt der Bereichsadmin ohne Zuweisung an, mit Zuweisung wird abgelehnt', { tag: ['@admin', '@system'] }, async () => {
    const email = `bereichsadmin-neu-${unique()}@example.com`
    const withAssignment = await bossClient.post('/api/users', { data: { email, password: PASSWORD, assignments: [row('servicedesk', data.a)] } })
    expect(withAssignment.status()).toBe(409)
    const plain = await bossClient.post('/api/users', { data: { email, password: PASSWORD } })
    expect(plain.status(), await plain.text()).toBe(201)
    users.push((await plain.json()).doc.id as number)
  })

  test('Wer „Benutzer“ trägt, aber nicht „Zuweisen“, ändert keine Zuweisungen', { tag: ['@admin', '@system'] }, async ({ playwright }) => {
    const id = `e2e-nur-benutzer-${Date.now().toString(36)}`
    expect((await admin.post('/api/roles', { data: { id, name: 'Nur Benutzer', rights: ['users.manage', 'incidents.read'] } })).status()).toBe(201)
    roles.push(id)
    const manager = await createUser(admin, { roles: [id], assignments: [row(id, 'all')] })
    users.push(manager.id)
    const client = await loginAs(playwright, manager.email)
    clients.push(client)
    // Ziel mit denselben Rechten wie der Manager: mayTouchAccount lehnt nicht schon vorher ab, nur das Feldrecht und der Hook zählen
    const target = await createUser(admin, { roles: [id], assignments: [] })
    users.push(target.id)
    // Das Feldrecht verwirft die Änderung oder der Hook lehnt sie ab: in beiden Fällen bleibt das Konto unverändert
    await client.patch(`/api/users/${target.id}`, { data: { assignments: [row(id, data.a)] } })
    expect(await assignmentsOf(target.id)).toEqual([])
  })
})
