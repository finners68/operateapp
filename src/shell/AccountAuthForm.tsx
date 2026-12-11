import { useState, type FormEvent } from 'react';
import { call } from '../api/operate.js';
import { useContentTransition } from '../app/useContentTransition.js';

type Mode = 'signin' | 'signup' | 'reset' | 'update';

const labels: Record<Mode, string> = {
  signin: 'Sign in',
  signup: 'Create account',
  reset: 'Send reset link',
  update: 'Save new password',
};

export function AccountAuthForm({ allowedEmail = '', initialMode = 'signin', page = false, loading = false }: {
  allowedEmail?: string;
  initialMode?: Mode;
  page?: boolean;
  loading?: boolean;
}){
  const [mode, setMode] = useState(initialMode);
  const [email, setEmail] = useState(allowedEmail);
  const [remember, setRemember] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const working = busy || loading;
  const [failed, setFailed] = useState(false);
  const formMotion = useContentTransition<HTMLFormElement>(mode);

  function changeMode(next: Mode){
    setMode(next);
    setFailed(false);
    setMessage('');
  }

  async function submit(event: FormEvent<HTMLFormElement>){
    event.preventDefault();
    const form = event.currentTarget;
    const password = String(new FormData(form).get('password') || '');
    setBusy(true);
    setFailed(false);
    setMessage('');
    try{
      const result = await call('submitAccountAuth', mode, allowedEmail || email, password, remember);
      if(mode === 'update') setMode('signin');
      if(mode !== 'signin') form.reset();
      setMessage(result || '');
    }catch(error){
      setFailed(true);
      setMessage(error instanceof Error ? error.message : 'Could not complete the request.');
    }finally{
      setBusy(false);
    }
  }

  return (
    <form ref={formMotion} className="account-auth-form" onSubmit={submit}>
      {page && <h1>{mode === 'reset' ? 'Reset your password' : mode === 'update' ? 'Choose a new password' : labels[mode]}</h1>}
      {mode !== 'update' && (
        <label className="field">
          <span>Email</span>
          <input className="input" type="email" name="email" autoComplete="username" required
            value={allowedEmail || email} readOnly={!!allowedEmail} onChange={e => setEmail(e.target.value)} />
        </label>
      )}
      {mode !== 'reset' && (
        <label className="field">
          <span>{mode === 'update' ? 'New password' : 'Password'}</span>
          <input key={mode} className="input" type="password" name="password" required
            minLength={mode === 'signin' ? undefined : 12}
            autoComplete={mode === 'signin' ? 'current-password' : 'new-password'} />
        </label>
      )}
      {(mode === 'signup' || mode === 'update') && <p className="auth-hint">Use at least 12 characters.</p>}
      {mode === 'signin' && (
        <label className="sync-remember">
          <input type="checkbox" checked={remember} onChange={e => setRemember(e.target.checked)} />
          {' Remember me on this browser'}
        </label>
      )}
      <p role={failed ? 'alert' : 'status'} className={`auth-msg ${failed ? 'err' : 'ok'}`}>{message}</p>
      <button className="btn" type="submit" disabled={working}>{working ? (mode === 'signin' ? 'Signing in…' : 'Please wait…') : labels[mode]}</button>
      {mode === 'signin' && (
        <div className="account-auth-links">
          <button className="link-btn" type="button" disabled={working} onClick={() => changeMode('signup')}>Create account</button>
          <button className="link-btn" type="button" disabled={working} onClick={() => changeMode('reset')}>Forgot password?</button>
        </div>
      )}
      {(mode === 'signup' || mode === 'reset') && (
        <button className="link-btn" type="button" disabled={working} onClick={() => changeMode('signin')}>Back to sign in</button>
      )}
    </form>
  );
}
