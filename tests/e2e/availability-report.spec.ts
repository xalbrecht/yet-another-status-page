import { expect, type APIRequestContext } from '@playwright/test'
import { test } from '../utils/test'
import { createIncident, createService, createServiceGroup } from '../utils/payload-helpers'

/**
 * Daten der Berichtsseite über die JSON-Route. Die Admin-Seite selbst wird in der E2E-Umgebung nicht getestet.
 */
const currentMonth = () => new Date().toISOString().slice(0, 7)

async function report(request: APIRequestContext, query: string) {
  return request.get(`/api/availability-report?${query}`)
}

test.describe('Verfügbarkeitsbericht (Route)', { tag: ['@admin', '@bericht'] }, () => {
  test('liefert Kennzahlen und Rangliste für eine Gruppe', async ({ request }) => {
    const id = Date.now()
    const group = await createServiceGroup({ name: `Bericht ${id}`, icon: 'Server' })
    const a = await createService({ name: `Bericht Dienst A ${id}`, group: group.id })
    const b = await createService({ name: `Bericht Dienst B ${id}`, group: group.id })
    await createIncident({
      title: `Störung Bericht ${id} - Analysephase`,
      updates: [{ status: 'investigating', message: 'Wir untersuchen.' }],
      affectedServices: [a.id],
      impact: 'partial',
    })

    const response = await report(request, `period=${currentMonth()}&group=${group.id}`)
    expect(response.status()).toBe(200)
    const data = await response.json()
    expect(data.kpis.serviceCount).toBe(2)
    expect(data.ranking.map((row: { name: string }) => row.name).sort()).toEqual([a.name, b.name].sort())
    expect(data.heat.columns).toHaveLength(12)
    expect(data.period.partial).toBe(true)
  })

  test('ungültige Eingaben ergeben Status 400 mit Fehlertext', async ({ request }) => {
    for (const query of ['period=2026-13', 'period=custom&from=2026-10-05&to=2026-10-01', `period=${currentMonth()}&group=99999999`]) {
      const response = await report(request, query)
      expect(response.status(), query).toBe(400)
      expect(typeof (await response.json()).error).toBe('string')
    }
  })

  test('die Anzahl der schwächsten Dienste ist auf 10 begrenzt', async ({ request }) => {
    const response = await report(request, `period=${currentMonth()}&topN=99`)
    expect(response.status()).toBe(200)
    expect((await response.json()).weakest.length).toBeLessThanOrEqual(10)
  })

  test('ohne Gruppenwahl liefert die Gesamtansicht die Gruppenliste und kein Gruppenblatt', async ({ request }) => {
    const id = Date.now()
    const group = await createServiceGroup({ name: `Liste ${id}`, icon: 'Server' })
    await createService({ name: `Liste Dienst A ${id}`, group: group.id })
    await createService({ name: `Liste Dienst B ${id}`, group: group.id })

    const response = await report(request, `period=${currentMonth()}`)
    expect(response.status()).toBe(200)
    const data = await response.json()
    expect(data.sheet).toBeNull()
    const entry = data.groupList.find((item: { id: number }) => item.id === group.id)
    expect(entry.serviceCount).toBe(2)
  })

  test('view=groups ohne Gruppe wählt die schwächste Gruppe und liefert das Gruppenblatt', async ({ request }) => {
    const id = Date.now()
    const group = await createServiceGroup({ name: `Blatt ${id}`, icon: 'Server' })
    await createService({ name: `Blatt Dienst ${id}`, group: group.id })

    const response = await report(request, `period=${currentMonth()}&view=groups`)
    expect(response.status()).toBe(200)
    const data = await response.json()
    expect(data.groupList.length).toBeGreaterThan(0)
    expect(data.scope.groupId).toBe(data.groupList[0].id)
    expect(data.sheet).not.toBeNull()
    expect(data.sheet.month.key).toBe(currentMonth())
    expect(data.sheet.perDay.length).toBeGreaterThanOrEqual(1)
    expect(data.sheet.perDay.length).toBeLessThanOrEqual(31)
  })

  test('view=groups mit unbekannter Gruppe ergibt Status 400', async ({ request }) => {
    const response = await report(request, `period=${currentMonth()}&view=groups&group=99999999`)
    expect(response.status()).toBe(400)
    expect(typeof (await response.json()).error).toBe('string')
  })

  // Läuft nur, wenn der Server mit PAYLOAD_PUBLIC_ALLOW_WRITES=false gestartet wurde (E2E_ACCESS_LOCKED=1),
  // da die Testumgebung sonst alle Routen offen lässt.
  test('anonyme Anfrage wird mit Status 401 abgewiesen', async ({ request }) => {
    test.skip(process.env.E2E_ACCESS_LOCKED !== '1', 'Server läuft mit offenen Schreibrechten')
    const response = await report(request, `period=${currentMonth()}`)
    expect(response.status()).toBe(401)
  })
})

test.describe('Verfügbarkeitsbericht: beendete Dienste (Route)', { tag: ['@admin', '@bericht'] }, () => {
  const DAY = 24 * 3600 * 1000
  const daysFromNow = (days: number) => new Date(Date.now() + days * DAY).toISOString()

  test('beendete Dienste erscheinen nur mit dem Schalter, mit Ende und Aktiv-Werten', async ({ request }) => {
    const id = Date.now()
    const group = await createServiceGroup({ name: `Bericht Ende ${id}`, icon: 'Server' })
    const active = await createService({ name: `Bericht aktiv ${id}`, group: group.id, startsAt: daysFromNow(-10) })
    const ended = await createService({ name: `Bericht beendet ${id}`, group: group.id, startsAt: daysFromNow(-10), endsAt: daysFromNow(-2) })
    const later = await createService({ name: `Bericht spaeter ${id}`, group: group.id, startsAt: daysFromNow(5) })

    const without = await (await report(request, `period=${currentMonth()}&group=${group.id}`)).json()
    expect(without.ranking.map((row: { name: string }) => row.name)).toEqual([active.name])

    const withSwitch = await (await report(request, `period=${currentMonth()}&group=${group.id}&ended=true`)).json()
    const names = withSwitch.ranking.map((row: { name: string }) => row.name).sort()
    expect(names).toEqual([active.name, ended.name].sort())
    expect(names).not.toContain(later.name)

    const row = (name: string) => withSwitch.ranking.find((entry: { name: string }) => entry.name === name)
    expect(row(active.name)).toMatchObject({ activeInPeriod: true, activeToday: true, endedAt: null })
    expect(row(ended.name)).toMatchObject({ activeToday: false })
    expect(typeof row(ended.name).endedAt).toBe('number')
    expect(withSwitch.kpis.serviceCount).toBe(2)
  })
})
