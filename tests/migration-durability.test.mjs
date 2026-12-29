import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { createRegressionDatabase } from '../scripts/database-regressions.mjs';
import { v2Migrations } from '../scripts/v2-migration-plan.mjs';

const db=await createRegressionDatabase();
after(()=>db.close());
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');

test('fresh V2 setup does not depend on V1 functions, data or anonymous access',async()=>{
  assert.equal((await db.query("SELECT to_regprocedure('public.handle_new_user()') AS legacy")).rows[0].legacy,null);
  assert.ok(v2Migrations().every(file=>!/(010_|011_|012_|001_|002_|003_)/.test(file)));
  assert.equal((await db.query("SELECT count(*)::int AS n FROM pg_policies WHERE 'anon'=ANY(roles)")).rows[0].n,0);
  assert.equal((await db.query("SELECT has_table_privilege('anon','public.notes','SELECT') AS allowed")).rows[0].allowed,false);
});

test('hotel upgrade preserves room notes and legacy recovery data, including invalid old inputs',async()=>{
  const org=randomUUID(),hotel=randomUUID(),booking=randomUUID(),broken=randomUUID();
  const raw=JSON.stringify({v:3,checkInTime:'14:00',checkOutTime:'Ask reception',rooms:[{room:'Twin',bookingRef:'REF',guests:'A, B',notes:'Late arrival'},{notes:'Notes only room'}]});
  await db.query("INSERT INTO public.organisations(id,organisation_name) VALUES($1,'Migration regression')",[org]);
  await db.query("INSERT INTO public.hotels(id,organisation_id,hotel_name) VALUES($1,$2,'Hotel')",[hotel,org]);
  await db.exec('ALTER TABLE public.hotel_bookings ADD COLUMN IF NOT EXISTS booking_notes text');
  await db.query('INSERT INTO public.hotel_bookings(id,organisation_id,hotel_id,booking_notes,check_in_date,check_out_date) VALUES($1,$2,$3,$4,CURRENT_DATE,CURRENT_DATE),($5,$2,$3,$6,CURRENT_DATE,CURRENT_DATE)',[booking,org,hotel,raw,broken,'{not valid JSON']);
  await db.exec(read('supabase/migrations/20261229180000_hotel_booking_times_and_rooms.sql'));
  const rows=(await db.query('SELECT * FROM public.hotel_booking_rooms WHERE hotel_booking_id=$1 ORDER BY sort_order',[booking])).rows;
  assert.equal(rows.length,2);assert.equal(rows[0].room_notes,'Late arrival');assert.equal(rows[1].room_notes,'Notes only room');
  const saved=(await db.query('SELECT * FROM public.hotel_bookings WHERE id=$1',[booking])).rows[0];
  assert.equal(saved.check_in_time,'14:00:00');assert.equal(saved.check_out_time,null);assert.equal(saved.booking_notes,raw);
  assert.equal((await db.query('SELECT booking_notes FROM public.hotel_bookings WHERE id=$1',[broken])).rows[0].booking_notes,'{not valid JSON');
  await db.exec(read('supabase/migrations/20261229180000_hotel_booking_times_and_rooms.sql'));
  assert.equal((await db.query('SELECT count(*)::int AS n FROM public.hotel_booking_rooms WHERE hotel_booking_id=$1',[booking])).rows[0].n,2,'re-running does not duplicate rooms');
});

test('atomic-save migration can be safely re-applied without widening anonymous access',async()=>{
  await db.exec(read('supabase/migrations/20261229173552_atomic_workspace_saves_and_access.sql'));
  assert.equal((await db.query("SELECT has_function_privilege('anon','public.commit_organisation_changes_v2(uuid,uuid,jsonb,jsonb)','EXECUTE') AS allowed")).rows[0].allowed,false);
  assert.equal((await db.query("SELECT has_function_privilege('anon','public.lock_invoice_commit_v2(uuid)','EXECUTE') AS allowed")).rows[0].allowed,false);
});
