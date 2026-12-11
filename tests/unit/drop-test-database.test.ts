import { test } from 'node:test'
import assert from 'node:assert/strict'
import pg from 'pg'
import { dropTestDatabase } from './drop-test-database'

/** Issue #379: Läuft nur mit gesetztem `TEST_DATABASE_URL`, sonst übersprungen. */
const url = process.env.TEST_DATABASE_URL

const open = async (name: string) => {
  const admin = new pg.Client({ connectionString: url })
  await admin.connect()
  await admin.query(`create database "${name}"`)
  const target = new URL(url!)
  target.pathname = `/${name}`
  const client = new pg.Client({ connectionString: target.toString() })
  await client.connect()
  return { admin, client }
}
const exists = async (admin: pg.Client, name: string) => (await admin.query('select 1 from pg_database where datname = $1', [name])).rowCount === 1

test('dropTestDatabase wartet, bis die Verbindung beendet ist, und löscht dann ohne Fehler am Client', { skip: !url, timeout: 30_000 }, async () => {
  const name = `drop_helper_wait_${Date.now()}`
  const { admin, client } = await open(name)
  const errors: Error[] = []
  client.on('error', (error) => errors.push(error))
  try {
    setTimeout(() => void client.end(), 200)
    await dropTestDatabase(admin, name, 5000)
    assert.equal(await exists(admin, name), false)
    assert.deepEqual(errors, [], 'die Verbindung wurde beendet, nicht abgebrochen')
  } finally {
    await admin.query(`drop database if exists "${name}" with (force)`)
    await admin.end()
  }
})

test('dropTestDatabase löscht nach der Wartezeit auch bei offener Verbindung (Rückfall mit force)', { skip: !url, timeout: 30_000 }, async () => {
  const name = `drop_helper_force_${Date.now()}`
  const { admin, client } = await open(name)
  client.on('error', () => undefined)
  try {
    await dropTestDatabase(admin, name, 100)
    assert.equal(await exists(admin, name), false)
  } finally {
    await admin.query(`drop database if exists "${name}" with (force)`)
    await admin.end()
    await client.end().catch(() => undefined)
  }
})
