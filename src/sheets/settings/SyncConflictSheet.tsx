import { useState } from 'react';
import { call } from '../../api/operate.js';

export function SyncConflictSheet(){
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const resolve = async (choice: 'local' | 'cloud') => {
    setBusy(true); setError('');
    try{ await call('resolveWorkspaceConflict',choice); }
    catch(e){ setError(e instanceof Error ? e.message : 'Could not resolve this conflict. Your edits are still here.'); }
    finally{ setBusy(false); }
  };
  return <>
    <p>Another device changed this workspace before your save finished. Your unsaved edits are still on this device.</p>
    <p>Choose which copy to keep for the pending changes. You can close this sheet to review your edits first.</p>
    <button type="button" className="btn" disabled={busy} onClick={() => resolve('local')}>Keep my local changes</button>
    <button type="button" className="btn secondary" disabled={busy} onClick={() => resolve('cloud')}>Replace pending edits with cloud data</button>
    {error ? <p role="alert" className="hint">{error}</p> : null}
  </>;
}
