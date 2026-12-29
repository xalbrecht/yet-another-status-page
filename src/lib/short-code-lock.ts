import { sql } from '@payloadcms/db-postgres'
import type { PayloadRequest } from 'payload'

/**
 * Ordnet Speichern des Dienstes und Vergabe des Kürzels (Issue #421). `payload.update` schreibt den gelesenen Dienst
 * ganz zurück: Ohne diese Sperre löscht ein gleichzeitiges Speichern das eben vergebene Kürzel. Speichern läuft
 * untereinander parallel (`shared`), die Vergabe allein (`exclusive`). Die Sperre endet mit der Transaktion.
 */
export async function lockServiceWrites(req: PayloadRequest, mode: 'shared' | 'exclusive'): Promise<void> {
  const db = req.payload.db as unknown as { sessions: Record<string, { db: { execute: (query: unknown) => Promise<unknown> } }> }
  const session = db.sessions[String(await req.transactionID)]
  if (!session) return
  await session.db.execute(
    mode === 'shared'
      ? sql`SELECT pg_advisory_xact_lock_shared(hashtext('services.shortCode'))`
      : sql`SELECT pg_advisory_xact_lock(hashtext('services.shortCode'))`,
  )
}
