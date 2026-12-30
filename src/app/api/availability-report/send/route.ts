import { NextRequest, NextResponse } from 'next/server'
import { getPayload } from 'payload'
import { headers } from 'next/headers'
import config from '@payload-config'
import { requireRight } from '@/lib/route-auth'
import { sendEmail, verifySmtp } from '@/delivery/email'
import { ta } from '@/lib/i18n/admin'
import { parseRecipients } from '@/lib/report/export/recipients'
import { mailPartLimitBytes } from '@/lib/report/export/mail-limit'
import { ReportMailImageTooLargeError, ReportMailPlanChangedError, ReportMailResumeError, ReportMailTooLargeError, sendReportMail } from '@/lib/report/export/mail'
import { acquireSendLock } from '@/lib/report/export/send-lock'
import { loadReportContext } from '@/lib/report/load'
import { areasFor } from '@/lib/areas-store'
import { matrixFor } from '@/lib/rights-store'
import { reportScopeOf } from '@/lib/report/scope'
import type { RoleUser } from '@/lib/roles'
import type { EmailSetting } from '@/payload-types'

/**
 * Versendet den Bericht per Mail. Nur POST, nur angemeldete Nutzer (im Testmodus offen wie die übrigen
 * Routen). Die Empfänger kommen ausschließlich aus den E-Mail-Einstellungen. Jede Fehlerantwort trägt einen `code`,
 * nach dem die Berichtsseite ihre Erklärung wählt. Mit `resume=<k>&plan=<Kennung>` setzt der Versand ab Mail k fort.
 */
export const runtime = 'nodejs'

type Code = 'unauthorized' | 'forbidden' | 'bad-request' | 'invalid-period' | 'no-recipients' | 'no-smtp' | 'smtp-failed' | 'running' | 'too-large' | 'plan-changed' | 'send-failed' | 'unknown'
const fail = (code: Code, error: string, status: number, extra: Record<string, unknown> = {}) => NextResponse.json({ error, code, ...extra }, { status })

export async function POST(request: NextRequest) {
  try {
    const payload = await getPayload({ config })
    const auth = await requireRight(payload, await headers(), 'report.send')
    if (!auth.ok) return fail(auth.status === 401 ? 'unauthorized' : 'forbidden', auth.message, auth.status)

    const search: Record<string, string | string[] | undefined> = {}
    for (const key of new Set(request.nextUrl.searchParams.keys())) {
      const values = request.nextUrl.searchParams.getAll(key)
      search[key] = values.length > 1 ? values : values[0]
    }

    if (Array.isArray(search.resume) || Array.isArray(search.plan)) {
      return fail('bad-request', ta('resume and plan may be given only once.'), 400)
    }
    const resumeText = typeof search.resume === 'string' ? search.resume : undefined
    const planId = typeof search.plan === 'string' && search.plan ? search.plan : undefined
    let resume: { from: number; planId: string } | undefined
    if (resumeText !== undefined || planId !== undefined) {
      const from = Number(resumeText)
      if (resumeText === undefined || planId === undefined || !Number.isInteger(from) || from < 1) {
        return fail('bad-request', ta('resume and plan must be given together, resume is a number from 1.'), 400)
      }
      resume = { from, planId }
    }

    const loaded = await loadReportContext(payload, search, Date.now(), reportScopeOf(auth.user as RoleUser, await matrixFor({ payload }), await areasFor({ payload })))
    if (!loaded.ok) return fail('invalid-period', loaded.error, 400)

    const settings = (await payload.findGlobal({ slug: 'email-settings' })) as EmailSetting
    const recipients = parseRecipients(settings.reportRecipients)
    if (recipients.length === 0) {
      return fail('no-recipients', ta('Enter recipients in the email settings.'), 400)
    }
    if (!settings.smtpHost || !settings.smtpFromAddress) {
      return fail('no-smtp', ta('SMTP is not set up. Enter server and sender address in the email settings. Nothing was sent.'), 400)
    }

    // Höchstens ein Versand gleichzeitig, auch über Prozesse und Replikate hinweg (Sperre in PostgreSQL)
    const lock = await acquireSendLock(payload)
    if (!lock) return fail('running', ta('A dispatch is already running.'), 409)
    try {
      // Erst den Mailserver prüfen, dann rendern: Rendern kostet Speicher und Zeit, die ein unerreichbarer Server verschwendet
      const smtp = await verifySmtp(settings)
      if (!smtp.ok) return fail('smtp-failed', `${ta('The mail server does not respond')}: ${smtp.error}. ${ta('Nothing was sent.')}`, 502)
      const serviceCount = loaded.context.build(undefined).data.scope.serviceCount
      const result = await sendReportMail({ context: loaded.context, recipients, send: (options) => sendEmail(settings, options), resume, serviceCount, limit: mailPartLimitBytes(settings.reportMailLimitMb) })
      if (result.failed > 0) {
        return fail('send-failed', result.errors[0] ?? ta('Unknown error'), 502, {
          sent: result.sent,
          mails: result.mails,
          planId: result.planId,
          nextMail: (resume?.from ?? 1) + result.sent,
        })
      }
      return NextResponse.json({ mails: result.mails, sent: result.sent, planId: result.planId, recipients, rejected: result.rejected })
    } catch (error) {
      if (error instanceof ReportMailTooLargeError || error instanceof ReportMailImageTooLargeError) return fail('too-large', error.message, 413)
      if (error instanceof ReportMailResumeError) return fail('bad-request', error.message, 400)
      if (error instanceof ReportMailPlanChangedError) return fail('plan-changed', error.message, 412, { openPeriod: error.openPeriod })
      throw error
    } finally {
      await lock.release()
    }
  } catch (error) {
    console.error('[availability-report-send] failed:', error)
    return fail('unknown', ta('Unknown error'), 500)
  }
}
