import { useEffect, useState, type ReactNode } from 'react';
import { call } from '../../api/operate.js';
import { Icon } from '../../show/ui.jsx';

const Spacer = () => <div className="spacer" />;

type OrgChoice = { id: string; name: string; role?: string };

function SheetField({ label, hint, children }: { label: string; hint: string; children: ReactNode }){
  return (
    <div className="field">
      <label>{label}</label>
      {children}
      <p className="hint" style={{ textAlign: 'left', padding: '6px 2px 0', margin: 0, lineHeight: 1.45 }}>{hint}</p>
    </div>
  );
}

export function OrgHomeSheet(){
  const [orgs, setOrgs] = useState<OrgChoice[]>([]);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const list = ((await call('listOrganisationsForUser')) || []) as OrgChoice[];
      if(cancelled) return;
      setOrgs(list);
      setLoading(false);
    })();
    return () => { cancelled = true; };
  }, []);

  async function join(){
    setBusy(true);
    setError('');
    try{
      const ok = await call('joinOrganisationWithCode', code);
      if(!ok) setError('That invite could not be used. Check the code, and that you are signed in with the invited email.');
    }catch(err){
      setError(err instanceof Error ? err.message : 'Could not join that organisation.');
    }finally{
      setBusy(false);
    }
  }

  return (
    <>
      <p className="hint" style={{ textAlign: 'left', padding: '2px 2px 14px', lineHeight: 1.45 }}>
        People, invites, and joining. What you see in the app is chosen in View.
      </p>
      {loading ? <p className="hint">Loading organisations…</p> : null}
      {!loading && orgs.length ? (
        <div className="card flush" style={{ marginBottom: 16 }}>
          {orgs.map((org) => (
            <button
              key={org.id}
              type="button"
              className="row"
              onClick={() => call('sheetOrganisationPeople', org.id, org.name)}
            >
              <div className="ic" style={{ background: 'var(--card-2)', color: 'var(--text-2)' }}>
                <Icon name="users" size={17} />
              </div>
              <div className="body">
                <b>{org.name}</b>
                <span>{org.role ? `You are ${org.role === 'Owner' ? 'the owner' : org.role === 'Admin' ? 'an admin' : 'a member'}` : 'People and invites'}</span>
              </div>
              <div className="trail"><Icon name="chevR" size={15} /></div>
            </button>
          ))}
        </div>
      ) : null}
      {!loading && !orgs.length ? (
        <p className="hint" style={{ textAlign: 'left', padding: '0 2px 14px' }}>
          You are not in an organisation yet. Join one with a code below.
        </p>
      ) : null}

      <SheetField
        label="Join an organisation"
        hint="Paste the invite code or the invite link. You must be signed in with the email it was sent to."
      >
        <input
          className="input"
          value={code}
          disabled={busy}
          autoComplete="off"
          onChange={(e) => setCode(e.target.value)}
          style={code.trim().length === 8 ? { letterSpacing: '0.12em', textTransform: 'uppercase' } : undefined}
        />
      </SheetField>
      <button type="button" className="btn" disabled={busy || !code.trim()} onClick={join}>
        {busy ? 'Joining…' : 'Join'}
      </button>
      {error ? <p className="auth-msg err" role="alert" style={{ marginTop: 12 }}>{error}</p> : null}
      <Spacer />
    </>
  );
}
