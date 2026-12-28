import { test, mock } from 'node:test'
import assert from 'node:assert/strict'
import nodemailer from 'nodemailer'
import { sendNotificationFromCollectionHandler } from '@/tasks/sendNotificationFromCollection'

/** Die Versandaufgabe hält die Schalter ein (#435): Ein Verteiler bekommt keinen persönlichen Link und keinen Kopf. */
type Sent = { to: string; html: string; headers?: Record<string, string> }

async function send(emailSettings: Record<string, unknown>) {
  const sent: Sent[] = []
  mock.method(nodemailer, 'createTransport', () => ({
    sendMail: async (message: Sent) => {
      sent.push(message)
      return { messageId: 'x', rejected: [] }
    },
  }))
  const subscribers = [
    { id: 1, email: 'person@example.test', unsubscribeToken: 'token-person', allowUnsubscribe: true },
    { id: 2, email: 'verteiler@example.test', unsubscribeToken: 'token-verteiler', allowUnsubscribe: false },
  ]
  const payload = {
    findGlobal: async ({ slug }: { slug: string }) =>
      slug === 'email-settings' ? { smtpHost: 'localhost', smtpFromAddress: 'status@example.test', ...emailSettings } : {},
    findByID: async () => ({ id: 1 }),
    find: async ({ collection }: { collection: string }) => ({ docs: collection === 'subscribers' ? subscribers : [], hasNextPage: false }),
    update: async () => ({}),
    create: async () => ({}),
  }
  await sendNotificationFromCollectionHandler({
    input: { notificationId: '1', channel: 'email', itemTitle: 'x', itemUrl: 'http://localhost/i/x' },
    req: { payload: payload as never },
  })
  mock.restoreAll()
  const mailTo = (address: string) => {
    const message = sent.find((entry) => entry.to === address)
    assert.ok(message, `keine Mail an ${address}`)
    return message
  }
  return { person: mailTo('person@example.test'), list: mailTo('verteiler@example.test') }
}

const hasNoPersonalLinks = (message: Sent) => {
  assert.doesNotMatch(message.html, /\/(unsubscribe|subscription)/)
  assert.equal(message.headers?.['List-Unsubscribe'], undefined)
}

test('der Verteiler bekommt keine Links, die Person alle', async () => {
  const { person, list } = await send({})
  hasNoPersonalLinks(list)
  assert.match(person.html, /\/unsubscribe\/token-person/)
  assert.match(person.html, /\/subscription\/token-person/)
  assert.match(person.headers?.['List-Unsubscribe'] ?? '', /\/api\/unsubscribe\/token-person/)
})

test('globaler Schalter aus: niemand bekommt Links', async () => {
  const { person, list } = await send({ unsubscribeLinks: false })
  hasNoPersonalLinks(person)
  hasNoPersonalLinks(list)
})
