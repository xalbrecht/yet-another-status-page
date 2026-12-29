import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

// Empfängerwahl an Vorlagen (Issue #443). Bestehende Vorlagen belegen nichts vor.
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_message_templates_audience" AS ENUM('all', 'selected');
   ALTER TABLE "message_templates" ADD COLUMN "audience" "enum_message_templates_audience" DEFAULT 'all';
   UPDATE "message_templates" SET "audience" = 'all' WHERE "audience" IS NULL;

   CREATE TABLE "message_templates_rels" (
   	"id" serial PRIMARY KEY NOT NULL,
   	"order" integer,
   	"parent_id" integer NOT NULL,
   	"path" varchar NOT NULL,
   	"subscriber_groups_id" integer,
   	"subscribers_id" integer
   );
   ALTER TABLE "message_templates_rels" ADD CONSTRAINT "message_templates_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."message_templates"("id") ON DELETE cascade ON UPDATE no action;
   ALTER TABLE "message_templates_rels" ADD CONSTRAINT "message_templates_rels_subscriber_groups_fk" FOREIGN KEY ("subscriber_groups_id") REFERENCES "public"."subscriber_groups"("id") ON DELETE cascade ON UPDATE no action;
   ALTER TABLE "message_templates_rels" ADD CONSTRAINT "message_templates_rels_subscribers_fk" FOREIGN KEY ("subscribers_id") REFERENCES "public"."subscribers"("id") ON DELETE cascade ON UPDATE no action;
   CREATE INDEX "message_templates_rels_order_idx" ON "message_templates_rels" USING btree ("order");
   CREATE INDEX "message_templates_rels_parent_idx" ON "message_templates_rels" USING btree ("parent_id");
   CREATE INDEX "message_templates_rels_path_idx" ON "message_templates_rels" USING btree ("path");
   CREATE INDEX "message_templates_rels_subscriber_groups_id_idx" ON "message_templates_rels" USING btree ("subscriber_groups_id");
   CREATE INDEX "message_templates_rels_subscribers_id_idx" ON "message_templates_rels" USING btree ("subscribers_id");`)
}

// Die Empfängerwahl an Vorlagen geht verloren.
export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   DROP TABLE "message_templates_rels" CASCADE;
   ALTER TABLE "message_templates" DROP COLUMN "audience";
   DROP TYPE "public"."enum_message_templates_audience";`)
}
