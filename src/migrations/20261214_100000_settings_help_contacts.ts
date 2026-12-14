import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

// Kontakte der Hilfe (Issue #384): Liste in den Einstellungen. Die Tabelle ist neu, bestehende Daten ändern sich nicht.
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_settings_help_contacts_visibility" AS ENUM('public', 'internal');
  CREATE TABLE "settings_help_contacts" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"label" varchar NOT NULL,
  	"name" varchar,
  	"email" varchar,
  	"phone" varchar,
  	"note" varchar,
  	"visibility" "enum_settings_help_contacts_visibility" DEFAULT 'public' NOT NULL
  );
  ALTER TABLE "settings_help_contacts" ADD CONSTRAINT "settings_help_contacts_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."settings"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "settings_help_contacts_order_idx" ON "settings_help_contacts" USING btree ("_order");
  CREATE INDEX "settings_help_contacts_parent_id_idx" ON "settings_help_contacts" USING btree ("_parent_id");`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   DROP TABLE "settings_help_contacts" CASCADE;
  DROP TYPE "public"."enum_settings_help_contacts_visibility";`)
}
