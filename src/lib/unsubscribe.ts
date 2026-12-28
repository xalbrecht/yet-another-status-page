import type { Payload } from 'payload'

type SubscriberFlags = { allowUnsubscribe?: boolean | null; unsubscribeToken?: string | null }
type EmailFlags = { unsubscribeLinks?: boolean | null } | null | undefined

/**
 * Darf sich dieser Abonnent per Link aus der Mail abmelden oder seine Gruppenwahl ändern? Nein bei einem Verteiler
 * (Haken am Abonnenten) oder wenn die Links in den E-Mail-Einstellungen abgeschaltet sind (#435). Nicht gesetzt zählt
 * als erlaubt. Dieselbe Regel gilt für den Inhalt der Mail und für Links aus früheren Mails.
 */
export function canUnsubscribe(subscriber: SubscriberFlags, emailSettings: EmailFlags): boolean {
  return emailSettings?.unsubscribeLinks !== false && subscriber.allowUnsubscribe !== false
}

/** Die persönlichen Links einer Mail, leer, wenn sie keine tragen darf. */
export function mailLinksFor(subscriber: SubscriberFlags, emailSettings: EmailFlags, siteUrl: string) {
  const token = subscriber.unsubscribeToken
  if (!token || !canUnsubscribe(subscriber, emailSettings)) return {}
  return {
    unsubscribeUrl: `${siteUrl}/unsubscribe/${token}`,
    preferencesUrl: `${siteUrl}/subscription/${token}`,
    oneClickUnsubscribeUrl: `${siteUrl}/api/unsubscribe/${token}`,
  }
}

export type UnsubscribeResult = 'unsubscribed' | 'already-unsubscribed' | 'not-found' | 'managed'

/** Meldet den Abonnenten mit diesem Token ab (setzt `active` auf false). */
export async function unsubscribeByToken(payload: Payload, token: string): Promise<UnsubscribeResult> {
  const result = await payload.find({
    collection: 'subscribers',
    where: { unsubscribeToken: { equals: token } },
    limit: 1,
  })

  const subscriber = result.docs[0]
  if (!subscriber) return 'not-found'
  const emailSettings = await payload.findGlobal({ slug: 'email-settings' })
  if (!canUnsubscribe(subscriber, emailSettings)) return 'managed'
  if (!subscriber.active) return 'already-unsubscribed'

  await payload.update({
    collection: 'subscribers',
    id: subscriber.id,
    data: { active: false },
  })
  return 'unsubscribed'
}
