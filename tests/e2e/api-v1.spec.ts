import { expect } from '@playwright/test'
import { test } from '../utils/test'
import {
  createServiceGroup,
  createService,
  createIncident,
  createMaintenance,
  updateService,
  updateSettings,
} from '../utils/payload-helpers'

/**
 * Public v1 API, feeds and OpenAPI document.
 */

async function seed() {
  const uid = Date.now()
  const group = await createServiceGroup({ name: `API Group ${uid}`, slug: `api-group-${uid}` })
  const service = await createService({ name: `API Service ${uid}`, slug: `api-service-${uid}`, group: group.id })

  const incident = await createIncident({
    title: `API Incident ${uid}`,
    affectedServices: [service.id],
    updates: [
      { status: 'investigating', message: 'Looking into it' },
      { status: 'identified', message: 'Cause found' },
    ],
  })

  const start = new Date(Date.now() + 2 * 86400 * 1000)
  const end = new Date(start.getTime() + 2 * 3600 * 1000)
  const maintenance = await createMaintenance({
    title: `API Maintenance ${uid}`,
    scheduledStartAt: start.toISOString(),
    scheduledEndAt: end.toISOString(),
    duration: '~2 hours',
    affectedServices: [service.id],
  })

  return { uid, group, service, incident, maintenance }
}

test.describe('GET /api/v1/status', { tag: ['@api', '@schnittstelle'] }, () => {
  test('returns aggregated status with CORS and caching headers', async ({ request }) => {
    const { service, incident, maintenance } = await seed()

    const response = await request.get('/api/v1/status')
    expect(response.status()).toBe(200)
    expect(response.headers()['access-control-allow-origin']).toBe('*')
    expect(response.headers()['cache-control']).toContain('max-age=30')
    expect(response.headers()['etag']).toBeTruthy()

    const { data } = await response.json()
    expect(['operational', 'degraded', 'partial', 'major', 'maintenance']).toContain(data.status)
    expect(typeof data.siteName).toBe('string')

    const groupServices = data.serviceGroups.flatMap((g: { services: Array<{ slug: string }> }) => g.services)
    expect(groupServices.map((s: { slug: string }) => s.slug)).toContain(service.slug)

    expect(data.activeIncidents.map((i: { shortId: string }) => i.shortId)).toContain(incident.shortId)
    expect(data.activeMaintenances.map((m: { shortId: string }) => m.shortId)).toContain(maintenance.shortId)
  })

  test('answers 304 to a matching If-None-Match', async ({ request }) => {
    const first = await request.get('/api/v1/status')
    const etag = first.headers()['etag']
    const second = await request.get('/api/v1/status', { headers: { 'If-None-Match': etag } })
    expect(second.status()).toBe(304)
  })

  test('answers CORS preflight', async ({ request }) => {
    const response = await request.fetch('/api/v1/status', { method: 'OPTIONS' })
    expect(response.status()).toBe(204)
    expect(response.headers()['access-control-allow-methods']).toContain('GET')
  })
})

test.describe('GET /api/v1/incidents', { tag: ['@api', '@schnittstelle'] }, () => {
  test('lists and filters incidents', async ({ request }) => {
    const { service, incident } = await seed()

    const all = await request.get('/api/v1/incidents?limit=100')
    expect(all.status()).toBe(200)
    const body = await all.json()
    expect(body.meta).toMatchObject({ page: 1, limit: 100 })
    const found = body.data.find((i: { shortId: string }) => i.shortId === incident.shortId)
    expect(found).toBeTruthy()
    expect(found.status).toBe('identified')
    expect(found.url).toContain(`/i/${incident.shortId}`)
    expect(found.updates[0].status).toBe('identified') // newest first
    expect(found.affectedServices).toEqual([{ slug: service.slug, name: service.name, shortCode: null }])
    expect(found).not.toHaveProperty('id')

    const byService = await request.get(`/api/v1/incidents?service=${service.slug}`)
    const byServiceBody = await byService.json()
    expect(byServiceBody.data.map((i: { shortId: string }) => i.shortId)).toEqual([incident.shortId])

    const resolved = await request.get(`/api/v1/incidents?status=resolved&service=${service.slug}`)
    expect((await resolved.json()).data).toEqual([])
  })

  test('returns a single incident and problem+json for unknown ids', async ({ request }) => {
    const { incident } = await seed()

    const ok = await request.get(`/api/v1/incidents/${incident.shortId}`)
    expect(ok.status()).toBe(200)
    expect((await ok.json()).data.title).toBe(incident.title)

    const missing = await request.get('/api/v1/incidents/does-not-exist')
    expect(missing.status()).toBe(404)
    expect(missing.headers()['content-type']).toContain('application/problem+json')
    expect(await missing.json()).toMatchObject({ status: 404, title: 'Not Found' })
  })

  test('rejects invalid query parameters with 400 problem+json', async ({ request }) => {
    const response = await request.get('/api/v1/incidents?limit=1000&status=bogus')
    expect(response.status()).toBe(400)
    const body = await response.json()
    expect(body.status).toBe(400)
    expect(body.detail).toContain('limit')
    expect(body.detail).toContain('status')
  })
})

