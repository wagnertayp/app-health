CREATE TABLE "healthfy_entities" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"sequence" serial NOT NULL,
	"kind" text NOT NULL,
	"data" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "healthfy_entities_sequence_unique" UNIQUE("sequence")
);
--> statement-breakpoint
CREATE TABLE "sessions" (
	"sid" varchar PRIMARY KEY NOT NULL,
	"sess" jsonb NOT NULL,
	"expire" timestamp NOT NULL
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" varchar PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" varchar,
	"first_name" varchar,
	"last_name" varchar,
	"profile_image_url" varchar,
	"password_hash" varchar,
	"role" varchar,
	"disabled" boolean DEFAULT false NOT NULL,
	"must_change_password" boolean DEFAULT false NOT NULL,
	"credential_version" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "agent_conversations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"agent_id" uuid NOT NULL,
	"contact_id" text NOT NULL,
	"contact_phone" text DEFAULT '' NOT NULL,
	"contact_name" text DEFAULT '' NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"summary" text DEFAULT '' NOT NULL,
	"memory" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"last_message_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "agent_credentials" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"scope_key" text NOT NULL,
	"agent_id" uuid,
	"provider" text NOT NULL,
	"ciphertext" text NOT NULL,
	"iv" text NOT NULL,
	"auth_tag" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "agent_executions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"agent_id" uuid NOT NULL,
	"conversation_id" uuid,
	"inbound_message_id" uuid,
	"status" text NOT NULL,
	"tokens_input" integer DEFAULT 0 NOT NULL,
	"tokens_output" integer DEFAULT 0 NOT NULL,
	"estimated_cost" double precision DEFAULT 0 NOT NULL,
	"duration_ms" integer DEFAULT 0 NOT NULL,
	"error_message" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "agent_knowledge" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"agent_id" uuid NOT NULL,
	"title" text NOT NULL,
	"content" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "agent_messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"agent_id" uuid NOT NULL,
	"conversation_id" uuid NOT NULL,
	"external_message_id" text,
	"direction" text NOT NULL,
	"message_type" text DEFAULT 'text' NOT NULL,
	"content" text DEFAULT '' NOT NULL,
	"media_name" text DEFAULT '' NOT NULL,
	"tokens" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "agent_provider_configs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"scope_key" text NOT NULL,
	"agent_id" uuid,
	"provider" text NOT NULL,
	"config" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "arena_agent_settings" (
	"agent_key" text PRIMARY KEY NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"response_style" text DEFAULT 'objetiva' NOT NULL,
	"extra_instructions" text DEFAULT '' NOT NULL,
	"sources" jsonb,
	"voice" text,
	"auto_speak" boolean DEFAULT false NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "arena_demo_cleanups" (
	"instance_name" text PRIMARY KEY NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"last_error" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "arena_demo_conversations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"demo_id" uuid NOT NULL,
	"channel" text NOT NULL,
	"contact_id" text NOT NULL,
	"contact_name" text DEFAULT '' NOT NULL,
	"last_message_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "arena_demo_messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"demo_id" uuid NOT NULL,
	"conversation_id" uuid NOT NULL,
	"external_message_id" text,
	"role" text NOT NULL,
	"content" text NOT NULL,
	"reply_status" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "arena_demos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_name" text NOT NULL,
	"segment" text DEFAULT '' NOT NULL,
	"offering" text DEFAULT '' NOT NULL,
	"audience" text DEFAULT '' NOT NULL,
	"location" text DEFAULT '' NOT NULL,
	"tone" text DEFAULT '' NOT NULL,
	"faqs" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"website" text DEFAULT '' NOT NULL,
	"persona" text DEFAULT '' NOT NULL,
	"instructions" text DEFAULT '' NOT NULL,
	"greeting" text DEFAULT '' NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"instance_name" text NOT NULL,
	"whatsapp_status" text DEFAULT 'not_connected' NOT NULL,
	"instance_created" boolean DEFAULT false NOT NULL,
	"webhook_token_hash" text DEFAULT '' NOT NULL,
	"link_token_hash" text,
	"link_expires_at" timestamp with time zone,
	"link_revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "arena_demos_instance_name_unique" UNIQUE("instance_name")
);
--> statement-breakpoint
CREATE TABLE "arena_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"agent_key" text NOT NULL,
	"type" text NOT NULL,
	"title" text NOT NULL,
	"detail" text DEFAULT '' NOT NULL,
	"duration_ms" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "arena_messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"agent_key" text NOT NULL,
	"role" text NOT NULL,
	"content" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "arena_office" (
	"id" text PRIMARY KEY NOT NULL,
	"autonomous" boolean DEFAULT true NOT NULL,
	"last_run_at" timestamp with time zone,
	"next_run_at" timestamp with time zone,
	"last_error" text
);
--> statement-breakpoint
CREATE TABLE "arena_office_tasks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"source_key" text NOT NULL,
	"agent_key" text NOT NULL,
	"title" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"source_kind" text DEFAULT 'manual' NOT NULL,
	"source_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "arena_office_tasks_source_key_unique" UNIQUE("source_key")
);
--> statement-breakpoint
CREATE TABLE "octo_meetings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"title" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"start_at" timestamp with time zone NOT NULL,
	"end_at" timestamp with time zone NOT NULL,
	"status" text DEFAULT 'scheduled' NOT NULL,
	"room_provisioned" boolean DEFAULT false NOT NULL,
	"invite_hash" text,
	"invite_expires_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "octo_meetings_invite_hash_unique" UNIQUE("invite_hash")
);
--> statement-breakpoint
ALTER TABLE "agent_conversations" ADD CONSTRAINT "agent_conversations_agent_id_healthfy_entities_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."healthfy_entities"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_credentials" ADD CONSTRAINT "agent_credentials_agent_id_healthfy_entities_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."healthfy_entities"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_executions" ADD CONSTRAINT "agent_executions_agent_id_healthfy_entities_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."healthfy_entities"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_executions" ADD CONSTRAINT "agent_executions_conversation_id_agent_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."agent_conversations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_executions" ADD CONSTRAINT "agent_executions_inbound_message_id_agent_messages_id_fk" FOREIGN KEY ("inbound_message_id") REFERENCES "public"."agent_messages"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_knowledge" ADD CONSTRAINT "agent_knowledge_agent_id_healthfy_entities_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."healthfy_entities"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_messages" ADD CONSTRAINT "agent_messages_agent_id_healthfy_entities_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."healthfy_entities"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_messages" ADD CONSTRAINT "agent_messages_conversation_id_agent_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."agent_conversations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_provider_configs" ADD CONSTRAINT "agent_provider_configs_agent_id_healthfy_entities_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."healthfy_entities"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "arena_demo_conversations" ADD CONSTRAINT "arena_demo_conversations_demo_id_arena_demos_id_fk" FOREIGN KEY ("demo_id") REFERENCES "public"."arena_demos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "arena_demo_messages" ADD CONSTRAINT "arena_demo_messages_demo_id_arena_demos_id_fk" FOREIGN KEY ("demo_id") REFERENCES "public"."arena_demos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "arena_demo_messages" ADD CONSTRAINT "arena_demo_messages_conversation_id_arena_demo_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."arena_demo_conversations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "healthfy_entities_kind_idx" ON "healthfy_entities" USING btree ("kind");--> statement-breakpoint
CREATE INDEX "IDX_session_expire" ON "sessions" USING btree ("expire");--> statement-breakpoint
CREATE UNIQUE INDEX "agent_conversations_agent_contact_uq" ON "agent_conversations" USING btree ("agent_id","contact_id");--> statement-breakpoint
CREATE INDEX "agent_conversations_agent_activity_idx" ON "agent_conversations" USING btree ("agent_id","last_message_at");--> statement-breakpoint
CREATE UNIQUE INDEX "agent_credentials_scope_provider_uq" ON "agent_credentials" USING btree ("scope_key","provider");--> statement-breakpoint
CREATE INDEX "agent_credentials_agent_idx" ON "agent_credentials" USING btree ("agent_id");--> statement-breakpoint
CREATE INDEX "agent_executions_agent_time_idx" ON "agent_executions" USING btree ("agent_id","created_at");--> statement-breakpoint
CREATE INDEX "agent_knowledge_agent_idx" ON "agent_knowledge" USING btree ("agent_id");--> statement-breakpoint
CREATE UNIQUE INDEX "agent_messages_agent_external_uq" ON "agent_messages" USING btree ("agent_id","external_message_id");--> statement-breakpoint
CREATE INDEX "agent_messages_conversation_time_idx" ON "agent_messages" USING btree ("conversation_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "agent_provider_configs_scope_provider_uq" ON "agent_provider_configs" USING btree ("scope_key","provider");--> statement-breakpoint
CREATE INDEX "agent_provider_configs_agent_idx" ON "agent_provider_configs" USING btree ("agent_id");--> statement-breakpoint
CREATE UNIQUE INDEX "arena_demo_conversations_contact_uq" ON "arena_demo_conversations" USING btree ("demo_id","contact_id");--> statement-breakpoint
CREATE UNIQUE INDEX "arena_demo_messages_external_uq" ON "arena_demo_messages" USING btree ("demo_id","external_message_id");--> statement-breakpoint
CREATE INDEX "arena_demo_messages_conversation_idx" ON "arena_demo_messages" USING btree ("conversation_id","created_at");--> statement-breakpoint
CREATE INDEX "arena_demos_link_idx" ON "arena_demos" USING btree ("link_token_hash");--> statement-breakpoint
CREATE INDEX "arena_events_time_idx" ON "arena_events" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "arena_events_agent_time_idx" ON "arena_events" USING btree ("agent_key","created_at");--> statement-breakpoint
CREATE INDEX "arena_messages_agent_time_idx" ON "arena_messages" USING btree ("agent_key","created_at");