// Pinned isolated PostgreSQL runtime; this runner never uses live credentials.
const { PGlite } = await import(process.env.OPERATE_PGLITE_MODULE || '@electric-sql/pglite');
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { freshV2Sql, projectRoot as root } from './v2-migration-plan.mjs';
export async function createRegressionDatabase(){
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
    GRANT USAGE ON SCHEMA auth TO authenticated;`);
  const schema=freshV2Sql()
    .replace('CREATE EXTENSION IF NOT EXISTS pgcrypto;','');
  console.log('Loading the repository V2 baseline and ordered upgrades into isolated PostgreSQL');
  await db.exec(schema);
  return db;
}catch(error){ await db.close(); throw error; }
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  let db;
  try{
    db=await createRegressionDatabase();
    console.log('Running transaction-only security, setup and invoice regressions');
    await db.exec(readFileSync(root+'supabase/tests/security_and_invoice_regressions.sql','utf8'));
    await db.exec(readFileSync(root+'supabase/tests/atomic_workspace_regressions.sql','utf8'));
    console.log('PASS: isolated database regressions; all fixtures rolled back');
  }catch(error){console.error(error.message,error.detail||'',error.where||'');process.exitCode=1;}
  finally{if(db)await db.close();}
}
