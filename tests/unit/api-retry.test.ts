import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { deleteWithReset, getWithReset, withResetRetry } from '../utils/api-retry'

/**
 * Lesehilfe der E2E-Tests (#278): Der Server schließt ruhende Verbindungen nach 6 s. Eine Anfrage im selben Moment trifft die
 * geschlossene Verbindung (`ECONNRESET`, `socket hang up`). Nur dieser Abbruch wird wiederholt, jeder andere Fehler nicht.
 */
const fake = (outcomes: Array<Error | string>) => {
  let calls = 0
  return {
    get calls() {
      return calls
    },
    get: async () => {
      const outcome = outcomes[calls++]
      if (outcome instanceof Error) throw outcome
      return outcome
    },
  }
}

test('wiederholt nach einem Verbindungsabbruch und liefert die Antwort', async () => {
  const request = fake([new Error('apiRequestContext.get: read ECONNRESET'), new Error('apiRequestContext.get: socket hang up'), 'ok'])
  assert.equal(await getWithReset(request as never, '/x'), 'ok')
  assert.equal(request.calls, 3)
})

test('gibt nach drei Abbrüchen auf', async () => {
  const request = fake([new Error('read ECONNRESET'), new Error('read ECONNRESET'), new Error('read ECONNRESET'), 'ok'])
  await assert.rejects(() => getWithReset(request as never, '/x'), /ECONNRESET/)
  assert.equal(request.calls, 3)
})

test('wiederholt keinen anderen Fehler', async () => {
  const request = fake([new Error('Timeout 30000ms exceeded'), 'ok'])
  await assert.rejects(() => getWithReset(request as never, '/x'), /Timeout/)
  assert.equal(request.calls, 1)
})

/** Umhüllung des Fixtures `request` (#332): nur `get` wird wiederholt. */
const fakeContext = (outcomes: Array<Error | string>) => {
  const calls: string[] = []
  let index = 0
  const respond = (method: string) => async (url: string) => {
    calls.push(`${method} ${url}`)
    const outcome = outcomes[index++]
    if (outcome instanceof Error) throw outcome
    return outcome
  }
  return { calls, get: respond('get'), post: respond('post'), tag: 'x' }
}

test('Umhüllung: get wiederholt nach einem Abbruch', async () => {
  const context = fakeContext([new Error('read ECONNRESET'), 'ok'])
  assert.equal(await (withResetRetry(context as never) as never as typeof context).get('/a'), 'ok')
  assert.deepEqual(context.calls, ['get /a', 'get /a'])
})

test('Umhüllung: get gibt nach drei Abbrüchen auf und wiederholt keinen 404', async () => {
  const gives = fakeContext([new Error('socket hang up'), new Error('socket hang up'), new Error('socket hang up'), 'ok'])
  await assert.rejects(() => (withResetRetry(gives as never) as never as typeof gives).get('/a'), /socket hang up/)
  assert.equal(gives.calls.length, 3)
  const timeout = fakeContext([new Error('Timeout 30000ms exceeded'), 'ok'])
  await assert.rejects(() => (withResetRetry(timeout as never) as never as typeof timeout).get('/a'), /Timeout/)
  assert.equal(timeout.calls.length, 1)
})

test('Umhüllung: post wird nie wiederholt', async () => {
  const context = fakeContext([new Error('read ECONNRESET'), 'ok'])
  await assert.rejects(() => (withResetRetry(context as never) as never as typeof context).post('/a'), /ECONNRESET/)
  assert.deepEqual(context.calls, ['post /a'])
})

test('Umhüllung: andere Eigenschaften bleiben erreichbar', () => {
  const context = fakeContext([])
  assert.equal((withResetRetry(context as never) as never as typeof context).tag, 'x')
})