test.describe('GET /api/v1/maintenances', { tag: ['@api', '@schnittstelle'] }, () => {
  test('lists active maintenances with schedule, description and services', async ({ request }) => {
    const { service, maintenance } = await seed()

    const response = await request.get(`/api/v1/maintenances?status=active&service=${service.slug}`)
    expect(response.status()).toBe(200)
    const { data } = await response.json()
    expect(data).toHaveLength(1)
    expect(data[0]).toMatchObject({
      shortId: maintenance.shortId,
      status: 'upcoming',
      duration: '~2 hours',
      scheduledStartAt: maintenance.scheduledStartAt,
      scheduledEndAt: maintenance.scheduledEndAt,
      descriptionHtml: null,
      descriptionText: null,
      completedAt: null,
      cancelledAt: null,
    })
    expect(data[0].affectedServices).toEqual([{ slug: service.slug, name: service.name, shortCode: null }])

    const single = await request.get(`/api/v1/maintenances/${maintenance.shortId}`)
    expect((await single.json()).data.url).toContain(`/m/${maintenance.shortId}`)
  })

  test('date window filters', async ({ request }) => {
    const { service, maintenance } = await seed()
    const start = new Date(maintenance.scheduledStartAt)
    const before = new Date(start.getTime() - 3600 * 1000).toISOString()
    const after = new Date(start.getTime() + 24 * 3600 * 1000).toISOString()

    const inWindow = await request.get(`/api/v1/maintenances?service=${service.slug}&from=${before}&to=${after}`)
    expect((await inWindow.json()).data).toHaveLength(1)

    const outOfWindow = await request.get(`/api/v1/maintenances?service=${service.slug}&to=${before}`)
    expect((await outOfWindow.json()).data).toHaveLength(0)
  })
})

test.describe('GET /api/v1/services', { tag: ['@api', '@schnittstelle'] }, () => {
  test('lists services keyed by slug with group', async ({ request }) => {
    const { group, service } = await seed()
    const response = await request.get('/api/v1/services')
    expect(response.status()).toBe(200)
    const { data } = await response.json()
    const found = data.find((s: { slug: string }) => s.slug === service.slug)
    // seed() legt eine offene Störung an. Sie setzt den Dienst auf ihre Auswirkung (Standard: „degraded“).
    expect(found).toMatchObject({ name: service.name, status: 'degraded', group: { slug: group.slug, name: group.name } })
  })
})

test.describe('GET /api/v1/groups', { tag: ['@api', '@schnittstelle'] }, () => {
  test('liefert Symbol, Status und Anzahl; leere Gruppen und beendete Dienste zählen nicht', async ({ request }) => {
    const id = Date.now()
    const mitDiensten = await createServiceGroup({ name: `Gruppen Voll ${id}`, icon: 'Database' })
    const nurBeendet = await createServiceGroup({ name: `Gruppen Beendet ${id}`, icon: 'Cloud' })
    const leer = await createServiceGroup({ name: `Gruppen Leer ${id}` })
    await createService({ name: `Gruppen A ${id}`, group: mitDiensten.id })
    await createService({ name: `Gruppen B ${id}`, group: mitDiensten.id, status: 'partial' })
    await createService({
      name: `Gruppen Alt ${id}`,
      group: nurBeendet.id,
      startsAt: new Date(Date.now() - 20 * 86400_000).toISOString(),
      endsAt: new Date(Date.now() - 10 * 86400_000).toISOString(),
    })

    const response = await request.get('/api/v1/groups')
    expect(response.status()).toBe(200)
    expect(response.headers()['access-control-allow-origin']).toBe('*')
    expect(response.headers()['cache-control']).toContain('max-age=30')
    const { data } = await response.json()
    const find = (slug: string) => data.find((g: { slug: string }) => g.slug === slug)

    expect(find(mitDiensten.slug)).toEqual({
      slug: mitDiensten.slug,
      name: mitDiensten.name,
      description: null,
      icon: 'Database',
      status: 'partial',
      serviceCount: 2,
    })
    expect(find(nurBeendet.slug)).toBeUndefined()
    expect(find(leer.slug)).toBeUndefined()

    // dieselben Gruppen und Zustände wie in /status, dort mit Symbol
    const status = (await (await request.get('/api/v1/status')).json()).data
    const inStatus = status.serviceGroups.find((g: { slug: string }) => g.slug === mitDiensten.slug)
    expect(inStatus).toMatchObject({ icon: 'Database', status: 'partial' })
    expect(inStatus.services).toHaveLength(2)
  })

  test('lehnt Schreibzugriffe ab (405)', async ({ request }) => {
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
      const response = await request.fetch('/api/v1/groups', { method, data: {} })
      expect(response.status(), method).toBe(405)
    }
  })
})

