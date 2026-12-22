import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { Field } from 'payload'
import { EmailSettings } from '@/globals/EmailSettings'

/**
 * Das gespeicherte SMTP-Passwort bleibt beim Speichern erhalten (Issue #425). Über REST liefert Payload `originalDoc` durch
 * den Hook `afterRead`, also mit der Maske: Das echte Passwort kommt aus einer eigenen Abfrage über die lokale Schnittstelle.
 */
const MASK = '••••••••'
const STORED = 'gespeichertes-passwort'

type Hook = (args: Record<string, unknown>) => unknown

function find(fields: Field[], name: string): (Field & { hooks?: { beforeChange?: Hook[] } }) | undefined {
  for (const field of fields) {
    if ('name' in field && field.name === name) return field as never
    if ('fields' in field && Array.isArray(field.fields)) {
      const inner = find(field.fields as Field[], name)
      if (inner) return inner
    }
  }
  return undefined
}

const beforeChange = find(EmailSettings.fields, 'smtpPassword')?.hooks?.beforeChange?.[0] as Hook

/** Anfrage über REST: `originalDoc` trägt die Maske, `findGlobal` ohne `req` liefert das echte Passwort wie die lokale Schnittstelle. */
function restRequest(stored: string | undefined, calls: Array<Record<string, unknown>> = []) {
  return {
    payloadAPI: 'REST',
    payload: {
      findGlobal: async (args: Record<string, unknown>) => {
        calls.push(args)
        return { smtpPassword: args.req ? (stored ? MASK : undefined) : stored }
      },
    },
  }
}

const run = (value: unknown, stored: string | undefined, extra: Record<string, unknown> = {}) =>
  beforeChange({ value, originalDoc: { smtpPassword: stored ? MASK : undefined }, req: restRequest(stored), context: {}, ...extra })

test('ein Feld ohne Wert, leer oder mit der Maske behält das gespeicherte Passwort', async () => {
  for (const value of [undefined, null, '', MASK]) {
    assert.equal(await run(value, STORED), STORED, `Wert ${JSON.stringify(value)}`)
  }
})

test('ein neues Passwort wird übernommen', async () => {
  assert.equal(await run('neues-passwort', STORED), 'neues-passwort')
})

test('ohne gespeichertes Passwort bleibt der Wert unverändert', async () => {
  assert.equal(await run('', undefined), '')
  assert.equal(await run(undefined, undefined), undefined)
  assert.equal(await run('neu', undefined), 'neu')
})

test('die Abfrage des gespeicherten Passworts trägt keine Anfrage (sonst maskiert afterRead) und umgeht die Zugriffsregeln', async () => {
  const calls: Array<Record<string, unknown>> = []
  await beforeChange({ value: MASK, originalDoc: { smtpPassword: MASK }, req: restRequest(STORED, calls), context: {} })
  assert.equal(calls.length, 1)
  assert.equal(calls[0].slug, 'email-settings')
  assert.equal(calls[0].req, undefined)
  assert.equal(calls[0].overrideAccess, true)
})

test('ein neues Passwort braucht keine Abfrage', async () => {
  const calls: Array<Record<string, unknown>> = []
  await beforeChange({ value: 'neu', originalDoc: { smtpPassword: MASK }, req: restRequest(STORED, calls), context: {} })
  assert.equal(calls.length, 0)
})

test('der Rücksetzlauf der Demo schreibt den Wert unverändert', async () => {
  assert.equal(await beforeChange({ value: '', originalDoc: { smtpPassword: MASK }, req: restRequest(STORED), context: { demoReset: true } }), '')
})
