import { commitTransaction, createLocalReq, initTransaction, killTransaction, type Payload, type PayloadRequest, type TypedUser } from 'payload'
import { areasFor } from '@/lib/areas-store'
import { ta } from '@/lib/i18n/admin'
import { invalidateLagebild } from '@/lib/lagebild-invalidate'
import { matrixFor } from '@/lib/rights-store'
import { scopeAllowsRight } from '@/lib/rights'
import { ROLE_ADMIN, hasRole, type RoleUser } from '@/lib/roles'
import { lockServiceWrites } from '@/lib/short-code-lock'
import { isBlockedFor, isShortCode, releaseVerdict, type ShortCodeAction, type ShortCodeRow } from '@/lib/short-code'

/**
 * Schreibwege der Kürzel (Issue #421). Nur hier entstehen Protokollzeilen und nur hier ändert sich `services.shortCode`.
 * `user` ist `null` allein im Testmodus ohne Anmeldung, die Anmeldung prüfen die Routen.
 */
export type ShortCodeResult = { ok: true } | { ok: false; status: 400 | 403 | 404 | 409; message: string }

const fail = (status: 400 | 403 | 404 | 409, message: string): ShortCodeResult => ({ ok: false, status, message })
const taken = () => fail(409, ta('This short code is taken or still blocked.'))

async function rowsOf(req: PayloadRequest, code: string): Promise<ShortCodeRow[]> {
  const { docs } = await req.payload.find({ collection: 'short-code-entries', where: { code: { equals: code } }, pagination: false, depth: 0, overrideAccess: true, req })
  return docs.map((doc) => ({ id: doc.id, code: doc.code, service: doc.service ?? null, action: doc.action }))
}

/** Eine Zeile ins Protokoll, mit dem Konto der Anfrage. */
export async function writeShortCodeEntry(req: PayloadRequest, entry: { code: string; service: number | null; serviceName: string; action: ShortCodeAction }): Promise<void> {
  const user = req.user as (TypedUser & { name?: string | null }) | null
  await req.payload.create({
    collection: 'short-code-entries',
    data: { ...entry, userId: user?.id ?? null, userName: user ? user.name || user.email : '' },
    overrideAccess: true,
    req,
  })
}

/** Gehört der Fehler zum eindeutigen Index der Spalte? Dann war ein anderer Dienst gleichzeitig schneller. */
const isDuplicateCode = (error: unknown): boolean =>
  /short_?code/i.test(JSON.stringify((error as { data?: unknown })?.data ?? '') + String((error as { constraint?: unknown })?.constraint ?? ''))

/** Läuft `work` in einer Transaktion. Ein Ergebnis ohne `ok` und jeder Fehler nehmen alle Änderungen zurück. */
async function inTransaction(payload: Payload, user: TypedUser | null, work: (req: PayloadRequest) => Promise<ShortCodeResult>): Promise<ShortCodeResult> {
  const req = await createLocalReq({ user: user ?? undefined }, payload)
  await initTransaction(req)
  try {
    const result = await work(req)
    if (result.ok) await commitTransaction(req)
    else await killTransaction(req)
    return result
  } catch (error) {
    await killTransaction(req)
    if (isDuplicateCode(error)) return taken()
    throw error
  }
}

/** Darf der Benutzer das Kürzel dieses Dienstes ändern und seinen Verlauf sehen? */
export async function mayEditShortCode(req: { payload: Payload }, user: TypedUser | null, groupId: number): Promise<boolean> {
  if (!user) return true
  return scopeAllowsRight(user as RoleUser, 'services.shortcode.write', [groupId], 'all', await matrixFor(req), await areasFor(req))
}

export async function assignShortCode(payload: Payload, user: TypedUser | null, serviceId: number, code: string | null): Promise<ShortCodeResult> {
  if (code !== null && !isShortCode(code)) return fail(400, ta('A short code has exactly 4 characters: A–Z and 0–9.'))
  const result = await inTransaction(payload, user, async (req) => {
    await lockServiceWrites(req, 'exclusive')
    const service = await payload.findByID({ collection: 'services', id: serviceId, depth: 0, overrideAccess: true, disableErrors: true, req })
    if (!service) return fail(404, ta('Service not found'))
    const groupId = typeof service.group === 'object' ? service.group.id : service.group
    if (!(await mayEditShortCode(req, user, groupId))) return fail(403, ta('You do not have permission for this action'))

    const previous = service.shortCode ?? null
    if (previous === code) return { ok: true }
    if (code !== null && isBlockedFor(code, serviceId, await rowsOf(req, code))) return taken()

    // Nur diese Spalte schreiben: `payload.update` schriebe den gelesenen Dienst ganz zurück, samt veraltetem Status
    await payload.db.updateOne({ collection: 'services', id: serviceId, data: { shortCode: code, updatedAt: new Date().toISOString() }, req })
    const entry = { service: serviceId, serviceName: service.name }
    if (previous !== null) await writeShortCodeEntry(req, { ...entry, code: previous, action: 'removed' })
    if (code !== null) await writeShortCodeEntry(req, { ...entry, code, action: 'assigned' })
    return { ok: true }
  })
  // Ohne `payload.update` läuft kein Hook des Dienstes
  if (result.ok) invalidateLagebild()
  return result
}

/** Gibt ein gesperrtes Kürzel frei. Nur Admin, das Eintippen des Kürzels bestätigt. Die alten Zeilen bleiben. */
export function releaseShortCode(payload: Payload, user: TypedUser | null, code: string, confirmation: string): Promise<ShortCodeResult> {
  if (user && !hasRole(user as RoleUser, ROLE_ADMIN)) return Promise.resolve(fail(403, ta('You do not have permission for this action')))
  if (!isShortCode(code) || confirmation !== code) return Promise.resolve(fail(400, ta('Type the short code to confirm the release.')))
  return inTransaction(payload, user, async (req) => {
    const holder = await payload.find({ collection: 'services', where: { shortCode: { equals: code } }, limit: 1, depth: 0, overrideAccess: true, req })
    const verdict = releaseVerdict(code, holder.docs[0]?.id ?? null, await rowsOf(req, code))
    if (verdict === 'held') return fail(409, ta('A service still carries this short code. Change or clear it there first.'))
    if (verdict === 'unknown') return fail(404, ta('This short code was never assigned.'))
    if (verdict === 'already-released') return fail(409, ta('This short code is already released.'))
    await writeShortCodeEntry(req, { code, service: null, serviceName: '', action: 'released' })
    return { ok: true }
  })
}
