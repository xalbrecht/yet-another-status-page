import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { Field } from 'payload'
import { Settings } from '@/globals/Settings'

/** Issue #384: Kontakte der Hilfe in den Einstellungen. Die Liste ist nur für Konten mit Rolle lesbar, jeder Eintrag braucht eine Angabe. */
const flatten = (fields: Field[]): Field[] =>
  fields.flatMap((field) => {
    const nested: Field[] = []
    if (field.type === 'tabs') for (const tab of field.tabs) nested.push(...flatten(tab.fields))
    else if ('fields' in field && Array.isArray(field.fields)) nested.push(...flatten(field.fields))
    return [field, ...nested]
  })
const all = flatten(Settings.fields)
const rowFields = (): Array<Record<string, any>> => flatten(field('helpContacts').fields as Field[]) as Array<Record<string, any>>
const field = (name: string) => all.find((f) => 'name' in f && f.name === name) as Field & Record<string, any>

test('Feld helpContacts: Array mit den sechs Feldern der Kontaktliste', () => {
  const contacts = field('helpContacts')
  assert.equal(contacts.type, 'array')
  const names = rowFields().filter((f) => f.name).map((f) => f.name)
  assert.deepEqual(names, ['label', 'name', 'email', 'phone', 'note', 'visibility'])
})

test('Bezeichnung ist Pflicht, Sichtbarkeit ist ohne Eingabe öffentlich', () => {
  const rows = rowFields()
  assert.equal(rows.find((f) => f.name === 'label')?.required, true)
  const visibility = rows.find((f) => f.name === 'visibility')!
  assert.equal(visibility.defaultValue, 'public')
  assert.deepEqual(visibility.options.map((o: { value: string }) => o.value), ['public', 'internal'])
})

type AccessFn = (args: never) => unknown
const read = (user: object | null) => (field('helpContacts').access.read as AccessFn)({ req: { user } } as never)

test('Lesen über die Schnittstelle: nur Konten mit mindestens einer Rolle', () => {
  assert.equal(read(null), false)
  assert.equal(read({ id: 1, roles: [] }), false)
  assert.equal(read({ id: 2, roles: ['servicedesk'] }), true)
  assert.equal(read({ id: 3, roles: [{ id: 'admin' }] }), true)
})

test('Jeder Eintrag braucht Name, E-Mail oder Telefon', () => {
  const rows = rowFields()
  const validate = rows.find((f) => f.name === 'name')!.validate as (value: unknown, options: { siblingData: Record<string, unknown> }) => unknown
  assert.equal(typeof validate('', { siblingData: { label: 'A' } }), 'string')
  assert.equal(typeof validate(undefined, { siblingData: { label: 'A', email: '  ' } }), 'string')
  assert.equal(validate('Name', { siblingData: {} }), true)
  assert.equal(validate('', { siblingData: { email: 'status@example.org' } }), true)
  assert.equal(validate(null, { siblingData: { phone: '+49 000 0000-100' } }), true)
})

test('Schreiben bleibt am Recht settings.manage des Globals', () => {
  assert.ok(Settings.access?.update)
  assert.equal(field('helpContacts').access.update, undefined)
})
