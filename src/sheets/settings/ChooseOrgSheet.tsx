import { useState } from 'react';
import { call } from '../../api/operate.js';

export function ChooseOrgSheet({ organisations = [] }: { organisations?: { id: string; name: string }[] }){
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function choose(id: string){
    setBusy(true);
    setError('');
    try{ await call('selectOrganisationForEdit', id); }
    catch(err){ setError(err instanceof Error ? err.message : 'Could not switch organisation.'); }
    finally{ setBusy(false); }
  }
  return <>
    <p className="hint">Choose where to save this item.</p>
    {organisations.map(org => <button className="btn secondary" type="button" key={org.id} disabled={busy}
      onClick={() => void choose(org.id)}>{org.name}</button>)}
    {error && <p className="auth-msg err" role="alert">{error}</p>}
  </>;
}