test.describe('GET /api/v1/availability', { tag: ['@api', '@schnittstelle', '@lagebild'] }, () => {
  test.describe.configure({ mode: 'serial' })

  test.afterAll(async () => {
    await updateSettings({ lagebildVariant: 'off', lagebildPeriodDays: '14', lagebildBarHours: '12' })
  })

  const percent = (value: number) => `${new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value)} %`

  test('antwortet 404, solange die Seite keine Verfügbarkeit zeigt (Lagebild aus)', async ({ request }) => {
    await updateSettings({ lagebildVariant: 'off' })
    const response = await request.get('/api/v1/availability')
    expect(response.status()).toBe(404)
    expect(response.headers()['content-type']).toContain('application/problem+json')
    expect((await response.json()).detail).toMatch(/switched off/)
  })

  test('liefert dieselben Werte wie die Startseite, Zeitraum und Rechenstand', async ({ page, request }) => {
    const id = Date.now()
    const group = await createServiceGroup({ name: `Verfuegbarkeit Gruppe ${id}`, icon: 'Server' })
    const gestoert = await createService({ name: `Verfuegbarkeit Gestoert ${id}`, group: group.id })
    const heil = await createService({ name: `Verfuegbarkeit Heil ${id}`, group: group.id })
    await updateService(gestoert.id, { status: 'partial' })
    await updateSettings({ lagebildVariant: 'a', lagebildPeriodDays: '14', lagebildBarHours: '12' })

    const response = await request.get('/api/v1/availability')
    expect(response.status()).toBe(200)
    expect(response.headers()['access-control-allow-origin']).toBe('*')
    expect(response.headers()['cache-control']).toContain('max-age=30')
    const { data } = await response.json()
    expect(data.periodDays).toBe(14)
    expect(new Date(data.computedAt).toISOString()).toBe(data.computedAt)
    expect(Math.abs(Date.now() - new Date(data.computedAt).getTime())).toBeLessThan(5 * 60_000)

    const found = data.groups.find((g: { slug: string }) => g.slug === group.slug)
    const apiService = (slug: string) => found.services.find((s: { slug: string }) => s.slug === slug)
    // Der Dienst ohne Störung war die ganze bekannte Zeit verfügbar, der gestörte nicht, die Gruppe zählt den schlechtesten
    expect(apiService(heil.slug).availability).toBe(100)
    expect(apiService(gestoert.slug).availability).toBeLessThan(100)
    expect(found.availability).toBe(apiService(gestoert.slug).availability)
    expect(found.services.map((s: { slug: string }) => s.slug).sort()).toEqual([gestoert.slug, heil.slug].sort())

    // Dieselben Prozentwerte stehen auf der Startseite
    await page.goto('/')
    const view = page.getByTestId('lagebild-a')
    const allTile = page.getByTestId('lagebild-tile-all').locator('button[aria-expanded]')
    if ((await allTile.getAttribute('aria-expanded')) !== 'true') await allTile.click()
    await expect(page.getByTestId('lagebild-panel-all').getByTestId('all-groups-row').filter({ hasText: group.name })).toContainText(percent(found.availability))
    await view.locator('button[aria-expanded]', { hasText: `Verfuegbarkeit Gruppe ${id}` }).first().click()
    const panel = page.getByTestId(`lagebild-panel-${group.id}`)
    await expect(panel.locator('li', { hasText: gestoert.name })).toContainText(percent(apiService(gestoert.slug).availability))
    await expect(panel.locator('li', { hasText: heil.name })).toContainText(percent(100))
  })

  test('period wählt die Stufen der Seite, alles andere ist 400', async ({ request }) => {
    await updateSettings({ lagebildVariant: 'a' })
    for (const days of [14, 30, 90, 180, 365]) {
      const response = await request.get(`/api/v1/availability?period=${days}`)
      expect(response.status(), String(days)).toBe(200)
      expect((await response.json()).data.periodDays).toBe(days)
    }
    for (const bad of ['7', 'abc', '', '15']) {
      const response = await request.get(`/api/v1/availability?period=${bad}`)
      expect(response.status(), bad).toBe(400)
      expect(response.headers()['content-type']).toContain('application/problem+json')
    }
  })

  test('lehnt Schreibzugriffe ab (405) und steht im OpenAPI-Dokument', async ({ request }) => {
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
      const response = await request.fetch('/api/v1/availability', { method, data: {} })
      expect(response.status(), method).toBe(405)
    }
    const doc = await (await request.get('/api/v1/openapi.json')).json()
    expect(Object.keys(doc.paths)).toContain('/availability')
  })
})

