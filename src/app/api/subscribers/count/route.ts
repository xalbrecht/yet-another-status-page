import { NextRequest, NextResponse } from 'next/server'
import { headers } from 'next/headers'
import { getPayload, type Where } from 'payload'
import config from '@payload-config'
import { deliverableSubscribersWhere, notificationRecipientsWhere } from '@/lib/subscriber-filter'
import { storedAudience } from '@/lib/recipient-count'
import { requireRight } from '@/lib/route-auth'

export async function GET(request: NextRequest) {
  try {
    const payload = await getPayload({ config })
    const auth = await requireRight(payload, await headers(), 'notifications.manage')
    if (!auth.ok) return NextResponse.json({ error: auth.message }, { status: auth.status })
    const { searchParams } = new URL(request.url)
    const channel = searchParams.get('channel') || 'both'

    // Mit `notification`: die Abonnenten, die diese Benachrichtigung erreichen würde. Gelesen wird mit den Rechten des
    // Benutzers, ein Entwurf fremder Dienstgruppen ergibt 404.
    let where = async (type: 'email' | 'sms') => Promise.resolve<Where | null>(deliverableSubscribersWhere(type))
    const notificationId = searchParams.get('notification')
    if (notificationId) {
      // Kennungen sind ganze Zahlen; alles andere würde erst in der Datenbank scheitern (500)
      if (!/^\d{1,10}$/.test(notificationId) || Number(notificationId) > 2147483647) {
        return NextResponse.json({ error: 'Invalid notification id' }, { status: 400 })
      }
      const notification = await payload.findByID({
        collection: 'notifications',
        id: notificationId,
        depth: 0,
        user: auth.user,
        overrideAccess: false,
        disableErrors: true,
      })
      if (!notification) return NextResponse.json({ error: 'Notification not found' }, { status: 404 })
      // Erst nach der Zugriffsprüfung: die ganze Empfängerwahl, auch Einzelne, die der Benutzer nicht sieht
      const audience = await storedAudience(payload, notification.id)
      where = (type) =>
        notificationRecipientsWhere(payload, { ...audience, relatedIncident: notification.relatedIncident, relatedMaintenance: notification.relatedMaintenance }, type)
    }

    let count = 0
    for (const type of ['email', 'sms'] as const) {
      if (channel !== type && channel !== 'both') continue
      const condition = await where(type)
      if (condition) count += (await payload.count({ collection: 'subscribers', where: condition })).totalDocs
    }

    return NextResponse.json({ count })
  } catch (error) {
    console.error('Error counting subscribers:', error)
    return NextResponse.json({ count: 0, error: 'Failed to count subscribers' }, { status: 500 })
  }
}
