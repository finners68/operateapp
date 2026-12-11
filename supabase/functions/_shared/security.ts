import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.120.0';
import { jsonResponse } from './cors.ts';

export class HttpError extends Error {
  constructor(public status: number, message: string){ super(message); }
}
export async function authenticatedClient(req: Request){
  const authorization = req.headers.get('Authorization');
  if(!authorization?.startsWith('Bearer ')) throw new HttpError(401, 'unauthorized');
  const client = createClient(Deno.env.get('SUPABASE_URL') || '', Deno.env.get('SUPABASE_ANON_KEY') || '', {
    global: { headers: { Authorization: authorization } }, auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: { user }, error } = await client.auth.getUser();
  if(error || !user || !user.email_confirmed_at) throw new HttpError(401, 'unauthorized');
  return { client, user };
}
export async function requireOrganisation(client: any, userId: string, organisationId: string, manage = false){
  if(!/^[0-9a-f-]{36}$/i.test(organisationId)) throw new HttpError(400, 'invalid_organisation');
  const { data, error } = await client.from('organisation_members').select('member_role')
    .eq('organisation_id', organisationId).eq('user_id', userId).maybeSingle();
  if(error) throw new HttpError(503, 'permission_check_failed');
  if(!data || (manage && !['owner','manager'].includes(data.member_role))) throw new HttpError(403, 'forbidden');
}
export async function consumeRate(client: any, kind: string, limit: number){
  const { data, error } = await client.rpc('rate_ok', { p_kind: kind, p_limit: limit, p_window: '24 hours' });
  if(error) throw new HttpError(503, 'rate_limit_unavailable');
  if(data !== true) throw new HttpError(429, 'rate_limited');
}
export async function limitedBody(req: Request, maxBytes: number){
  if(Number(req.headers.get('Content-Length')) > maxBytes) throw new HttpError(413, 'request_too_large');
  const reader = req.body?.getReader();
  if(!reader) throw new HttpError(400, 'missing_body');
  const chunks: Uint8Array[] = [];
  let length = 0;
  try{
    while(true){
      const { value, done } = await reader.read();
      if(done) break;
      length += value.byteLength;
      if(length > maxBytes){ await reader.cancel(); throw new HttpError(413, 'request_too_large'); }
      chunks.push(value);
    }
  }finally{ reader.releaseLock(); }
  const bytes = new Uint8Array(length);
  let offset=0;
  for(const chunk of chunks){ bytes.set(chunk,offset); offset+=chunk.byteLength; }
  return bytes;
}
export function errorResponse(error: unknown){
  if(error instanceof HttpError) return jsonResponse({ error: error.message }, error.status);
  console.error('request_failed', error instanceof Error ? error.name : 'unknown');
  return jsonResponse({ error: 'request_failed' }, 500);
}