test.describe('Feld maintenance an den Diensten', { tag: ['@api', '@schnittstelle', '@wartungen'] }, () => {
  test('wahr, solange eine Wartung „In Arbeit“ den Dienst nennt, sonst falsch (/services und /status)', async ({ request }) => {
    const id = Date.now()
    const group = await createServiceGroup({ name: `Schnittstelle Wartung ${id}`, icon: 'Server' })
    const gewartet = await createService({ name: `Gewartet ${id}`, group: group.id })
    const bevorstehend = await createService({ name: `Bevorstehend ${id}`, group: group.id })
    const frei = await createService({ name: `Frei ${id}`, group: group.id })
    await createMaintenance({
      title: `Läuft ${id}`,
      status: 'in_progress',
      scheduledStartAt: new Date(Date.now() - 3600_000).toISOString(),
      scheduledEndAt: new Date(Date.now() + 3600_000).toISOString(),
      affectedServices: [gewartet.id],
    })
    await createMaintenance({
      title: `Bald ${id}`,
      status: 'upcoming',
      scheduledStartAt: new Date(Date.now() + 2 * 3600_000).toISOString(),
      scheduledEndAt: new Date(Date.now() + 4 * 3600_000).toISOString(),
      affectedServices: [bevorstehend.id],
    })

    const { data } = await (await request.get('/api/v1/services')).json()
    const flag = (slug: string) => data.find((s: { slug: string }) => s.slug === slug).maintenance
    expect([flag(gewartet.slug), flag(bevorstehend.slug), flag(frei.slug)]).toEqual([true, false, false])

    const status = (await (await request.get('/api/v1/status')).json()).data
    const grouped = status.serviceGroups.flatMap((g: { services: Array<{ slug: string; maintenance: boolean }> }) => g.services)
    const inStatus = (slug: string) => grouped.find((s: { slug: string }) => s.slug === slug).maintenance
    expect([inStatus(gewartet.slug), inStatus(bevorstehend.slug), inStatus(frei.slug)]).toEqual([true, false, false])
  })
})

test.describe('OpenAPI', { tag: ['@api', '@schnittstelle'] }, () => {
  test('serves a valid-looking OpenAPI 3.1 document', async ({ request }) => {
    const response = await request.get('/api/v1/openapi.json')
    expect(response.status()).toBe(200)
    const doc = await response.json()
    expect(doc.openapi).toBe('3.1.0')
    expect(Object.keys(doc.paths)).toEqual(
      expect.arrayContaining(['/status', '/incidents', '/incidents/{shortId}', '/maintenances', '/maintenances/{shortId}', '/services', '/groups']),
    )
    expect(doc.components.schemas.Maintenance.properties.scheduledStartAt.format).toBe('date-time')
    expect(JSON.stringify(doc)).not.toContain('"$schema"')
    expect(doc.security).toEqual([])
  })
})

