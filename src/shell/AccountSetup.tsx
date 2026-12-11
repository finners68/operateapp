import { useState, type FormEvent } from 'react';
import { call } from '../api/operate.js';

export function AccountSetup(){
  const [action, setAction] = useState<'create' | 'join'>('create');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(event: FormEvent<HTMLFormElement>){
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError('');
    try{
      await call('completeAccountSetup', {
        name: form.get('name'), action, organisation: form.get('organisation'),
        accountType: form.get('accountType'), airport: form.get('airport'),
        currency: form.get('currency'), code: form.get('code')
      });
    }catch(err){
      setError(err instanceof Error ? err.message : 'Could not complete setup.');
      setBusy(false);
    }
  }
  return <form className="account-auth-form" onSubmit={submit}>
    <h1>Set up your account</h1>
    <label className="field"><span>Your name</span><input className="input" name="name" required autoComplete="name" /></label>
    <label className="field"><span>Organisation</span><select className="input" value={action} onChange={e => setAction(e.target.value as 'create' | 'join')}><option value="create">Create an organisation</option><option value="join">Join an organisation</option></select></label>
    {action === 'create' ? <>
      <label className="field"><span>Organisation name</span><input className="input" name="organisation" required /></label>
      <label className="field"><span>Account type</span><select className="input" name="accountType"><option value="dj">DJ / Artist</option><option value="manager">Manager</option><option value="tour_manager">Tour manager</option><option value="agent">Agent</option></select></label>
      <label className="field"><span>Home airport</span><input className="input" name="airport" placeholder="e.g. MAN" pattern="[A-Za-z]{3}" maxLength={3} required /></label>
      <label className="field"><span>Currency</span><input className="input" name="currency" defaultValue="GBP" pattern="[A-Za-z]{3}" maxLength={3} required /></label>
    </> : <label className="field"><span>Invitation code</span><input className="input" name="code" required /></label>}
    {error && <p className="auth-msg err" role="alert">{error}</p>}
    <button className="btn" disabled={busy} type="submit">{busy ? 'Setting up…' : 'Continue'}</button>
    <button className="link-btn" type="button" disabled={busy} onClick={() => call('signOut')}>Log out</button>
  </form>;
}
