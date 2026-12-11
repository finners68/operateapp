import { corsHeaders, jsonResponse } from '../_shared/cors.ts';
import { authenticatedClient, requireOrganisation, consumeRate, limitedBody, HttpError, errorResponse } from '../_shared/security.ts';

Deno.serve(async (req: Request) => {
  if(req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if(req.method !== 'POST') return jsonResponse({ error:'method_not_allowed' },405);
  try{
    const { client, user } = await authenticatedClient(req);
    let body: { inviteToken?: string; organisationId?: string };
    try{ body=JSON.parse(new TextDecoder().decode(await limitedBody(req,4096))); }
    catch(error){ if(error instanceof HttpError) throw error; throw new HttpError(400,'bad_json'); }
    const organisationId=String(body?.organisationId || '');
    await requireOrganisation(client,user.id,organisationId,true);
    const { data: invitation, error } = await client.from('organisation_invites')
      .select('id,email_address,invite_token,invite_code,expires_at,accepted_at,revoked_at')
      .eq('organisation_id',organisationId).eq('invite_token',String(body?.inviteToken || '')).maybeSingle();
    if(error) throw new HttpError(503,'invite_lookup_failed');
    if(!invitation || invitation.accepted_at || invitation.revoked_at || new Date(invitation.expires_at).getTime()<=Date.now()) throw new HttpError(400,'invite_not_active');
    const key=Deno.env.get('RESEND_API_KEY');
    const from=Deno.env.get('INVITE_FROM_EMAIL');
    const appUrl=Deno.env.get('APP_URL');
    if(!key || !from || !appUrl) return jsonResponse({ error:'email_not_configured', sent:false },503);
    await consumeRate(client,'send_invite',20);
    const link=new URL(appUrl);
    if(link.protocol!=='https:') throw new HttpError(503,'email_not_configured');
    link.searchParams.set('invite',invitation.invite_token);
    const { data: org, error: orgError }=await client.from('organisations').select('organisation_name').eq('id',organisationId).single();
    if(orgError) throw new HttpError(503,'organisation_lookup_failed');
    const response=await fetch('https://api.resend.com/emails', {
      method:'POST', headers:{ Authorization:`Bearer ${key}`, 'Content-Type':'application/json', 'Idempotency-Key':`invite-${invitation.id}` },
      body:JSON.stringify({ from,to:[invitation.email_address],subject:`You're invited to ${org.organisation_name} on Operate`,
        text:`You've been invited to ${org.organisation_name}.\n\nSign in with ${invitation.email_address}.\nOpen ${link.toString()}\nOr enter code: ${invitation.invite_code}\n\nExpires: ${invitation.expires_at}` }),
      signal:AbortSignal.timeout(15000),
    });
    if(!response.ok) throw new HttpError(502,'email_send_failed');
    return jsonResponse({ sent:true });
  }catch(error){ return errorResponse(error); }
});
