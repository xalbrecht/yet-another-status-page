import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

// Abonnentengruppen (Issue #439): neue Sammlung, Mitgliedschaft am Abonnenten und das Recht `subscriber-groups.manage`
// für die gespeicherte Rolle ServiceDesk. Admin hat ohnehin alle Rechte.
// Zurückrollen: erst `payload migrate:down`, dann das alte Image starten. Das alte Image kennt das Recht nicht und lehnt
// sonst das Speichern der Rolle ServiceDesk ab.
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TABLE "subscriber_groups" (
   	"id" serial PRIMARY KEY NOT NULL,
   	"name" varchar NOT NULL,
   	"description" varchar,
   	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
   	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
   );
   CREATE UNIQUE INDEX "subscriber_groups_name_idx" ON "subscriber_groups" USING btree ("name");
   CREATE INDEX "subscriber_groups_updated_at_idx" ON "subscriber_groups" USING btree ("updated_at");
   CREATE INDEX "subscriber_groups_created_at_idx" ON "subscriber_groups" USING btree ("created_at");

   ALTER TABLE "subscribers_rels" ADD COLUMN "subscriber_groups_id" integer;
   ALTER TABLE "subscribers_rels" ADD CONSTRAINT "subscribers_rels_subscriber_groups_fk" FOREIGN KEY ("subscriber_groups_id") REFERENCES "public"."subscriber_groups"("id") ON DELETE cascade ON UPDATE no action;
   CREATE INDEX "subscribers_rels_subscriber_groups_id_idx" ON "subscribers_rels" USING btree ("subscriber_groups_id");

   ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "subscriber_groups_id" integer;
   ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_subscriber_groups_fk" FOREIGN KEY ("subscriber_groups_id") REFERENCES "public"."subscriber_groups"("id") ON DELETE cascade ON UPDATE no action;
   CREATE INDEX "payload_locked_documents_rels_subscriber_groups_id_idx" ON "payload_locked_documents_rels" USING btree ("subscriber_groups_id");

   INSERT INTO "roles_texts" ("order", "parent_id", "path", "text")
     SELECT COALESCE((SELECT max("order") FROM "roles_texts" WHERE "parent_id" = 'servicedesk' AND "path" = 'rights'), 0) + 1, 'servicedesk', 'rights', 'subscriber-groups.manage'
     WHERE EXISTS (SELECT 1 FROM "roles" WHERE "id" = 'servicedesk')
       AND NOT EXISTS (SELECT 1 FROM "roles_texts" WHERE "parent_id" = 'servicedesk' AND "path" = 'rights' AND "text" = 'subscriber-groups.manage');`)
}

// Gruppen und Mitgliedschaften gehen verloren.
export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   DELETE FROM "roles_texts" WHERE "path" = 'rights' AND "text" = 'subscriber-groups.manage';
   DELETE FROM "subscribers_rels" WHERE "path" = 'groups';
   ALTER TABLE "subscribers_rels" DROP COLUMN "subscriber_groups_id";
   ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "subscriber_groups_id";
   DROP TABLE "subscriber_groups" CASCADE;`)
}
