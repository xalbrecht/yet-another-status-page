import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

// Empfängerwahl je Benachrichtigung (Issue #441). Bestehende Benachrichtigungen gehen weiter an „alle“.
// Zurückrollen: erst `payload migrate:down`, dann das alte Image starten. Das alte Image kennt die Wahl nicht und sendet
// Entwürfe mit Auswahl an alle.
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_notifications_audience" AS ENUM('all', 'selected');
   ALTER TABLE "notifications" ADD COLUMN "audience" "enum_notifications_audience" DEFAULT 'all';
   UPDATE "notifications" SET "audience" = 'all' WHERE "audience" IS NULL;

   CREATE TABLE "notifications_rels" (
   	"id" serial PRIMARY KEY NOT NULL,
   	"order" integer,
   	"parent_id" integer NOT NULL,
   	"path" varchar NOT NULL,
   	"subscriber_groups_id" integer,
   	"subscribers_id" integer
   );
   ALTER TABLE "notifications_rels" ADD CONSTRAINT "notifications_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."notifications"("id") ON DELETE cascade ON UPDATE no action;
   ALTER TABLE "notifications_rels" ADD CONSTRAINT "notifications_rels_subscriber_groups_fk" FOREIGN KEY ("subscriber_groups_id") REFERENCES "public"."subscriber_groups"("id") ON DELETE cascade ON UPDATE no action;
   ALTER TABLE "notifications_rels" ADD CONSTRAINT "notifications_rels_subscribers_fk" FOREIGN KEY ("subscribers_id") REFERENCES "public"."subscribers"("id") ON DELETE cascade ON UPDATE no action;
   CREATE INDEX "notifications_rels_order_idx" ON "notifications_rels" USING btree ("order");
   CREATE INDEX "notifications_rels_parent_idx" ON "notifications_rels" USING btree ("parent_id");
   CREATE INDEX "notifications_rels_path_idx" ON "notifications_rels" USING btree ("path");
   CREATE INDEX "notifications_rels_subscriber_groups_id_idx" ON "notifications_rels" USING btree ("subscriber_groups_id");
   CREATE INDEX "notifications_rels_subscribers_id_idx" ON "notifications_rels" USING btree ("subscribers_id");`)
}

// Die Empfängerwahl geht verloren.
export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   DROP TABLE "notifications_rels" CASCADE;
   ALTER TABLE "notifications" DROP COLUMN "audience";
   DROP TYPE "public"."enum_notifications_audience";`)
}
