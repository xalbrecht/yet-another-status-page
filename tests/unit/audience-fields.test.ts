import { test, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { audienceFieldAccess, markIndividuals, validateAudience } from '@/collections/fields/audience'

const original = process.env.PAYLOAD_PUBLIC_ALLOW_WRITES
afterEach(() => {
  if (original === undefined) delete process.env.PAYLOAD_PUBLIC_ALLOW_WRITES
  else process.env.PAYLOAD_PUBLIC_ALLOW_WRITES = original
})

const MESSAGE = /group|Gruppe/
const validate = (value: string, siblingData: Record<string, unknown>, context: Record<string, unknown> = {}) =>
  validateAudience(value, { siblingData, req: { context } } as never)

test('eine leere Auswahl wird abgelehnt, „alle“ und eine gefüllte Auswahl nicht', () => {
  assert.match(String(validate('selected', {})), MESSAGE)
  assert.equal(validate('selected', { audienceGroups: [1] }), true)
  assert.equal(validate('selected', { audienceSubscribers: [1] }), true)
  assert.equal(validate('all', {}), true)
})

test('Umstellungen der Anwendung speichern auch mit geleerter Auswahl', () => {
  assert.equal(validate('selected', {}, { skipNotificationCreation: true }), true)
  assert.equal(validate('selected', {}, { skipAutoStatusUpdate: true }), true)
})

test('die Wahl liest nur, wer eine Rolle hat', async () => {
  delete process.env.PAYLOAD_PUBLIC_ALLOW_WRITES
  const ask = (user: unknown) => audienceFieldAccess({ req: { user } } as never)
  assert.equal(await ask(null), false)
  assert.equal(await ask({ id: 1, roles: [] }), false)
  assert.equal(await ask({ id: 1, roles: ['produktmanager'] }), true)
})

test('der Hinweis auf Einzelabonnenten entsteht vor dem Sperren der Felder', () => {
  const mark = (doc: Record<string, unknown>) => (markIndividuals({ doc } as never) as Record<string, unknown>).audienceHasIndividuals
  assert.equal(mark({ audience: 'selected', audienceSubscribers: [4] }), true)
  assert.equal(mark({ audience: 'selected', audienceGroups: [4] }), false)
  assert.equal(mark({ audience: 'all', audienceSubscribers: [4] }), false)
})
