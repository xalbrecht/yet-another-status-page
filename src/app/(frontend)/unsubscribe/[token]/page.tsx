import { getPayload } from 'payload'
import { translatorsFor } from '@/lib/i18n/server'
import config from '@payload-config'
import type { Metadata } from 'next'
import type { ReactNode } from 'react'
import { TickerBar } from '@/components/ticker/TickerBar'
import { UnsubscribeClient } from './UnsubscribeClient'
import { canUnsubscribe } from '@/lib/unsubscribe'
import type { Setting } from '@/payload-types'

export const dynamic = 'force-dynamic'

/** Laufband über der Seite; die Seite füllt den Rest (Issue #402). */
function Framed({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col">
      <TickerBar page="home" />
      {children}
    </div>
  )
}

async function getSettings() {
  const payload = await getPayload({ config })
  return await payload.findGlobal({
    slug: 'settings',
    depth: 0,
  }) as Setting
}

export async function generateMetadata(): Promise<Metadata> {
  const settings = await getSettings()
  const { tf } = translatorsFor()
  const siteName = settings.siteName || 'Status Page'

  return {
    title: tf('unsub.metaTitle', { siteName }),
    description: tf('unsub.metaDescription', { siteName }),
    robots: { index: false, follow: false },
  }
}

interface UnsubscribePageProps {
  params: Promise<{ token: string }>
}

export default async function UnsubscribePage({ params }: UnsubscribePageProps) {
  const { token } = await params
  const payload = await getPayload({ config })
  const settings = await getSettings()
  const siteName = settings.siteName || 'Status Page'

  // Find subscriber by token
  const result = await payload.find({
    collection: 'subscribers',
    where: {
      unsubscribeToken: {
        equals: token,
      },
    },
    limit: 1,
  })

  const subscriber = result.docs[0]

  if (!subscriber) {
    return <Framed><UnsubscribeClient
        siteName={siteName}
        status="not-found"
        token={token}
      /></Framed>
  }

  const emailSettings = await payload.findGlobal({ slug: 'email-settings' })
  if (!canUnsubscribe(subscriber, emailSettings)) {
    return <Framed><UnsubscribeClient siteName={siteName} status="managed" token={token} /></Framed>
  }

  if (!subscriber.active) {
    return <Framed><UnsubscribeClient
        siteName={siteName}
        status="already-unsubscribed"
        token={token}
      /></Framed>
  }

  return <Framed><UnsubscribeClient
      siteName={siteName}
      status="active"
      token={token}
      subscriberType={subscriber.type}
      subscriberContact={subscriber.type === 'email' ? subscriber.email : subscriber.phone}
    /></Framed>
}
