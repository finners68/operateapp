/* The fresh V2 install and isolated database tests share this ordering.
   This command only prints paths or SQL. It never connects to a database. */
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const projectRoot = fileURLToPath(new URL('../',import.meta.url));
export const v2Baseline = 'supabase/schema/operate_database_v2_schema_final.sql';
const historical = new Set([
  '001_initial_schema.sql', '002_storage.sql', '003_collab_security.sql', // V1 schema
  '010_two_orgs_jake_and_fin.sql', '011_hardwire_anon_jake_and_fin.sql', // Development data/access
  '012_pending_show_imports_notify.sql', // Superseded by authenticated atomic-save migration
]);
export function v2Migrations(){
  const names = readdirSync(projectRoot+'supabase/migrations');
  const numbered = names.filter(name=>/^\d{3}_.*\.sql$/.test(name) && !historical.has(name)).sort();
  const timestamped = names.filter(name=>/^\d{14}_.*\.sql$/.test(name)).sort();
  return [...numbered,...timestamped].map(name=>'supabase/migrations/'+name);
}
export function freshV2Sql(){
  const publication = `DO $$ BEGIN
  IF NOT EXISTS(SELECT 1 FROM pg_publication WHERE pubname='supabase_realtime') THEN
    CREATE PUBLICATION supabase_realtime;
  END IF;
END $$;`;
  return '-- FRESH V2 INSTALL ONLY. Existing databases must apply missing upgrades, not this baseline.\n'
    + [v2Baseline,...v2Migrations()].map((path,index)=>
      '\n-- Source: '+path+'\n'+(index===1?publication+'\n':'')+readFileSync(projectRoot+path,'utf8')).join('\n');
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  const mode=process.argv[2] || '--list';
  if(mode==='--sql') process.stdout.write(freshV2Sql());
  else if(mode==='--list') console.log([v2Baseline,...v2Migrations()].join('\n'));
  else throw new Error('Use --list or --sql. Neither command applies migrations.');
}
