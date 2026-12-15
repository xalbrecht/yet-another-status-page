import { expect, type APIRequestContext, type PlaywrightWorkerArgs } from '@playwright/test'
import { test } from '../utils/test'
import { withResetRetry } from '../utils/api-retry'
import { ADMIN_STORAGE_STATE } from '../utils/admin-auth'
import { createService, createServiceGroup } from '../utils/payload-helpers'
import { createArea } from '../utils/areas'

/**
 * Rollen der Benutzer (Issue #259). Die Tests laufen als Admin (storageState aus `global-setup.ts`) und legen eigene
 * Benutzer an, die sie am Ende wieder löschen.
 */
// Payload nimmt das Cookie nur an, wenn die Anfrage einen Origin der erlaubten Adresse (SERVER_URL) trägt.
const ORIGIN = process.env.PLAYWRIGHT_BASE_URL || 'http://localhost:3000'
test.use({ storageState: ADMIN_STORAGE_STATE, extraHTTPHeaders: { Origin: ORIGIN } })

const PASSWORD = 'e2e-rollen-Passwort-1'
const unique = () => `${Date.now()}-${Math.floor(Math.random() * 1e6)}`

async function createUser(request: APIRequestContext, data: Record<string, unknown> = {}) {
  const response = await request.post('/api/users', { data: { email: `rolle-${unique()}@example.com`, password: PASSWORD, ...data } })
  expect(response.status()).toBe(201)
  return (await response.json()).doc as { id: number; roles?: string[] | null }
}

async function getMe(request: APIRequestContext) {
  const response = await request.get('/api/users/me?depth=0')
  expect(response.status()).toBe(200)
  return (await response.json()).user as { id: number; roles?: string[] | null }
}

test('der Testbenutzer der Umgebung hat die Rolle admin', { tag: ['@admin', '@system'] }, async ({ request }) => {
  expect((await getMe(request)).roles).toEqual(['admin'])
})

test('ein neuer Benutzer ohne Angabe hat keine Rolle', { tag: ['@admin', '@system'] }, async ({ request }) => {
  const user = await createUser(request)
  try {
    expect(user.roles ?? []).toEqual([])
  } finally {
    await request.delete(`/api/users/${user.id}`)
  }
})

test('mehrere Rollen und Gruppen werden gespeichert', { tag: ['@admin', '@system'] }, async ({ request }) => {
  const user = await createUser(request, { roles: ['servicedesk', 'produktmanager'], assignments: [{ role: 'servicedesk', areas: ['all'] }] })
  try {
    const stored = (await (await request.get(`/api/users/${user.id}?depth=0`)).json()) as { roles: string[]; assignments: { role: string; areas: string[] }[] }
    expect([...stored.roles].sort()).toEqual(['produktmanager', 'servicedesk'])
    expect(stored.assignments).toMatchObject([{ role: 'servicedesk', areas: ['all'] }])
  } finally {
    await request.delete(`/api/users/${user.id}`)
  }
})

test('ein weiterer Admin lässt sich löschen, solange ein anderer Admin bleibt', { tag: ['@admin', '@system'] }, async ({ request }) => {
  const second = await createUser(request, { roles: ['admin'] })
  const response = await request.delete(`/api/users/${second.id}`)
  expect(response.status()).toBe(200)
})

test('der letzte Admin lässt sich nicht löschen und verliert die Rolle nicht', { tag: ['@admin', '@system'] }, async ({ request }) => {
  // Nur in einer Umgebung mit genau einem Admin (Wegwerf-Datenbank), nie gegen echte Benutzer.
  const me = await getMe(request)
  const others = (await (await request.get(`/api/users?where[roles][equals]=admin&where[id][not_equals]=${me.id}&limit=1`)).json()).docs as unknown[]
  test.skip(others.length > 0, 'Die Umgebung hat weitere Admins')

  const del = await request.delete(`/api/users/${me.id}`)
  expect(del.status()).toBeGreaterThanOrEqual(400)
  const demote = await request.patch(`/api/users/${me.id}`, { data: { roles: ['servicedesk'] } })
  expect(demote.status()).toBeGreaterThanOrEqual(400)
  expect((await getMe(request)).roles).toEqual(['admin'])
})

