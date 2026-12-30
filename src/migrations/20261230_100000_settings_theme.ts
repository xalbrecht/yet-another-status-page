import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

// Akzentfarbe und eigenes CSS (Issue #456): Spalten mit denselben Namen und Typen wie im Original v1.0.0.
// Die Vorgaben entsprechen den Farben aus globals.css, vorhandene Installationen sehen deshalb gleich aus.
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "settings" ADD COLUMN "accent_color" varchar DEFAULT '#2b303b' NOT NULL;
   ALTER TABLE "settings" ADD COLUMN "accent_color_dark" varchar DEFAULT '#eeeff1' NOT NULL;
   ALTER TABLE "settings" ADD COLUMN "custom_css" varchar;`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "settings" DROP COLUMN "accent_color";
   ALTER TABLE "settings" DROP COLUMN "accent_color_dark";
   ALTER TABLE "settings" DROP COLUMN "custom_css";`)
}
