import type { Payload } from 'payload'
import { matrixFor } from '@/lib/rights-store'
import type { RoleUser } from '@/lib/roles'
import type { Viewer } from './store'

/** Betrachter aus der Anmeldung der Anfrage: ohne Konto anonym, sonst das Konto mit seiner Rechtematrix aus der Datenbank. */
export async function viewerFromHeaders(payload: Payload, headers: Headers): Promise<Viewer> {
  const { user } = await payload.auth({ headers })
  return user ? { kind: 'user', user: user as RoleUser, matrix: await matrixFor({ payload }) } : { kind: 'anon' }
}
