import { corsHeaders } from './cors.ts';
import { authenticatedClient, requireOrganisation, consumeRate, limitedBody, HttpError, errorResponse } from './security.ts';

const WEBHOOK_ENV: Record<string,string> = {
  basics: 'MAKE_ITINERARY_WEBHOOK_URL', full: 'MAKE_ITINERARY_FULL_WEBHOOK_URL',
  existing: 'MAKE_ITINERARY_EXISTING_WEBHOOK_URL', decision: 'MAKE_ITINERARY_DECISION_WEBHOOK_URL',
  existing_decision: 'MAKE_ITINERARY_EXISTING_DECISION_WEBHOOK_URL', calendar: 'MAKE_CALENDAR_WEBHOOK_URL',
};

export async function handleAutomation(req: Request, fixedAction?: string){
  if(req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if(req.method !== 'POST') return new Response(null, { status: 405, headers: corsHeaders });
  try{
    const { client, user } = await authenticatedClient(req);
    const action = fixedAction || new URL(req.url).searchParams.get('action') || '';
    if(!Object.hasOwn(WEBHOOK_ENV, action)) throw new HttpError(400, 'invalid_action');
    const bytes = await limitedBody(req, 4_900_000);
    const isJson = req.headers.get('Content-Type')?.includes('application/json');
    let payload: any;
    let body: BodyInit;
    const headers: Record<string,string> = {};
    if(isJson){
      try{ payload = JSON.parse(new TextDecoder().decode(bytes)); }
      catch{ throw new HttpError(400, 'bad_json'); }
      if(!payload || typeof payload !== 'object' || Array.isArray(payload)) throw new HttpError(400, 'bad_json');
      body = JSON.stringify(payload);
      headers['Content-Type'] = 'application/json';
    }else{
      let form: FormData;
      try{ form = await new Request(req.url, { method:'POST', headers:{ 'Content-Type':req.headers.get('Content-Type') || '' }, body:bytes }).formData(); }
      catch{ throw new HttpError(400, 'bad_form'); }
      payload = Object.fromEntries([...form].filter(([,value]) => typeof value === 'string'));
      body = form;
    }
    const organisationId = String(payload.organisation_id || '');
    await requireOrganisation(client, user.id, organisationId);
    // Forward exactly the values we authorised, including for repeated form keys.
    if(body instanceof FormData){
      body.set('organisation_id',organisationId);
      body.delete('show_id');
      if(payload.show_id) body.set('show_id',String(payload.show_id));
    }
    if(payload.show_id){
      const { data, error } = await client.from('shows').select('id').eq('organisation_id',organisationId).eq('id',payload.show_id).maybeSingle();
      if(error) throw new HttpError(503, 'permission_check_failed');
      if(!data) throw new HttpError(403, 'show_not_in_organisation');
    }
    const rawUrl = Deno.env.get(WEBHOOK_ENV[action]);
    const apiKey = Deno.env.get('MAKE_WEBHOOK_API_KEY');
    if(!rawUrl || !apiKey) throw new HttpError(503, 'automation_not_configured');
    const target = new URL(rawUrl);
    if(target.protocol !== 'https:' || target.search || !/^hook(?:\.[a-z0-9-]+)?\.make\.com$/i.test(target.hostname)) throw new HttpError(503,'automation_not_configured');
    await consumeRate(client, 'automation', 40);
    headers['x-make-apikey'] = apiKey;
    const upstream = await fetch(target, { method:'POST', headers, body, redirect:'error', signal:AbortSignal.timeout(120_000) });
    if(!upstream.ok) throw new HttpError(502,'automation_failed');
    return new Response(await upstream.text(), { headers:{ ...corsHeaders, 'Content-Type':'application/json' } });
  }catch(error){ return errorResponse(error); }
}
