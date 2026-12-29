import { test } from 'node:test'
import assert from 'node:assert/strict'
import { checkMaintenanceInput, fillMaintenanceTemplate, missingMaintenanceFields, startIsInPast, zonedLocalToUtc } from '@/lib/maintenance-draft'

test('zonedLocalToUtc rechnet die Wanduhr der Zeitzone in UTC um (Winter- und Sommerzeit)', () => {
  assert.equal(zonedLocalToUtc('2026-11-25T22:00', 'Europe/Berlin'), '2026-11-25T21:00:00.000Z')
  assert.equal(zonedLocalToUtc('2026-07-01T22:00', 'Europe/Berlin'), '2026-07-01T20:00:00.000Z')
  assert.equal(zonedLocalToUtc('2026-11-25T22:00', 'UTC'), '2026-11-25T22:00:00.000Z')
  assert.equal(zonedLocalToUtc('2026-11-25T22:00', 'America/New_York'), '2026-11-26T03:00:00.000Z')
})

test('zonedLocalToUtc lehnt ungültige Eingaben und Zeitzonen ab', () => {
  assert.equal(zonedLocalToUtc('', 'UTC'), null)
  assert.equal(zonedLocalToUtc('25.11.2026 22:00', 'UTC'), null)
  assert.equal(zonedLocalToUtc('2026-02-31T10:00', 'UTC'), null)
  assert.equal(zonedLocalToUtc('2026-11-25T22:00', 'Kein/Ort'), null)
})

test('fillMaintenanceTemplate ersetzt Dienste, Gruppe, Beginn und Ende, lässt {{link}} stehen', () => {
  const texts = fillMaintenanceTemplate(
    { title: 'Wartung {{services}}', body: '{{start}} bis {{end}}. {{link}}', smsBody: 'Wartung {{group}}', ntfyBody: null },
    { services: 'Mail', group: 'Kommunikation', start: 'A', end: '' },
  )
  assert.deepEqual(texts, { title: 'Wartung Mail', body: 'A bis . {{link}}', smsBody: 'Wartung Kommunikation', ntfyBody: '' })
})

const draft = {
  groupId: '1',
  maintenanceKind: 'sla' as string | null,
  serviceIds: ['1'],
  startUtc: '2026-11-25T21:00:00.000Z',
  endUtc: null as string | null,
  endGiven: false,
  templateChoice: '3' as string | null,
  texts: { title: 'T', body: 'B', smsBody: '', ntfyBody: '' },
}

test('missingMaintenanceFields: Ende ist optional, vor dem Beginn aber ungültig', () => {
  assert.deepEqual(missingMaintenanceFields(draft), [])
  assert.deepEqual(missingMaintenanceFields({ ...draft, endGiven: true, endUtc: '2026-11-25T20:00:00.000Z' }), ['end-before-start'])
  assert.deepEqual(missingMaintenanceFields({ ...draft, endGiven: true, endUtc: null }), ['end-before-start'])
  assert.deepEqual(missingMaintenanceFields({ ...draft, endGiven: true, endUtc: '2026-11-26T01:00:00.000Z' }), [])
})

test('missingMaintenanceFields nennt Gruppe, Dienste, Beginn, Vorlage und Texte', () => {
  assert.deepEqual(missingMaintenanceFields({ ...draft, groupId: '', startUtc: null, templateChoice: null }), ['group', 'start', 'template'])
  assert.deepEqual(missingMaintenanceFields({ ...draft, serviceIds: [] }), ['services'])
  assert.deepEqual(missingMaintenanceFields({ ...draft, texts: { ...draft.texts, title: ' ', body: '' } }), ['title', 'body'])
})

test('missingMaintenanceFields: ohne Art der Wartung fehlt die Angabe, es gibt keine Vorgabe', () => {
  assert.deepEqual(missingMaintenanceFields({ ...draft, maintenanceKind: null }), ['maintenance-kind'])
  assert.deepEqual(missingMaintenanceFields({ ...draft, maintenanceKind: 'additional' }), [])
})

test('startIsInPast', () => {
  assert.equal(startIsInPast('2026-11-25T21:00:00.000Z', Date.parse('2026-11-26T00:00:00Z')), true)
  assert.equal(startIsInPast('2026-11-25T21:00:00.000Z', Date.parse('2026-11-25T00:00:00Z')), false)
  assert.equal(startIsInPast(null, 0), false)
})

test('checkMaintenanceInput nimmt eine vollständige Eingabe an, Ende ist optional', () => {
  const ok = checkMaintenanceInput({ title: 'T', message: 'M', maintenanceKind: 'sla', serviceIds: [1, 1, 2], start: '2026-11-25T21:00:00.000Z', smsBody: 'S' })
  assert.deepEqual(ok, { ok: true, value: { title: 'T', message: 'M', maintenanceKind: 'sla', serviceIds: [1, 2], start: '2026-11-25T21:00:00.000Z', smsBody: 'S' } })
  const withEnd = checkMaintenanceInput({ title: 'T', message: 'M', maintenanceKind: 'additional', serviceIds: [1], start: '2026-11-25T21:00:00.000Z', end: '2026-11-26T01:00:00.000Z' })
  assert.equal(withEnd.ok && withEnd.value.end, '2026-11-26T01:00:00.000Z')
})

