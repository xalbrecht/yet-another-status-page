import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { Payload } from 'payload'
import { requireAdminAccess, requireRight } from '@/lib/route-auth'

const payloadFor = (user: unknown) => ({ auth: async () => ({ user }), find: async () => ({ docs: [] }) }) as unknown as Payload
const headers = new Headers()

const withTestMode = async (value: string | undefined, run: () => Promise<void>) => {
  const before = process.env.PAYLOAD_PUBLIC_ALLOW_WRITES
  if (value === undefined) delete process.env.PAYLOAD_PUBLIC_ALLOW_WRITES
  else process.env.PAYLOAD_PUBLIC_ALLOW_WRITES = value
  try {
    await run()
  } finally {
    if (before === undefined) delete process.env.PAYLOAD_PUBLIC_ALLOW_WRITES
    else process.env.PAYLOAD_PUBLIC_ALLOW_WRITES = before
  }
}

test('ohne Anmeldung: 401', async () => {
  await withTestMode(undefined, async () => {
    const result = await requireRight(payloadFor(null), headers, 'system.info')
    assert.deepEqual(result.ok ? null : result.status, 401)
  })
})

test('angemeldet ohne Rolle oder mit leerer Liste: 403', async () => {
  await withTestMode(undefined, async () => {
    for (const user of [{ id: 1 }, { id: 1, roles: [] }, { id: 1, roles: null }]) {
      const result = await requireRight(payloadFor(user), headers, 'incidents.write')
      assert.equal(result.ok ? null : result.status, 403)
    }
  })
})

test('angemeldet mit fremder Rolle: 403', async () => {
  await withTestMode(undefined, async () => {
    const result = await requireRight(payloadFor({ id: 1, roles: ['produktmanager'] }), headers, 'incidents.write')
    assert.equal(result.ok ? null : result.status, 403)
  })
})

test('angemeldet mit passender Rolle: ok mit Benutzer', async () => {
  await withTestMode(undefined, async () => {
    const user = { id: 7, roles: ['servicedesk'] }
    const result = await requireRight(payloadFor(user), headers, 'incidents.write')
    assert.ok(result.ok)
    assert.equal(result.ok && (result.user as { id: number }).id, 7)
  })
})

test('Testmodus: anonym ok ohne Benutzer, angemeldet mit fremder Rolle weiter 403', async () => {
  await withTestMode('true', async () => {
    const anonymous = await requireRight(payloadFor(null), headers, 'system.info')
    assert.ok(anonymous.ok)
    assert.equal(anonymous.ok && anonymous.user, null)
    const wrong = await requireRight(payloadFor({ id: 1, roles: ['servicedesk'] }), headers, 'system.info')
    assert.equal(wrong.ok ? null : wrong.status, 403)
  })
})

test('die Fehlermeldung ist ein Text', async () => {
  await withTestMode(undefined, async () => {
    const result = await requireRight(payloadFor({ id: 1, roles: [] }), headers, 'system.info')
    assert.ok(!result.ok && typeof result.message === 'string' && result.message.length > 0)
  })
})

test('requireAdminAccess: jede Rolle kommt hinein, ohne Rolle 403, ohne Anmeldung 401', async () => {
  await withTestMode(undefined, async () => {
    for (const roles of [['admin'], ['servicedesk'], ['produktmanager']]) {
      assert.ok((await requireAdminAccess(payloadFor({ id: 1, roles }), headers)).ok)
    }
    const none = await requireAdminAccess(payloadFor({ id: 1, roles: [] }), headers)
    assert.equal(none.ok ? null : none.status, 403)
    const anonymous = await requireAdminAccess(payloadFor(null), headers)
    assert.equal(anonymous.ok ? null : anonymous.status, 401)
  })
})

test('requireRight: eine übergebene Matrix ersetzt die Vorgabe', async () => {
  await withTestMode(undefined, async () => {
    const user = { id: 1, roles: ['produktmanager'] }
    assert.equal((await requireRight(payloadFor(user), headers, 'incidents.write')).ok, false)
    assert.equal((await requireRight(payloadFor(user), headers, 'incidents.write', { produktmanager: ['incidents.write'] })).ok, true)
  })
})