/** Meldet einen Benutzer mit Kennwort an und liefert einen Client mit seiner Sitzung (ohne die Admin-Sitzung). */
async function loginAs(playwright: PlaywrightWorkerArgs['playwright'], email: string) {
  const client = withResetRetry(await playwright.request.newContext({ baseURL: ORIGIN, extraHTTPHeaders: { Origin: ORIGIN } }))
  const response = await client.post('/api/users/login', { data: { email, password: PASSWORD } })
  expect(response.status()).toBe(200)
  return client
}

test.describe('Benutzer ohne Admin-Rolle', () => {
  test('ändert Rollen nicht, auch nicht die eigenen', { tag: ['@admin', '@system'] }, async ({ request, playwright }) => {
    const email = `rolle-${unique()}@example.com`
    const user = await createUser(request, { email })
    const client = await loginAs(playwright, email)
    try {
      const escalate = await client.patch(`/api/users/${user.id}`, { data: { roles: ['admin'] } })
      expect(escalate.status()).toBe(200) // Anfrage zulässig, das Rollenfeld wird verworfen
      const stored = (await (await request.get(`/api/users/${user.id}?depth=0`)).json()) as { roles?: string[] | null }
      expect(stored.roles ?? []).toEqual([])
      const scope = await client.patch(`/api/users/${user.id}`, { data: { assignments: [{ role: 'servicedesk', areas: ['all'] }] } })
      expect(scope.status()).toBe(200)
      const stored2 = (await (await request.get(`/api/users/${user.id}?depth=0`)).json()) as { assignments?: unknown[] | null }
      expect(stored2.assignments ?? []).toEqual([])
    } finally {
      await client.dispose()
      await request.delete(`/api/users/${user.id}`)
    }
  })

  test('legt keine Benutzer an und löscht keine', { tag: ['@admin', '@system'] }, async ({ request, playwright }) => {
    const email = `rolle-${unique()}@example.com`
    const user = await createUser(request, { email })
    const other = await createUser(request)
    const client = await loginAs(playwright, email)
    try {
      const create = await client.post('/api/users', { data: { email: `neu-${unique()}@example.com`, password: PASSWORD, roles: ['admin'] } })
      expect(create.status()).toBeGreaterThanOrEqual(400)
      const del = await client.delete(`/api/users/${other.id}`)
      expect(del.status()).toBeGreaterThanOrEqual(400)
      expect((await request.get(`/api/users/${other.id}`)).status()).toBe(200)
    } finally {
      await client.dispose()
      await request.delete(`/api/users/${user.id}`)
      await request.delete(`/api/users/${other.id}`)
    }
  })

  test('sieht nur den eigenen Datensatz und ändert ihn (ohne Rollenfelder)', { tag: ['@admin', '@system'] }, async ({ request, playwright }) => {
    const email = `rolle-${unique()}@example.com`
    const user = await createUser(request, { email })
    const other = await createUser(request)
    const client = await loginAs(playwright, email)
    try {
      const list = (await (await client.get('/api/users?limit=100')).json()) as { totalDocs: number; docs: Array<{ id: number }> }
      expect(list.docs.map((doc) => doc.id)).toEqual([user.id])
      const rename = await client.patch(`/api/users/${user.id}`, { data: { name: 'Neuer Name' } })
      expect(rename.status()).toBe(200)
      const foreign = await client.patch(`/api/users/${other.id}`, { data: { name: 'Fremd' } })
      expect(foreign.status()).toBeGreaterThanOrEqual(400)
    } finally {
      await client.dispose()
      await request.delete(`/api/users/${user.id}`)
      await request.delete(`/api/users/${other.id}`)
    }
  })
})

const denied = (response: { status(): number }) => {
  expect(response.status()).toBeGreaterThanOrEqual(400)
  expect(response.status()).toBeLessThan(500)
}

