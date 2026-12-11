import { corsHeaders, jsonResponse } from '../_shared/cors.ts';
import { authenticatedClient, consumeRate, limitedBody, HttpError, errorResponse } from '../_shared/security.ts';

/* Live gate, terminal, status and delay for one flight from AviationStack.
   Set FLIGHT_API_KEY to an AviationStack key on a plan that allows HTTPS:
   the key is never sent over plain HTTP. */
Deno.serve(async (req: Request) => {
  if(req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if(req.method !== 'POST') return jsonResponse({ error: 'method_not_allowed' }, 405);
  try{
    const { client } = await authenticatedClient(req);
    let body: { flight?: unknown; date?: unknown };
    try{ body = JSON.parse(new TextDecoder().decode(await limitedBody(req, 1024))); }
    catch(error){ if(error instanceof HttpError) throw error; throw new HttpError(400, 'bad_json'); }

    const flight = String(body?.flight || '').replace(/\s+/g, '').toUpperCase();
    const rawDate = String(body?.date || '').slice(0, 10);
    const date = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : '';
    if(!/^[A-Z0-9]{2,3}\d{1,5}[A-Z]?$/.test(flight)) throw new HttpError(400, 'invalid_flight');

    const apiKey = Deno.env.get('FLIGHT_API_KEY');
    if(!apiKey) return jsonResponse({ error: 'no_key', found: false }, 503);
    await consumeRate(client, 'flight_status', 200);

    const url = new URL('https://api.aviationstack.com/v1/flights');
    url.searchParams.set('access_key', apiKey);
    url.searchParams.set('flight_iata', flight);
    if(date) url.searchParams.set('flight_date', date);

    let data: any;
    try{
      const res = await fetch(url, { signal: AbortSignal.timeout(10000) });
      if(!res.ok) throw new Error('upstream ' + res.status);
      data = await res.json();
    }catch{
      throw new HttpError(502, 'upstream_failed');
    }
    const row = data?.data?.[0];
    if(!row) return jsonResponse({ found: false });
    const dep = row.departure || {};
    const delayMin = dep.delay ?? null;
    return jsonResponse({
      found: true,
      status: String(row.flight_status || ''),
      terminal: String(dep.terminal || ''),
      gate: String(dep.gate || ''),
      delay: delayMin != null ? `${delayMin} min` : '',
    });
  }catch(error){ return errorResponse(error); }
});
