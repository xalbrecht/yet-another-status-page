import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { Config, Endpoint, PayloadRequest } from 'payload'
import { getOIDCPlugin } from '@/lib/oidc'

/**
 * Die SSO-Anmeldung sucht den Benutzer mit der Adresse in Kleinbuchstaben (Issue #428). Payload speichert Adressen so,
 * der Anbieter liefert sie teils mit Großbuchstaben. Der Test durchläuft den Callback des Plugins und hält fest, womit
 * es sucht; ersetzt sind nur der Anbieter (`fetch`) und die Datenbankabfrage.
 */
const ENV = {
  OIDC_CLIENT_ID: 'client',
  OIDC_CLIENT_SECRET: 'secret',
  OIDC_AUTH_URL: 'https://sso.example.org/auth',
  OIDC_TOKEN_URL: 'https://sso.example.org/token',
  OIDC_USERINFO_URL: 'https://sso.example.org/userinfo',
}

async function searchedEmail(userInfo: Record<string, unknown>): Promise<unknown> {
  const env = { ...process.env }
  const originalFetch = globalThis.fetch
  const originalError = console.error
  Object.assign(process.env, ENV)
  delete process.env.OIDC_ALLOWED_GROUPS
  globalThis.fetch = (async (url: string) => Response.json(url === ENV.OIDC_TOKEN_URL ? { access_token: 'token' } : userInfo)) as typeof fetch
  console.error = () => {} // Die Attrappe bricht nach der Suche ab, das Plugin protokolliert den Abbruch

  try {
    const plugin = getOIDCPlugin()
    assert.ok(plugin)
    const config = await plugin({ collections: [{ slug: 'users', auth: true, fields: [] }] } as unknown as Config)
    const endpoints = (config.collections?.[0].endpoints || []) as Endpoint[]
    const callback = endpoints.find((endpoint) => endpoint.path === '/oauth/callback')
    assert.ok(callback)

    let searched: unknown
    const req = {
      method: 'GET',
      query: { code: 'code' },
      payload: {
        config: {},
        collections: { users: { config: {} } },
        find: async ({ where }: { where: { email: { equals: unknown } } }) => {
          searched = where.email.equals
          throw new Error('Ende der Attrappe')
        },
      },
    } as unknown as PayloadRequest

    await callback.handler(req)
    return searched
  } finally {
    globalThis.fetch = originalFetch
    console.error = originalError
    process.env = env
  }
}

test('sucht die Adresse des Anbieters in Kleinbuchstaben und ohne Leerzeichen', async () => {
  assert.equal(await searchedEmail({ email: ' Max.Muster@Example.org ', sub: '1' }), 'max.muster@example.org')
})

test('nutzt ohne email den preferred_username, ebenfalls in Kleinbuchstaben', async () => {
  assert.equal(await searchedEmail({ preferred_username: 'Max.Muster@Example.org', sub: '1' }), 'max.muster@example.org')
})
