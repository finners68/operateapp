// Install the optional test runtime outside the app; see supabase/PRODUCTION_SETUP.md.
const { PGlite } = await import(process.env.OPERATE_PGLITE_MODULE || '@electric-sql/pglite');
import { readFileSync } from 'node:fs';
const root=new URL('../',import.meta.url).pathname;
const db=new PGlite();
try{
  await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
    CREATE SCHEMA auth; CREATE SCHEMA storage;
    CREATE TABLE auth.users(id uuid PRIMARY KEY, email text, email_confirmed_at timestamptz, raw_user_meta_data jsonb DEFAULT '{}');
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb $$;
    CREATE TABLE storage.buckets(id text PRIMARY KEY,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
    CREATE TABLE storage.objects(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),bucket_id text,name text,owner uuid);
    ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
    CREATE FUNCTION public.handle_new_user() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RETURN NEW; END $$;`);
  let schema=readFileSync(root+'supabase/schema/operate_database_v2_schema_final.sql','utf8')
    .replace('CREATE EXTENSION IF NOT EXISTS pgcrypto;','')
    .replace(/DO \$preflight\$[\s\S]*?\$preflight\$;/,'');
  console.log('Loading the repository V2 schema into isolated PostgreSQL');
  await db.exec(schema);
  for(const file of ['008_journey_passengers_jsonb.sql','015_note_items_jsonb.sql','018_journey_subtype_tables.sql','019_journey_passengers_unique_id.sql','020_drop_journey_passengers_legacy.sql','033_organisation_invite_codes.sql','20261211195521_close_anonymous_access_and_secure_memberships.sql','20261211195745_atomic_invoice_saves_and_numbering.sql','20261211204318_complete_personal_account_setup.sql','20261211212453_restrict_invoice_writes_to_transactions.sql','20261211214131_efficient_workspace_snapshot.sql']){
    console.log('Applying',file);
    await db.exec(readFileSync(root+'supabase/migrations/'+file,'utf8'));
  }
  await db.exec('GRANT USAGE ON SCHEMA auth TO authenticated; GRANT SELECT ON ALL TABLES IN SCHEMA public TO authenticated;');
  console.log('Running transaction-only security, setup and invoice regressions');
  await db.exec(readFileSync(root+'supabase/tests/security_and_invoice_regressions.sql','utf8'));
  console.log('PASS: isolated database regressions; all fixtures rolled back');
}catch(error){console.error(error.message, error.detail || '', error.where || '');process.exitCode=1;}
finally{await db.close();}
