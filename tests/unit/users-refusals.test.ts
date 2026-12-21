import { test, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { Users } from '@/collections/Users'
import { ta } from '@/lib/i18n/admin'
import { clearAreaCache } from '@/lib/areas-store'
import { clearMatrixCache } from '@/lib/rights-store'

/**
 * Abgelehntes Ändern oder Löschen eines Kontos nennt den Grund (Issue #419). Payload gibt nur `APIError` im Klartext weiter,
 * ein einfaches `Error` wird zu HTTP 500 „Something went wrong.“. Jede Ablehnung der Hooks von `users` antwortet deshalb mit 409
 * und eigenem Text (`refusal()`).
 */
beforeEach(() => {
  clearAreaCache()
  clearMatrixCache()
})

type Hook = (args: Record<string, unknown>) => unknown
const beforeDelete = Users.hooks?.beforeDelete?.[0] as Hook
const [beforeChange, demoGuard] = Users.hooks?.beforeChange as Hook[]

/** `others`: Zahl der übrigen Admin-Konten, die `count` meldet. */
const req = (user: unknown, others = 1, doc: unknown = {}) => ({
  user,
  payload: {
    findByID: async () => doc,
    count: async () => ({ totalDocs: others }),
    find: async ({ collection }: { collection: string }) => ({
      docs:
        collection === 'areas'
          ? [{ id: 'a', groups: [1] }, { id: 'b', groups: [2] }, { id: 'all', groups: [] }]
          : [
              { id: 'areaadmin', rights: ['users.manage', 'groups.assign'] },
              { id: 'servicedesk', rights: ['incidents.read', 'incidents.write'] },
            ],
    }),
  },
})

const row = (role: string, ...areas: string[]) => ({ role, areas })
const BOSS = { id: 1, roles: ['servicedesk', 'areaadmin'], assignments: [row('servicedesk', 'a'), row('areaadmin', 'a')] }
const ADMIN = { id: 2, roles: ['admin'], assignments: [] }
const WIDE = { id: 3, roles: ['servicedesk'], assignments: [row('servicedesk', 'a', 'b')] }

const rejectsWith = (message: string) => (error: unknown) => {
  const e = error as { status?: number; message?: string; name?: string }
  assert.equal(e.status, 409)
  assert.equal(e.message, message)
  assert.equal(e.name, 'APIError')
  return true
}

const MORE_RIGHTS = ta('You cannot change an account with more rights than your own.')

test('Löschen eines Kontos mit mehr Rechten antwortet mit 409 und Grund', async () => {
  await assert.rejects(() => Promise.resolve(beforeDelete({ id: ADMIN.id, req: req(BOSS, 1, ADMIN) })), rejectsWith(MORE_RIGHTS))
})

test('Löschen des letzten Admins antwortet mit 409 und Grund', async () => {
  await assert.rejects(() => Promise.resolve(beforeDelete({ id: ADMIN.id, req: req(ADMIN, 0, ADMIN) })), rejectsWith(ta('The last admin cannot be deleted.')))
})

test('Ändern eines Kontos mit mehr Rechten antwortet mit 409 und Grund', async () => {
  for (const target of [ADMIN, WIDE]) {
    await assert.rejects(
      () => Promise.resolve(beforeChange({ data: { email: 'neu@example.invalid' }, originalDoc: target, operation: 'update', req: req(BOSS) })),
      rejectsWith(MORE_RIGHTS),
    )
  }
})

test('der letzte Admin verliert die Rolle nicht, 409 mit Grund', async () => {
  await assert.rejects(
    () => Promise.resolve(beforeChange({ data: { roles: ['servicedesk'] }, originalDoc: ADMIN, operation: 'update', req: req(ADMIN, 0) })),
    rejectsWith(ta('The last admin cannot lose the admin role.')),
  )
})

test('Passwortänderung des Demo-Kontos im Demo-Modus antwortet mit 409 und Grund', async () => {
  const saved = { mode: process.env.DEMO_MODE, email: process.env.DEMO_USER_EMAIL }
  process.env.DEMO_MODE = 'true'
  process.env.DEMO_USER_EMAIL = 'demo@example.invalid'
  try {
    await assert.rejects(
      async () => demoGuard({ data: { password: 'neu' }, originalDoc: { email: 'demo@example.invalid' }, operation: 'update', req: req(ADMIN) }),
      rejectsWith(ta('Password changes are disabled in demo mode.')),
    )
  } finally {
    if (saved.mode === undefined) delete process.env.DEMO_MODE
    else process.env.DEMO_MODE = saved.mode
    if (saved.email === undefined) delete process.env.DEMO_USER_EMAIL
    else process.env.DEMO_USER_EMAIL = saved.email
  }
})

test('kein Hook in Users.ts wirft ein einfaches Error (wird zu HTTP 500)', () => {
  const source = readFileSync(join(process.cwd(), 'src/collections/Users.ts'), 'utf8')
  assert.doesNotMatch(source, /throw new Error\(/)
})