/** `DELETE` (#343): einmal wiederholen, ein 404 nach dem Abbruch gilt als Erfolg. */
const response = (status: number) => ({ status: () => status, ok: () => status >= 200 && status < 300, statusText: () => String(status), marker: 'r' })
const deleteContext = (outcomes: Array<Error | ReturnType<typeof response>>) => {
  const calls: string[] = []
  let index = 0
  return {
    calls,
    delete: async (url: string) => {
      calls.push(`delete ${url}`)
      const outcome = outcomes[index++]
      if (outcome instanceof Error) throw outcome
      return outcome
    },
    post: async (url: string) => {
      calls.push(`post ${url}`)
      const outcome = outcomes[index++]
      if (outcome instanceof Error) throw outcome
      return outcome
    },
  }
}
type DeleteContext = ReturnType<typeof deleteContext>
const wrapped = (context: DeleteContext) => withResetRetry(context as never) as never as DeleteContext

test('delete: ein Abbruch wird einmal wiederholt, die Antwort des zweiten Versuchs gilt', async () => {
  const context = deleteContext([new Error('read ECONNRESET'), response(200)])
  const result = await wrapped(context).delete('/api/users/8')
  assert.equal((result as never as ReturnType<typeof response>).status(), 200)
  assert.deepEqual(context.calls, ['delete /api/users/8', 'delete /api/users/8'])
})

test('delete: ein 404 nach dem Abbruch gilt als Erfolg, die übrigen Eigenschaften bleiben', async () => {
  const context = deleteContext([new Error('socket hang up'), response(404)])
  const result = (await wrapped(context).delete('/api/users/8')) as never as ReturnType<typeof response>
  assert.equal(result.status(), 200)
  assert.equal(result.ok(), true)
  assert.equal(result.statusText(), 'OK')
  assert.equal(result.marker, 'r')
})

test('delete: ein 404 ohne Abbruch bleibt ein 404', async () => {
  const context = deleteContext([response(404)])
  const result = (await wrapped(context).delete('/api/users/8')) as never as ReturnType<typeof response>
  assert.equal(result.status(), 404)
  assert.equal(result.ok(), false)
  assert.equal(context.calls.length, 1)
})

test('delete: ein zweiter Abbruch wird weitergereicht, ein anderer Fehler nicht wiederholt', async () => {
  const twice = deleteContext([new Error('read ECONNRESET'), new Error('read ECONNRESET'), response(200)])
  await assert.rejects(() => wrapped(twice).delete('/x'), /ECONNRESET/)
  assert.equal(twice.calls.length, 2)
  const timeout = deleteContext([new Error('Timeout 30000ms exceeded'), response(200)])
  await assert.rejects(() => wrapped(timeout).delete('/x'), /Timeout/)
  assert.equal(timeout.calls.length, 1)
})

test('delete: andere Statuscodes nach dem Abbruch bleiben unverändert', async () => {
  const context = deleteContext([new Error('read ECONNRESET'), response(403)])
  const result = (await wrapped(context).delete('/x')) as never as ReturnType<typeof response>
  assert.equal(result.status(), 403)
})

test('deleteWithReset ohne Umhüllung: liefert die Antwort', async () => {
  assert.equal(((await deleteWithReset(async () => response(200) as never)) as never as ReturnType<typeof response>).status(), 200)
})

/** Issue #391: Auch ein eigener Anfragekontext (`playwright.request.newContext`) braucht den Wiederholungsschutz, nicht nur der Fixture `request`. */
test('jeder Anfragekontext der E2E-Tests ist mit withResetRetry umhüllt', () => {
  const files = ['tests/e2e', 'tests/utils'].flatMap((dir) => readdirSync(dir).filter((name) => name.endsWith('.ts')).map((name) => `${dir}/${name}`))
  const bare: string[] = []
  for (const file of files) {
    if (file.endsWith('api-retry.ts')) continue
    readFileSync(file, 'utf8')
      .split('\n')
      .forEach((line, index) => {
        if (/request\.newContext\(/.test(line) && !/withResetRetry\(\s*await\s+\w+\.request\.newContext\(/.test(line)) bare.push(`${file}:${index + 1}`)
      })
  }
  assert.deepEqual(bare, [], 'Kontext ohne withResetRetry(await …request.newContext(…)): ein Verbindungsabbruch bei get/delete bricht den Test')
})