test.describe.serial('Sammlungen nach Rolle und Dienstgruppe', () => {
  type Client = APIRequestContext
  const data = {} as {
    admin: Client
    desk: Client
    deskAll: Client
    deskNone: Client
    pmNone: Client
    pm: Client
    none: Client
    groupA: number
    groupB: number
    svcA: number
    svcB: number
    incA: number
    incMix: number
    incB: number
    deskId: number
  }
  const clients: Client[] = []

  const incidentBody = (title: string, services: number[]) => ({
    title,
    impact: 'partial',
    affectedServices: services,
    updates: [{ status: 'investigating', message: 'Text' }],
  })
  const maintenanceBody = (title: string, services: number[]) => ({
    title,
    maintenanceKind: 'sla',
    status: 'upcoming',
    scheduledStartAt: new Date(Date.now() + 86400000).toISOString(),
    scheduledEndAt: new Date(Date.now() + 90000000).toISOString(),
    affectedServices: services,
  })
  const createIncident = async (client: Client, title: string, services: number[]) => client.post('/api/incidents', { data: incidentBody(title, services) })

  test.beforeAll(async ({ playwright }) => {
    const admin = withResetRetry(await playwright.request.newContext({ baseURL: ORIGIN, extraHTTPHeaders: { Origin: ORIGIN }, storageState: ADMIN_STORAGE_STATE }))
    clients.push(admin)
    data.admin = admin
    const id = unique()
    const groupA = await createServiceGroup({ name: `Rollen A ${id}`, icon: 'Server' })
    const groupB = await createServiceGroup({ name: `Rollen B ${id}`, icon: 'Server' })
    const startsAt = new Date(Date.now() - 5 * 86400000).toISOString()
    const svcA = await createService({ name: `Rollen DA ${id}`, group: groupA.id, startsAt })
    const svcB = await createService({ name: `Rollen DB ${id}`, group: groupB.id, startsAt })
    Object.assign(data, { groupA: groupA.id, groupB: groupB.id, svcA: svcA.id, svcB: svcB.id })
    const make = async (extra: Record<string, unknown>) => {
      const email = `rolle-${unique()}@example.com`
      const user = await createUser(admin, { email, ...extra })
      const client = await loginAs(playwright, email)
      clients.push(client)
      return { user, client }
    }
    const areaA = await createArea(admin, [groupA.id], 'Rollen A')
    const desk = await make({ roles: ['servicedesk'], assignments: [{ role: 'servicedesk', areas: [areaA] }] })
    data.desk = desk.client
    data.deskId = desk.user.id
    data.deskAll = (await make({ roles: ['servicedesk'], assignments: [{ role: 'servicedesk', areas: ['all'] }] })).client
    data.pm = (await make({ roles: ['produktmanager'], assignments: [{ role: 'produktmanager', areas: [areaA] }] })).client
    // Konten mit Rolle, aber ohne Bereich (Issue #395)
    data.deskNone = (await make({ roles: ['servicedesk'] })).client
    data.pmNone = (await make({ roles: ['produktmanager'] })).client
    data.none = (await make({})).client
    const inc = async (title: string, services: number[]) => {
      const response = await createIncident(admin, `${title} ${id}`, services)
      expect(response.status()).toBe(201)
      return (await response.json()).doc.id as number
    }
    data.incA = await inc('Nur A', [svcA.id])
    data.incMix = await inc('A und B', [svcA.id, svcB.id])
    data.incB = await inc('Nur B', [svcB.id])
  })

  test.afterAll(async () => {
    for (const client of clients) await client.dispose()
  })

  test('ServiceDesk mit Gruppe A legt Meldungen nur mit Diensten der Gruppe an', { tag: ['@admin', '@stoerungen'] }, async () => {
    const ok = await createIncident(data.desk, 'Desk A', [data.svcA])
    expect(ok.status()).toBe(201)
    denied(await createIncident(data.desk, 'Desk B', [data.svcB]))
    denied(await createIncident(data.desk, 'Desk A und B', [data.svcA, data.svcB]))
    denied(await createIncident(data.desk, 'Desk ohne Dienst', []))
  })

  test('ServiceDesk mit „alle Dienstgruppen“ legt Meldungen in jeder Gruppe und ohne Dienste an', { tag: ['@admin', '@stoerungen'] }, async () => {
    expect((await createIncident(data.deskAll, 'Alle B', [data.svcB])).status()).toBe(201)
    expect((await createIncident(data.deskAll, 'Alle ohne Dienst', [])).status()).toBe(201)
  })

  test('ServiceDesk mit Gruppe A sieht nur Meldungen mit einem Dienst der Gruppe', { tag: ['@admin', '@stoerungen'] }, async () => {
    const list = (await (await data.desk.get('/api/incidents?limit=200&depth=0')).json()) as { docs: Array<{ id: number }> }
    const ids = list.docs.map((doc) => doc.id)
    expect(ids).toContain(data.incA)
    expect(ids).toContain(data.incMix)
    expect(ids).not.toContain(data.incB)
    denied(await data.desk.get(`/api/incidents/${data.incB}`))
    const graphql = await data.desk.post('/api/graphql', { data: { query: '{ Incidents(limit: 200) { docs { id } } }' } })
    const gids = ((await graphql.json()) as { data?: { Incidents?: { docs: Array<{ id: number }> } } }).data?.Incidents?.docs.map((doc) => doc.id) ?? []
    expect(gids).not.toContain(data.incB)
  })

  test('ServiceDesk ändert und löscht nur Meldungen, deren Dienste alle in der Gruppe liegen', { tag: ['@admin', '@stoerungen'] }, async () => {
    expect((await data.desk.patch(`/api/incidents/${data.incA}`, { data: { title: 'Nur A geändert' } })).status()).toBe(200)
    denied(await data.desk.patch(`/api/incidents/${data.incMix}`, { data: { title: 'Gemischt geändert' } }))
    denied(await data.desk.delete(`/api/incidents/${data.incMix}`))
    denied(await data.desk.delete(`/api/incidents/${data.incB}`))
    denied(await data.desk.patch(`/api/incidents/${data.incA}`, { data: { affectedServices: [data.svcA, data.svcB] } }))
  })

  test('Produktmanager legt Wartungen in der Gruppe an, Störungen nicht, und liest Meldungen der Gruppe', { tag: ['@admin', '@wartungen'] }, async () => {
    expect((await data.pm.post('/api/maintenances', { data: maintenanceBody('PM A', [data.svcA]) })).status()).toBe(201)
    denied(await data.pm.post('/api/maintenances', { data: maintenanceBody('PM B', [data.svcB]) }))
    denied(await createIncident(data.pm, 'PM Störung', [data.svcA]))
    const list = (await (await data.pm.get('/api/incidents?limit=200&depth=0')).json()) as { docs: Array<{ id: number }> }
    const ids = list.docs.map((doc) => doc.id)
    expect(ids).toContain(data.incA)
    expect(ids).not.toContain(data.incB)
  })

  test('Statusprotokoll: Produktmanager sieht nur Dienste seiner Gruppe, ServiceDesk nichts', { tag: ['@admin', '@statusprotokoll'] }, async () => {
    for (const service of [data.svcA, data.svcB]) {
      expect((await data.admin.patch(`/api/services/${service}`, { data: { status: 'degraded' } })).status()).toBe(200)
    }
    const events = (await (await data.pm.get('/api/service-status-events?limit=200&depth=2')).json()) as { docs: Array<{ service: { id: number; group: { id: number } | number } }> }
    expect(events.docs.length).toBeGreaterThan(0)
    for (const event of events.docs) {
      const group = event.service.group
      expect(typeof group === 'object' ? group.id : group).toBe(data.groupA)
    }
    denied(await data.desk.get('/api/service-status-events'))
  })

  test('Ohne Admin-Rolle: keine Abonnenten, keine Vorlagen für Produktmanager, keine Einstellungen, keine Dienste', { tag: ['@admin', '@system'] }, async () => {
    denied(await data.desk.get('/api/subscribers'))
    denied(await data.pm.get('/api/subscribers'))
    denied(await data.pm.get('/api/message-templates'))
    expect((await data.desk.get('/api/message-templates')).status()).toBe(200)
    denied(await data.desk.post('/api/globals/settings', { data: { siteName: 'x' } }))
    denied(await data.desk.post('/api/globals/email-settings', { data: { enabled: false } }))
    denied(await data.desk.patch(`/api/service-groups/${data.groupA}`, { data: { name: 'x' } }))
    denied(await data.desk.post('/api/services', { data: { name: 'x', group: data.groupA, startsAt: new Date().toISOString() } }))
    const email = (await (await data.desk.get('/api/globals/email-settings')).json()) as Record<string, unknown>
    expect(email.smtpHost).toBeUndefined()
  })

  test('Benutzer ohne Rolle legt nichts an', { tag: ['@admin', '@system'] }, async () => {
    denied(await createIncident(data.none, 'Ohne Rolle', [data.svcA]))
    denied(await data.none.post('/api/maintenances', { data: maintenanceBody('Ohne Rolle', [data.svcA]) }))
    denied(await data.none.get('/api/subscribers'))
  })

  const notAllowed = (response: { status(): number }) => expect(response.status()).toBe(403)
  const allowedByRole = (response: { status(): number }) => {
    expect(response.status()).not.toBe(401)
    expect(response.status()).not.toBe(403)
  }

  test('Eigene Routen: Rolle je Route, Benutzer ohne Rolle überall 403', { tag: ['@api', '@system'] }, async () => {
    const routes: Array<{ method: 'get' | 'post'; path: string; roles: Array<'admin' | 'desk' | 'pm'> }> = [
      { method: 'get', path: '/api/availability-report', roles: ['admin', 'pm'] },
      { method: 'get', path: '/api/availability-report/export', roles: ['admin', 'pm'] },
      { method: 'post', path: '/api/availability-report/send', roles: ['admin', 'pm'] },
      { method: 'post', path: '/api/status-log/rebuild', roles: ['admin'] },
      { method: 'post', path: '/api/status-log/convert-maintenance', roles: ['admin'] },
      { method: 'post', path: '/api/incidents/from-template', roles: ['admin', 'desk'] },
      { method: 'post', path: '/api/maintenances/from-template', roles: ['admin', 'desk', 'pm'] },
      { method: 'post', path: '/api/notifications/send-from-collection', roles: ['admin', 'desk'] },
      { method: 'get', path: '/api/subscribers/count', roles: ['admin', 'desk'] },
      { method: 'get', path: '/api/system-info', roles: ['admin'] },
      { method: 'get', path: '/api/dashboard-stats', roles: ['admin', 'desk', 'pm'] },
    ]
    const clients = { admin: data.admin, desk: data.desk, pm: data.pm }
    for (const route of routes) {
      for (const [role, client] of Object.entries(clients) as Array<['admin' | 'desk' | 'pm', Client]>) {
        const response = await (route.method === 'get' ? client.get(route.path) : client.post(route.path, { data: {} }))
        const label = `${route.method} ${route.path} als ${role}`
        if (route.roles.includes(role)) allowedByRole(response)
        else expect(response.status(), label).toBe(403)
      }
      const none = await (route.method === 'get' ? data.none.get(route.path) : data.none.post(route.path, { data: {} }))
      expect(none.status(), `${route.method} ${route.path} ohne Rolle`).toBe(403)
    }
  })

  test('Dashboard-Zahlen: Produktmanager sieht weder Abonnenten noch Benachrichtigungen', { tag: ['@api', '@system'] }, async () => {
    const stats = async (client: Client) => (await (await client.get('/api/dashboard-stats')).json()) as Record<string, number>
    const pm = await stats(data.pm)
    expect(pm.emailSubscribers).toBe(0)
    expect(pm.smsSubscribers).toBe(0)
    expect(pm.pendingSubscribers).toBe(0)
    expect(pm.pendingNotifications).toBe(0)
    const desk = await stats(data.desk)
    expect(desk.emailSubscribers).toBe(0)
    expect(desk.pendingSubscribers).toBe(0)
  })

  test('Dashboard-Zahlen: Konten mit Rolle, aber ohne Bereich bekommen Nullen statt eines Fehlers (#395)', { tag: ['@api', '@system'] }, async () => {
    for (const [label, client] of [['ServiceDesk', data.deskNone], ['Produktmanager', data.pmNone]] as const) {
      const response = await client.get('/api/dashboard-stats')
      expect(response.status(), `${label} ohne Bereich`).toBe(200)
      const stats = (await response.json()) as Record<string, number | boolean>
      for (const key of ['activeIncidents', 'upcomingMaintenances', 'pendingNotifications', 'scheduledNotifications', 'emailSubscribers', 'smsSubscribers', 'pendingSubscribers']) {
        expect(stats[key], `${label} ${key}`).toBe(0)
      }
    }
  })

  test('Dashboard-Zahlen: Konten mit Gruppenliste zählen nur Meldungen ihrer Gruppen (Störungen, Wartungen, Entwürfe)', { tag: ['@api', '@system'] }, async () => {
    const keys = ['activeIncidents', 'upcomingMaintenances', 'pendingNotifications'] as const
    const stats = async (client: Client) => (await (await client.get('/api/dashboard-stats')).json()) as Record<(typeof keys)[number] | `${(typeof keys)[number]}Total`, number> & { scoped: boolean }
    const clients = { admin: data.admin, deskAll: data.deskAll, desk: data.desk }
    const before = { admin: await stats(clients.admin), deskAll: await stats(clients.deskAll), desk: await stats(clients.desk) }
    const draftFor = async (incident: number) => {
      const response = await data.admin.post('/api/notifications', { data: { title: `Entwurf ${unique()}`, channel: 'email', status: 'draft', subject: 'x', relatedIncident: incident } })
      expect(response.status()).toBe(201)
    }
    // Je eine Störung, eine Wartung und ein Entwurf in der fremden Gruppe B: nur „alle Dienstgruppen“ und Admin zählen sie
    const foreignIncident = await createIncident(data.admin, `Zahl B ${unique()}`, [data.svcB])
    expect(foreignIncident.status()).toBe(201)
    expect((await data.admin.post('/api/maintenances', { data: maintenanceBody(`Zahl B ${unique()}`, [data.svcB]) })).status()).toBe(201)
    await draftFor(((await foreignIncident.json()) as { doc: { id: number } }).doc.id)
    const afterForeign = { admin: await stats(clients.admin), deskAll: await stats(clients.deskAll), desk: await stats(clients.desk) }
    // Eine Störung legt von selbst einen Entwurf an: Die Zahl der Entwürfe steigt um mindestens 1, die der Störungen und Wartungen um genau 1
    for (const key of keys) {
      const added = afterForeign.admin[key] - before.admin[key]
      expect(added, `Admin ${key}`).toBeGreaterThanOrEqual(1)
      if (key !== 'pendingNotifications') expect(added, `Admin ${key}`).toBe(1)
      expect(afterForeign.deskAll[key] - before.deskAll[key], `ServiceDesk alle ${key}`).toBe(added)
      expect(afterForeign.desk[key], `ServiceDesk Gruppe A ${key}`).toBe(before.desk[key])
    }
    // Konto mit Gruppenliste: zusätzlich die Gesamtzahl über alle Gruppen, gleich der Zahl des Admins. Admin und „alle Dienstgruppen“ ohne zweite Zahl
    expect(afterForeign.desk.scoped).toBe(true)
    expect(afterForeign.admin.scoped).toBe(false)
    expect(afterForeign.deskAll.scoped).toBe(false)
    for (const key of keys) {
      expect(afterForeign.desk[`${key}Total`], `Gesamtzahl ${key}`).toBe(afterForeign.admin[key])
      expect(afterForeign.admin[`${key}Total`], `Admin ${key}Total`).toBe(afterForeign.admin[key])
      expect(afterForeign.deskAll[`${key}Total`], `ServiceDesk alle ${key}Total`).toBe(afterForeign.deskAll[key])
    }
    // Dieselben drei in der eigenen Gruppe A: jetzt zählt auch das Konto mit Gruppenliste
    const ownIncident = await createIncident(data.admin, `Zahl A ${unique()}`, [data.svcA])
    expect(ownIncident.status()).toBe(201)
    expect((await data.admin.post('/api/maintenances', { data: maintenanceBody(`Zahl A ${unique()}`, [data.svcA]) })).status()).toBe(201)
    await draftFor(((await ownIncident.json()) as { doc: { id: number } }).doc.id)
    const afterOwn = await stats(clients.desk)
    for (const key of keys) {
      expect(afterOwn[key] - before.desk[key], `ServiceDesk Gruppe A nach eigener Meldung ${key}`).toBeGreaterThanOrEqual(1)
      if (key !== 'pendingNotifications') expect(afterOwn[key], `ServiceDesk Gruppe A nach eigener Meldung ${key}`).toBe(before.desk[key] + 1)
    }
    // Produktmanager mit Gruppe A: Wartungen und Störungen der Gruppe, keine Entwürfe
    const pm = await stats(data.pm)
    expect(pm.scoped).toBe(true)
    expect(pm.pendingNotifications).toBe(0)
    expect(pm.upcomingMaintenances).toBeGreaterThanOrEqual(1)
    expect(pm.upcomingMaintenances).toBeLessThan((await stats(clients.admin)).upcomingMaintenances)
  })

  test('Benachrichtigung senden: ServiceDesk nur für Entwürfe zu Meldungen seiner Gruppen', { tag: ['@admin', '@abonnenten'] }, async () => {
    const draft = async (incident: number) => {
      const response = await data.admin.post('/api/notifications', { data: { title: `Entwurf ${unique()}`, channel: 'email', status: 'draft', subject: 'x', relatedIncident: incident } })
      expect(response.status()).toBe(201)
      return (await response.json()).doc.id as number
    }
    const foreign = await draft(data.incB)
    const mixed = await draft(data.incMix)
    for (const id of [foreign, mixed]) {
      notAllowed(await data.desk.post('/api/notifications/send-from-collection', { data: { notificationId: id } }))
      notAllowed(await data.pm.post('/api/notifications/send-from-collection', { data: { notificationId: id } }))
    }
  })

  test('Benachrichtigungen: ServiceDesk liest Entwürfe zu Meldungen seiner Gruppen, ändert, löscht und legt nur solche an, deren Dienste alle in seinen Gruppen liegen', { tag: ['@admin', '@abonnenten'] }, async () => {
    const body = (extra: Record<string, unknown>) => ({ title: `Entwurf ${unique()}`, channel: 'email', status: 'draft', subject: 'x', ...extra })
    const draft = async (extra: Record<string, unknown>) => {
      const response = await data.admin.post('/api/notifications', { data: body(extra) })
      expect(response.status()).toBe(201)
      return (await response.json()).doc.id as number
    }
    const own = await draft({ relatedIncident: data.incA })
    const mixed = await draft({ relatedIncident: data.incMix })
    const foreign = await draft({ relatedIncident: data.incB })
    const withoutRelation = await draft({})
    const ids = async (client: Client) => ((await (await client.get('/api/notifications?limit=500&depth=0')).json()) as { docs: Array<{ id: number }> }).docs.map((doc) => doc.id)

    // Lesen wie bei den Meldungen: mindestens ein Dienst der eigenen Gruppen, Entwürfe ohne Bezug nicht
    const deskIds = await ids(data.desk)
    expect(deskIds).toContain(own)
    expect(deskIds).toContain(mixed)
    expect(deskIds).not.toContain(foreign)
    expect(deskIds).not.toContain(withoutRelation)
    denied(await data.desk.get(`/api/notifications/${foreign}`))
    // „alle Dienstgruppen“ und Admin sehen alles
    for (const client of [data.deskAll, data.admin]) {
      const all = await ids(client)
      for (const id of [own, mixed, foreign, withoutRelation]) expect(all).toContain(id)
    }

    // Ändern und Löschen
    expect((await data.desk.patch(`/api/notifications/${own}`, { data: { subject: 'geändert' } })).status()).toBe(200)
    for (const id of [mixed, foreign, withoutRelation]) {
      denied(await data.desk.patch(`/api/notifications/${id}`, { data: { subject: 'fremd' } }))
      denied(await data.desk.delete(`/api/notifications/${id}`))
    }
    // Ein eigener Entwurf lässt sich nicht auf eine fremde Meldung umhängen
    denied(await data.desk.patch(`/api/notifications/${own}`, { data: { relatedIncident: data.incB } }))
    expect((await data.deskAll.patch(`/api/notifications/${foreign}`, { data: { subject: 'alle' } })).status()).toBe(200)

    // Anlegen: Bezugsobjekt im eigenen Bereich
    expect((await data.desk.post('/api/notifications', { data: body({ relatedIncident: data.incA }) })).status()).toBe(201)
    for (const extra of [{ relatedIncident: data.incB }, { relatedIncident: data.incMix }, {}]) {
      const response = await data.desk.post('/api/notifications', { data: body(extra) })
      expect(response.status()).toBeGreaterThanOrEqual(400)
      expect(response.status()).toBeLessThan(500)
    }
    expect((await data.deskAll.post('/api/notifications', { data: body({}) })).status()).toBe(201)

    // Störung und Wartung zugleich (nur über die Schnittstelle möglich): beide müssen im eigenen Bereich liegen
    const maintenance = await data.admin.post('/api/maintenances', { data: maintenanceBody(`Fremde Wartung ${unique()}`, [data.svcB]) })
    expect(maintenance.status()).toBe(201)
    const foreignMaintenance = (await maintenance.json()).doc.id as number
    denied(await data.desk.post('/api/notifications', { data: body({ relatedIncident: data.incA, relatedMaintenance: foreignMaintenance }) }))
    denied(await data.desk.patch(`/api/notifications/${own}`, { data: { relatedMaintenance: foreignMaintenance } }))

    // Löschen im eigenen Bereich
    expect((await data.desk.delete(`/api/notifications/${own}`)).status()).toBe(200)
  })

  test('Menü und Seiten je Rolle',{ tag: ['@admin', '@system'] }, async ({ browser }) => {
    const nav = async (client: Client, path: string) => {
      const context = await browser.newContext({ baseURL: ORIGIN, storageState: await client.storageState() })
      const page = await context.newPage()
      const response = await page.goto(path, { waitUntil: 'domcontentloaded', timeout: 120000 })
      return { page, context, status: response?.status() ?? 0 }
    }
    const pmDash = await nav(data.pm, '/admin')
    try {
      await expect(pmDash.page.locator('a[href="/admin/verfuegbarkeitsbericht"]').first()).toBeVisible({ timeout: 60000 })
      await expect(pmDash.page.locator('a[href="/admin/protokoll-pflege"]')).toHaveCount(0)
      await expect(pmDash.page.locator('a[href="/admin/collections/subscribers"]')).toHaveCount(0)
    } finally {
      await pmDash.context.close()
    }
    const pmStatusLog = await nav(data.pm, '/admin/protokoll-pflege')
    try {
      expect(pmStatusLog.status).toBe(404)
    } finally {
      await pmStatusLog.context.close()
    }
    const deskReport = await nav(data.desk, '/admin/verfuegbarkeitsbericht')
    try {
      expect(deskReport.status).toBe(404)
    } finally {
      await deskReport.context.close()
    }
    const deskDash = await nav(data.desk, '/admin')
    try {
      await expect(deskDash.page.locator('a[href="/admin/collections/incidents"]').first()).toBeVisible({ timeout: 60000 })
      await expect(deskDash.page.locator('a[href="/admin/verfuegbarkeitsbericht"]')).toHaveCount(0)
    } finally {
      await deskDash.context.close()
    }
    const none = await nav(data.none, '/admin')
    try {
      await expect(none.page.locator('a[href="/admin/collections/incidents"]')).toHaveCount(0)
    } finally {
      await none.context.close()
    }
  })

  test('Bericht: Produktmanager sieht nur Dienstgruppen seines Bereichs, Admin alle', { tag: ['@api', '@bericht'] }, async () => {
    const groupIds = async (client: Client) => {
      const response = await client.get('/api/availability-report')
      expect(response.status()).toBe(200)
      return ((await response.json()) as { groupList: Array<{ id: number }> }).groupList.map((entry) => entry.id)
    }
    expect(await groupIds(data.pm)).toEqual([data.groupA])
    const adminIds = await groupIds(data.admin)
    expect(adminIds).toContain(data.groupA)
    expect(adminIds).toContain(data.groupB)
  })

  test('Bericht: fremde Gruppe in der Adresse wird abgelehnt, auch beim Export', { tag: ['@api', '@bericht'] }, async () => {
    const foreign = await data.pm.get(`/api/availability-report?view=groups&group=${data.groupB}`)
    expect(foreign.status()).toBe(400)
    expect(JSON.stringify(await foreign.json())).not.toContain(`Rollen DB`)
    denied(await data.pm.get(`/api/availability-report/export?format=zip&group=${data.groupB}`))
    expect((await data.pm.get(`/api/availability-report/export?format=zip&group=${data.groupA}`)).status()).toBe(200)
    expect((await data.admin.get(`/api/availability-report/export?format=zip&group=${data.groupB}`)).status()).toBe(200)
  })

  test('Rollenänderung wirkt bei der nächsten Anfrage ohne neue Anmeldung', { tag: ['@admin', '@system'] }, async () => {
    expect((await data.admin.patch(`/api/users/${data.deskId}`, { data: { roles: [] } })).status()).toBe(200)
    denied(await createIncident(data.desk, 'Nach Entzug', [data.svcA]))
    expect((await data.admin.patch(`/api/users/${data.deskId}`, { data: { roles: ['servicedesk'] } })).status()).toBe(200)
    expect((await createIncident(data.desk, 'Nach Rückgabe', [data.svcA])).status()).toBe(201)
  })
})