test('checkMaintenanceInput nennt die fehlerhaften Felder', () => {
  assert.deepEqual(checkMaintenanceInput({}), { ok: false, errors: ['title', 'message', 'maintenanceKind', 'start', 'serviceIds'] })
  const bad = checkMaintenanceInput({ title: 'T', message: 'M', maintenanceKind: 'sla', serviceIds: [1], start: '2026-11-25T21:00:00.000Z', end: '2026-11-25T20:00:00.000Z' })
  assert.deepEqual(bad, { ok: false, errors: ['end'] })
  assert.deepEqual(checkMaintenanceInput({ title: 'T', message: 'M', maintenanceKind: 'sla', serviceIds: [0], start: 'kein Datum' }), { ok: false, errors: ['start', 'serviceIds'] })
})

test('checkMaintenanceInput lehnt fehlende und unbekannte Art der Wartung ab (HTTP 400 der Schnittstelle)', () => {
  const base = { title: 'T', message: 'M', serviceIds: [1], start: '2026-11-25T21:00:00.000Z' }
  assert.deepEqual(checkMaintenanceInput(base), { ok: false, errors: ['maintenanceKind'] })
  assert.deepEqual(checkMaintenanceInput({ ...base, maintenanceKind: '' }), { ok: false, errors: ['maintenanceKind'] })
  assert.deepEqual(checkMaintenanceInput({ ...base, maintenanceKind: 'SLA' }), { ok: false, errors: ['maintenanceKind'] })
  assert.deepEqual(checkMaintenanceInput({ ...base, maintenanceKind: true }), { ok: false, errors: ['maintenanceKind'] })
})

test('checkMaintenanceInput: Auswirkung auf den Dienst ist optional, nur ein Wahrheitswert gilt', () => {
  const base = { title: 'T', message: 'M', maintenanceKind: 'sla', serviceIds: [1], start: '2026-11-25T21:00:00.000Z' }
  const yes = checkMaintenanceInput({ ...base, affectsService: true })
  assert.equal(yes.ok && yes.value.affectsService, true)
  const no = checkMaintenanceInput({ ...base, affectsService: false })
  assert.equal(no.ok && no.value.affectsService, undefined, 'false entspricht der Vorgabe und wird nicht mitgeführt')
  const without = checkMaintenanceInput(base)
  assert.equal(without.ok && without.value.affectsService, undefined)
  assert.deepEqual(checkMaintenanceInput({ ...base, affectsService: 'ja' }), { ok: false, errors: ['affectsService'] })
  assert.deepEqual(checkMaintenanceInput({ ...base, affectsService: 1 }), { ok: false, errors: ['affectsService'] })
})

test('checkMaintenanceInput: Empfängerwahl wird übernommen, „alle“ weggelassen', () => {
  const base = { title: 'T', message: 'M', maintenanceKind: 'sla', start: '2027-01-02T18:00:00.000Z', serviceIds: [1] }
  const chosen = checkMaintenanceInput({ ...base, audience: 'selected', audienceGroups: [2, 2], audienceSubscribers: [5], templateId: 7 })
  assert.ok(chosen.ok)
  assert.deepEqual([chosen.value.audience, chosen.value.audienceGroups, chosen.value.audienceSubscribers, chosen.value.templateId], ['selected', [2], [5], 7])
  const all = checkMaintenanceInput({ ...base, audience: 'all', audienceGroups: [2] })
  assert.ok(all.ok)
  assert.equal('audienceGroups' in all.value, false)
  assert.equal('audience' in all.value, false)
})

test('checkMaintenanceInput: leere oder falsch geschriebene Empfängerwahl wird abgelehnt', () => {
  const base = { title: 'T', message: 'M', maintenanceKind: 'sla', start: '2027-01-02T18:00:00.000Z', serviceIds: [1] }
  const errors = (extra: Record<string, unknown>) => {
    const result = checkMaintenanceInput({ ...base, ...extra })
    return result.ok ? [] : result.errors
  }
  assert.deepEqual(errors({ audience: 'selected' }), ['audienceGroups'])
  assert.deepEqual(errors({ audience: 'selected', audienceGroups: ['2'] }), ['audienceGroups'])
  assert.deepEqual(errors({ audience: 'selected', audienceGroups: [1], audienceSubscribers: ['5'] }), ['audienceSubscribers'])
  assert.deepEqual(errors({ audience: 'some' }), ['audience'])
  assert.deepEqual(errors({ templateId: 'x' }), ['templateId'])
  // Mit Vorlage kann die Wahl allein aus deren Einzelnen bestehen, die die Seite nicht kennt: Das prüft die Route
  assert.deepEqual(errors({ audience: 'selected', templateId: 7 }), [])
})
