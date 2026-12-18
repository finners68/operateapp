/* "Newest wins" sync: an edit older than the server copy is not saved. */
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
function load(ctx, file, names){
  const ast = ts.createSourceFile(file, read(file), ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  const found = ast.statements.filter(n =>
    (ts.isFunctionDeclaration(n) && names.includes(n.name?.text)) ||
    (ts.isVariableStatement(n) && n.declarationList.declarations.some(d => names.includes(d.name.getText(ast)))));
  vm.runInContext(found.map(n => n.getText(ast)).join('\n'), ctx);
}
const UUID_A = '11111111-1111-4111-8111-111111111111';
const UUID_B = '22222222-2222-4222-8222-222222222222';

function harness(rpcResult, rpcFn){
  const toasts = [], pushed = [], rpcCalls = [], reloads = [];
  const ctx = vm.createContext({
    console, Set, Map, Date, Promise, setTimeout, Object, Array, String, Number, JSON,
    isUuid: v => /^[0-9a-f-]{36}$/.test(String(v)),
    showTitle: s => s.eventName,
    toast: m => toasts.push(m),
    loadFromSupabase: async id => { reloads.push(id); },
  });
  ctx.getSupabase = () => ({ rpc: async (name, args) => { rpcCalls.push({ name, args }); if(rpcFn) return rpcFn(args, rpcCalls.length); return rpcCalls.length === 1 ? rpcResult : { data: { conflicts: [], missing: [] }, error: null }; } });
  load(ctx, 'js/db-v2-state.js', ['markDirty', '_bumpDirtyEpoch', '_dirtyEpochKey', '_dirtyEpoch', 'noteEditTime', 'editTimeOf', 'forgetEditTime', 'isDirty', 'isEmptyDirty', 'dirtyIds', 'cloneDirty']);
  load(ctx, 'js/db-v2-push.js', ['NEWEST_WINS_TABLES', 'newestWinsItems', 'claimNewestEdits', 'newestWinsLabel', 'pruneEditTimes', 'rememberOwnClaims', 'isOwnClaim', 'dropDirtyId', 'pushToSupabaseV2']);
  ctx.pushToSupabaseV2Rows = async (_org, dirty) => { pushed.push(dirty); return 'saved'; };
  vm.runInContext(`store = { events: [{ id: '${UUID_A}', kind: 'show', eventName: 'Parklife' }, { id: '${UUID_B}', kind: 'show', eventName: 'Berghain' }], _dirty: Object.create(null) };`, ctx);
  return { ctx, toasts, pushed, rpcCalls, reloads };
}

test('edits newer than the server copy are saved, with their edit time sent along', async () => {
  const h = harness({ data: { conflicts: [], missing: [] }, error: null });
  vm.runInContext(`markDirty('shows', '${UUID_A}')`, h.ctx);
  const res = await h.ctx.pushToSupabaseV2('org', null);
  assert.equal(res, 'saved');
  assert.equal(h.rpcCalls[0].name, 'claim_edits');
  assert.equal(h.rpcCalls[0].args.p_items[0].id, UUID_A);
  assert.ok(Date.parse(h.rpcCalls[0].args.p_items[0].edited_at) > 0);
  assert.ok(h.pushed[0].shows.has(UUID_A));
  assert.equal(h.toasts.length, 0);
});

test('an edit older than the server copy is dropped and the newer copy reloaded, with no message', async () => {
  const h = harness({ data: { conflicts: [{ table: 'shows', id: UUID_A }], missing: [] }, error: null });
  vm.runInContext(`markDirty('shows', '${UUID_A}'); markDirty('shows', '${UUID_B}')`, h.ctx);
  await h.ctx.pushToSupabaseV2('org', null);
  assert.equal(h.pushed[0].shows.has(UUID_A), false, 'the older edit must not be saved');
  assert.equal(h.pushed[0].shows.has(UUID_B), true, 'other edits still save');
  assert.equal(vm.runInContext(`isDirty('shows', '${UUID_A}')`, h.ctx), false);
  assert.equal(h.toasts.length, 0, 'no sync message is shown');
  await new Promise(r => setTimeout(r, 5));
  assert.deepEqual(h.reloads, ['org']);
});

test('if the server check is unavailable, saving carries on as before', async () => {
  const h = harness({ data: null, error: { message: 'function claim_edits does not exist' } });
  vm.runInContext(`markDirty('shows', '${UUID_A}')`, h.ctx);
  assert.equal(await h.ctx.pushToSupabaseV2('org', null), 'saved');
  assert.ok(h.pushed[0].shows.has(UUID_A));
  assert.equal(h.toasts.length, 0);
});

test('new items get their edit time recorded once the save has created them', async () => {
  const h = harness({ data: { conflicts: [], missing: [{ table: 'shows', id: UUID_A }] }, error: null });
  vm.runInContext(`markDirty('shows', '${UUID_A}')`, h.ctx);
  await h.ctx.pushToSupabaseV2('org', null);
  assert.equal(h.rpcCalls.length, 2);
  assert.equal(h.rpcCalls[1].args.p_items[0].id, UUID_A);
});

test('new items are recorded with the time of the edit, not the time the save finished', async () => {
  const h = harness({ data: { conflicts: [], missing: [{ table: 'shows', id: UUID_A }] }, error: null });
  vm.runInContext(`markDirty('shows', '${UUID_A}')`, h.ctx);
  await h.ctx.pushToSupabaseV2('org', null);
  assert.equal(h.rpcCalls[1].args.p_items[0].edited_at, h.rpcCalls[0].args.p_items[0].edited_at);
});

test("a newer server time this device wrote itself is not a conflict: the edit still saves", async () => {
  const own = '2026-12-18T22:08:10.095Z';
  const h = harness(null, (args, n) => {
    if(n === 1) return { data: { conflicts: [{ table: 'shows', id: UUID_A, server_edited_at: '2026-12-18T22:08:10.095+00:00' }], missing: [] }, error: null };
    return { data: { conflicts: [], missing: [] }, error: null };
  });
  vm.runInContext(`markDirty('shows', '${UUID_A}'); store._claimedAt = { 'shows:${UUID_A}': Date.parse('${own}') };`, h.ctx);
  await h.ctx.pushToSupabaseV2('org', null);
  assert.equal(h.rpcCalls[1].args.p_items[0].edited_at, '2026-12-18T22:08:10.095+00:00');
  assert.ok(h.pushed[0].shows.has(UUID_A), 'own edit is saved');
  assert.equal(h.toasts.length, 0);
  assert.deepEqual(h.reloads, []);
});