test.describe('Feeds', { tag: ['@api', '@schnittstelle'] }, () => {
  test('Atom feed contains incidents and maintenances', async ({ request }) => {
    const { incident, maintenance } = await seed()
    const response = await request.get('/feed.atom')
    expect(response.status()).toBe(200)
    expect(response.headers()['content-type']).toContain('application/atom+xml')
    const xml = await response.text()
    expect(xml).toContain('<feed xmlns="http://www.w3.org/2005/Atom"')
    expect(xml).toContain(`/i/${incident.shortId}`)
    expect(xml).toContain(`/m/${maintenance.shortId}`)
  })

  test('iCalendar feed contains upcoming maintenance as VEVENT', async ({ request }) => {
    const { maintenance } = await seed()
    const response = await request.get('/maintenances.ics')
    expect(response.status()).toBe(200)
    expect(response.headers()['content-type']).toContain('text/calendar')
    const ics = await response.text()
    expect(ics.startsWith('BEGIN:VCALENDAR')).toBe(true)
    expect(ics).toContain(`UID:${maintenance.shortId}@`)
    expect(ics).toContain('STATUS:CONFIRMED')
    expect(ics).toMatch(/DTSTART:\d{8}T\d{6}Z/)
  })

  test('status page advertises the feeds', async ({ page }) => {
    await page.goto('/')
    await expect(page.locator('link[rel="alternate"][type="application/atom+xml"]')).toHaveAttribute('href', /feed\.atom/)
    await expect(page.locator('link[rel="alternate"][type="text/calendar"]')).toHaveAttribute('href', /maintenances\.ics/)
  })
})
test.describe('Kürzel in der Schnittstelle (Issue #421)', { tag: ['@api', '@schnittstelle', '@dienste'] }, () => {
  const newCode = () => Math.floor(Math.random() * 36 ** 4).toString(36).padStart(4, '0').toUpperCase()
  type Named = { slug: string; shortCode: string | null }

  test('sucht Dienste, Vorfälle, Wartungen und den Status über Kürzel, Name und Gruppe', async ({ request }) => {
    const first = await seed()
    const second = await seed()
    await updateService(second.service.id, { status: 'major' })
    const code = newCode()
    const assigned = await request.post('/api/short-codes/assign', { data: { serviceId: first.service.id, code } })
    expect(assigned.status(), await assigned.text()).toBe(200)

    const get = async (path: string) => {
      const response = await request.get(`/api/v1${path}`)
      expect(response.status(), await response.text()).toBe(200)
      return (await response.json()).data
    }
    const found = (await get(`/services?shortCode=${code}`)) as Named[]
    expect(found.map((s) => [s.slug, s.shortCode])).toEqual([[first.service.slug, code]])
    expect(await get(`/services?shortCode=${newCode()}`)).toEqual([])
    expect((await request.get(`/api/v1/services?shortCode=${code.toLowerCase()}x`)).status()).toBe(400)
    expect(((await get(`/services?name=${encodeURIComponent(first.service.name)}`)) as Named[]).map((s) => s.slug)).toEqual([first.service.slug])
    expect(((await get(`/services?group=${first.group.slug}`)) as Named[]).map((s) => s.slug)).toEqual([first.service.slug])

    const incidents = (await get(`/incidents?shortCode=${code}`)) as Array<{ shortId: string }>
    expect(incidents.map((i) => i.shortId)).toEqual([first.incident.shortId])
    const maintenances = (await get(`/maintenances?shortCode=${code}`)) as Array<{ shortId: string }>
    expect(maintenances.map((m) => m.shortId)).toEqual([first.maintenance.shortId])

    for (const query of [`shortCode=${code}`, `service=${first.service.slug}`, `group=${first.group.slug}`]) {
      const status = await get(`/status?${query}`)
      expect(status.serviceGroups.flatMap((g: { services: Named[] }) => g.services).map((s: Named) => s.slug), query).toEqual([first.service.slug])
      expect(status.activeIncidents.map((i: { shortId: string }) => i.shortId), query).toEqual([first.incident.shortId])
      expect(status.activeMaintenances.map((m: { shortId: string }) => m.shortId), query).toEqual([first.maintenance.shortId])
    }
    // Der Ausfall des anderen Dienstes zählt beim gesuchten nicht, in der ganzen Seite schon
    const mine = await get(`/status?shortCode=${code}`)
    expect(mine.status).not.toBe('major')
    expect((await get('/status')).status).toBe('major')

    expect((await request.get('/api/v1/status?name=Gibt-es-nicht')).status()).toBe(404)
    expect((await request.get(`/api/v1/status?shortCode=${newCode()}`)).status()).toBe(404)
    await updateService(second.service.id, { status: 'operational' })
  })
})
