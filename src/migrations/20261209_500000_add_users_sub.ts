import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

// Das OIDC-Plugin legt die Kennung des Kontos beim SSO-Anbieter in users.sub ab (aus dem Original, Version 0.7.0).
// Ohne die Spalte schlägt jede Abfrage der Benutzer fehl, sobald OIDC_* gesetzt ist. IF NOT EXISTS, weil sie dort schon sein kann.
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "sub" varchar;
   CREATE INDEX IF NOT EXISTS "users_sub_idx" ON "users" USING btree ("sub");`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   DROP INDEX IF EXISTS "users_sub_idx";
   ALTER TABLE "users" DROP COLUMN IF EXISTS "sub";`)
}
