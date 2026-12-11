import { useState, type ReactNode } from 'react';
import { call } from '../../api/operate.js';
import { Icon } from '../../show/ui.jsx';

const Spacer = () => <div className="spacer" />;



type InviteResult = {
  invite_code: string;
  invite_token: string;
  organisationId: string;
  link: string;
  codeLink: string;
  email_address: string;
};

function SheetField({ label, hint, children }: { label: string; hint: string; children: ReactNode }){
  return (
    <div className="field">
      <label>{label}</label>
      {children}
      <p className="hint" style={{ textAlign: 'left', padding: '6px 2px 0', margin: 0, lineHeight: 1.45 }}>{hint}</p>
    </div>
  );
}

export function AuthInviteSheet({ orgId = '', orgName = '' }: { orgId?: string; orgName?: string }){
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [failed, setFailed] = useState(false);
  const [result, setResult] = useState<InviteResult | null>(null);

  const inviteOrgName = orgName || 'your organisation';

  async function create(){
    setBusy(true);
    setFailed(false);
    setMsg('');
    try{
      const data = await call('createOrganisationInvite', email, 'member', orgId);
      setResult(data);
      setMsg('');
    }catch(err){
      setFailed(true);
      setMsg(err instanceof Error ? err.message : 'Could not create invite.');
    }finally{
      setBusy(false);
    }
  }

  async function sendEmail(){
    if(!result) return;
    setBusy(true);
    setFailed(false);
    setMsg('');
    try{
      const note = await call('sendOrganisationInviteEmail', {
        inviteToken: result.invite_token,
        organisationId: result.organisationId,
        to: result.email_address,
        inviteCode: result.invite_code,
        inviteLink: result.link,
        organisationName: inviteOrgName
      });
      setMsg(note || 'Done.');
    }catch(err){
      setFailed(true);
      setMsg(err instanceof Error ? err.message : 'Could not send email.');
    }finally{
      setBusy(false);
    }
  }

  return (
    <>
      <SheetField
        label="Their email"
        hint="They must sign in or create an account with this exact address."
      >
        <input
          className="input"
          type="email"
          autoComplete="email"
          value={email}
          disabled={!!result || busy}
          onChange={(e) => setEmail(e.target.value)}
        />
      </SheetField>

      <p className="hint">Everyone joins as a Member. Owners and admins can promote them after joining.</p>

      {!result ? (
        <button type="button" className="btn" disabled={busy || !email.trim()} onClick={create}>
          {busy ? 'Creating…' : 'Create invite'}
        </button>
      ) : (
        <div className="invite-created">
          <p className="hint" style={{ textAlign: 'left', padding: '0 2px 12px', lineHeight: 1.45 }}>
            Share the code or link with {result.email_address}. Either works during account setup.
          </p>
          <div className="card" style={{ padding: 16, textAlign: 'center', marginBottom: 12 }}>
            <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '.08em', textTransform: 'uppercase', color: 'var(--text-3)' }}>
              Invite code
            </div>
            <div className="invite-code-display">{result.invite_code}</div>
          </div>
          <div className="card" style={{ padding: 12, wordBreak: 'break-all', fontSize: 12.5, color: 'var(--text-2)', marginBottom: 12 }}>
            {result.link}
          </div>
          <button type="button" className="btn secondary" disabled={busy} onClick={() => { call('copyText', result.invite_code); call('toast', 'Code copied', 'check'); }}>
            <Icon name="copy" size={16} /> Copy code
          </button>
          <button type="button" className="btn secondary" style={{ marginTop: 10 }} disabled={busy}
            onClick={() => { call('copyText', result.link); call('toast', 'Link copied', 'check'); }}>
            <Icon name="copy" size={16} /> Copy link
          </button>
          <button type="button" className="btn" style={{ marginTop: 10 }} disabled={busy} onClick={sendEmail}>
            {busy ? 'Sending…' : 'Send invite email'}
          </button>
          <button type="button" className="btn secondary" style={{ marginTop: 10 }} disabled={busy}
            onClick={() => call('draftOrganisationInviteEmail', { to:result.email_address, inviteCode:result.invite_code, inviteLink:result.link, organisationName:inviteOrgName })}>
            Draft in my email app
          </button>
        </div>
      )}

      {msg ? <p className={`auth-msg ${failed ? 'err' : 'ok'}`} role={failed ? 'alert' : 'status'} style={{ marginTop: 12 }}>{msg}</p> : null}
      <Spacer />
    </>
  );
}