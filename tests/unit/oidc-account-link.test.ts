import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { Config, Endpoint, PayloadRequest } from 'payload'
import { getOIDCPlugin } from '@/lib/oidc'

/**
 * Wem die SSO-Anmeldung welches Konto gibt. Der Test durchläuft den Callback des Plugins und hält fest, ob es ein Konto
 * anlegt oder ändert; ersetzt sind nur der Anbieter (`fetch`) und die Datenbank.
 */
const ENV = {
  OIDC_CLIENT_ID: 'client',
  OIDC_CLIENT_SECRET: 'secret',
  OIDC_AUTH_URL: 'https://sso.example.org/auth',
  OIDC_TOKEN_URL: 'https://sso.example.org/token',
  OIDC_USERINFO_URL: 'https://sso.example.org/userinfo',
}

const VERIFIED = { email: 'max.muster@example.org', email_verified: true, sub: 'sub-1' }

type Account = { id: number; email: string; sub?: string | null }

async function signIn(userInfo: Record<string, unknown>, options: { account?: Account; env?: Record<string, string> } = {}) {
  const env = { ...process.env }
  const originalFetch = globalThis.fetch
  const originalError = console.error
  delete process.env.OIDC_ALLOWED_GROUPS
  delete process.env.OIDC_ALLOW_UNVERIFIED_EMAIL
  Object.assign(process.env, ENV, options.env)
  globalThis.fetch = (async (url: string) => Response.json(url === ENV.OIDC_TOKEN_URL ? { access_token: 'token' } : userInfo)) as typeof fetch
  console.error = () => {} // Die Attrappe bricht nach dem Schreiben ab, das Plugin protokolliert den Abbruch

  try {
    const plugin = getOIDCPlugin()
    assert.ok(plugin)
    const config = await plugin({ collections: [{ slug: 'users', auth: true, fields: [] }] } as unknown as Config)
    const endpoints = (config.collections?.[0].endpoints || []) as Endpoint[]
    const callback = endpoints.find((endpoint) => endpoint.path === '/oauth/callback')
    assert.ok(callback)

    let written: Record<string, unknown> | undefined
    const write = async ({ data }: { data: Record<string, unknown> }) => {
      written = data
      throw new Error('Ende der Attrappe')
    }
    const req = {
      method: 'GET',
      query: { code: 'code' },
      payload: {
        config: {},
        collections: { users: { config: {} } },
        find: async ({ where }: { where: { email: { equals: unknown } } }) => ({
          docs: options.account && where.email.equals === options.account.email ? [options.account] : [],
        }),
        create: write,
        update: write,
      },
    } as unknown as PayloadRequest

    await callback.handler(req)
    return written
  } finally {
    globalThis.fetch = originalFetch
    console.error = originalError
    process.env = env
  }
}

test('nimmt die Adresse des Anbieters in Kleinbuchstaben und ohne Leerzeichen (#428)', async () => {
  const written = await signIn({ ...VERIFIED, email: ' Max.Muster@Example.org ' })
  assert.equal(written?.email, 'max.muster@example.org')
})

test('lehnt eine nicht bestätigte Adresse ab', async () => {
  assert.equal(await signIn({ ...VERIFIED, email_verified: false }), undefined)
})

test('lehnt eine Antwort ohne email_verified ab', async () => {
  assert.equal(await signIn({ email: VERIFIED.email, sub: 'sub-1' }), undefined)
})

test('akzeptiert email_verified auch als Zeichenkette', async () => {
  assert.ok(await signIn({ ...VERIFIED, email_verified: 'true' }))
})

test('OIDC_ALLOW_UNVERIFIED_EMAIL erlaubt eine Antwort ohne email_verified, aber nicht mit false', async () => {
  const env = { OIDC_ALLOW_UNVERIFIED_EMAIL: 'true' }
  assert.ok(await signIn({ email: VERIFIED.email, sub: 'sub-1' }, { env }))
  assert.equal(await signIn({ ...VERIFIED, email_verified: false }, { env }), undefined)
})

test('nimmt preferred_username nicht als Adresse', async () => {
  assert.equal(await signIn({ preferred_username: VERIFIED.email, email_verified: true, sub: 'sub-1' }), undefined)
})

test('lehnt Adressen mit Zeichen außerhalb von ASCII ab', async () => {
  // U+212A (Kelvin) wird beim Kleinschreiben zu „k“
  assert.equal(await signIn({ ...VERIFIED, email: '\u212Aim@example.org' }, { account: { id: 1, email: 'kim@example.org' } }), undefined)
})

test('lehnt eine Antwort ohne sub ab', async () => {
  assert.equal(await signIn({ email: VERIFIED.email, email_verified: true }), undefined)
})

test('lehnt ab, wenn das Konto eine andere sub gespeichert hat', async () => {
  assert.equal(await signIn(VERIFIED, { account: { id: 1, email: VERIFIED.email, sub: 'sub-2' } }), undefined)
})

test('meldet ein Konto mit gleicher sub an', async () => {
  assert.ok(await signIn(VERIFIED, { account: { id: 1, email: VERIFIED.email, sub: 'sub-1' } }))
})

test('verknüpft ein Konto ohne gespeicherte sub', async () => {
  const written = await signIn(VERIFIED, { account: { id: 1, email: VERIFIED.email, sub: null } })
  assert.equal(written?.sub, 'sub-1')
})
