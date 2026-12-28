import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

// Haken „Suchmaschinen dürfen die Seite indexieren“ (Issue #437). Vorgabe an: Vorhandene Seiten verhalten sich wie bisher.
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "settings" ADD COLUMN "search_indexing" boolean DEFAULT true;`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "settings" DROP COLUMN "search_indexing";`)
}
