import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { useContentTransition } from '../app/useContentTransition.js';
import { call, getCursym } from '../api/operate.js';
import { ListDropdown } from '../components/list-dropdown.jsx';

const ORG_ACTIONS = [
  { value: 'create', label: 'Create an organisation' },
  { value: 'join', label: 'Join with an invitation' },
];

const ACCOUNT_TYPES = [
  { value: 'dj', label: 'DJ / Artist' },
  { value: 'manager', label: 'Manager' },
  { value: 'tour_manager', label: 'Tour manager' },
  { value: 'agent', label: 'Agent' },
];

const SETUP_CURRENCIES = [
  'GBP', 'EUR', 'USD', 'CHF', 'AUD', 'CAD', 'AED', 'SGD',
  'SEK', 'NOK', 'DKK', 'PLN', 'CZK', 'ZAR', 'JPY', 'NZD', 'HKD',
];

function SetupField({ label, hint, children, extra }: { label: string; hint: string; children: ReactNode; extra?: ReactNode }){
  return (
    <div className="field">
      <span>{label}</span>
      {children}
      <p className="field-hint">{hint}</p>
      {extra}
    </div>
  );
}

function normalizeInviteRef(raw: string){
  const s = String(raw || '').trim();
  if(!s) return '';
  try{
    const u = new URL(s);
    return u.searchParams.get('invite') || u.searchParams.get('code') || s;
  }catch{
    return s;
  }
}

function currencyOptions(){
  const sym = getCursym() as Record<string, string>;
  return SETUP_CURRENCIES.map((code) => ({
    value: code,
    label: sym[code] ? `${code} (${sym[code].trim()})` : code,
  }));
}

export function AccountSetup(){
  const [action, setAction] = useState<'create' | 'join'>('create');
  const [accountType, setAccountType] = useState('dj');
  const [currency, setCurrency] = useState('GBP');
  const [airport, setAirport] = useState('');
  const [busy, setBusy] = useState(false);
  const [usePin, setUsePin] = useState(false);
  const [error, setError] = useState('');
  const practice = call('accountSetupPreview') === true;
  const [joinRef, setJoinRef] = useState('');
  const formMotion = useContentTransition<HTMLFormElement>(action);

  useEffect(() => {
    const pending = call('peekPendingInviteRef');
    if(pending){
      setAction('join');
      setJoinRef(pending);
    }
  }, []);

  const airportCode = airport.trim().toUpperCase().replace(/[^A-Z]/g, '').slice(0, 3);
  const airportName = airportCode.length === 3 ? String(call('airportName', airportCode) || '') : '';
  const airportKnown = airportCode.length === 3 && !!airportName;
  const airportInvalid = airportCode.length === 3 && !airportName;

  const currencies = useMemo(() => currencyOptions(), []);

  async function submit(event: FormEvent<HTMLFormElement>){
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError('');

    if(action === 'create' && airportCode.length && !airportKnown){
      setError(airportInvalid ? 'That isn’t a known airport code.' : 'Enter a valid 3-letter airport code.');
      setBusy(false);
      return;
    }

    try{
      await call('completeAccountSetup', {
        name: form.get('name'),
        artistName: form.get('artistName'),
        action,
        organisation: form.get('organisation'),
        accountType,
        airport: airportCode,
        currency,
        code: normalizeInviteRef(joinRef),
        pin: usePin ? String(form.get('pin') || '') : '',
        pinConfirm: usePin ? String(form.get('pinConfirm') || '') : '',
      });
    }catch(err){
      setError(err instanceof Error ? err.message : 'Could not complete setup.');
    }finally{
      setBusy(false);
    }
  }

  return (
    <form ref={formMotion} className="account-auth-form account-setup-form" onSubmit={submit}>
      <h1>Set up your account</h1>
      {practice && (
        <p className="auth-hint">Practice on this login. Continue still saves. Back to the app does not.</p>
      )}

      <SetupField
        label="Your name"
        hint="How you appear to your team — on invites and in the crew list."
      >
        <input className="input" name="name" required autoComplete="name" />
      </SetupField>

      <SetupField
        label="Artist Name (Optional)"
        hint="The act or project name on shows, invoices, and your home screen."
      >
        <input className="input" name="artistName" autoComplete="organization" />
      </SetupField>

      <SetupField
        label="Organisation"
        hint="Start a new workspace for your tour, or join one you were invited to."
      >
        <ListDropdown
          id="acct-org-action"
          value={action}
          onChange={(v) => setAction(v as 'create' | 'join')}
          options={ORG_ACTIONS}
        />
      </SetupField>

      <SetupField label="Your job type" hint="Your role in the team. Organisation permissions are managed separately.">
        <ListDropdown id="acct-type" value={accountType} onChange={setAccountType} options={ACCOUNT_TYPES} />
      </SetupField>
      {action === 'create' ? (
        <>
          <SetupField
            label="Organisation name"
            hint="Your company or team name — what everyone sees when they switch workspace."
          >
            <input className="input" name="organisation" required />
          </SetupField>

          <SetupField
            label="Home airport"
            hint="Optional. A 3-letter code (IATA) — used for tour grouping and travel. Leave blank if you’re not sure yet."
            extra={airportCode.length === 3 ? (
              <p className={`field-hint field-hint-tight${airportInvalid ? ' err' : ''}`} role="status">
                {airportKnown ? airportName : 'That isn’t a known airport code.'}
              </p>
            ) : null}
          >
            <input
              className="input"
              name="airport"
              value={airport}
              placeholder="e.g. MAN"
              maxLength={3}
              autoCapitalize="characters"
              autoCorrect="off"
              spellCheck={false}
              style={{ textTransform: 'uppercase' }}
              onChange={(e) => setAirport(e.target.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 3))}
            />
          </SetupField>

          <SetupField
            label="Currency"
            hint="Default money on new deals and finance — usually matches where you’re based."
          >
            <ListDropdown
              id="acct-currency"
              value={currency}
              onChange={setCurrency}
              options={currencies}
            />
          </SetupField>
        </>
      ) : (
        <SetupField
          label="Invite link or code"
          hint="8-letter code from your invite email, or the long ID from the invite link. Sign in with the same email the owner used."
        >
          <input
            className="input"
            name="code"
            required
            autoComplete="off"
            value={joinRef}
            onChange={(e) => setJoinRef(e.target.value.trim())}
            style={joinRef.length === 8 ? { letterSpacing: '0.12em', textTransform: 'uppercase' } : undefined}
          />
        </SetupField>
      )}

      <label className="sync-remember"><input type="checkbox" checked={usePin} onChange={e => setUsePin(e.target.checked)} /> Add a PIN for this account</label>
      {usePin && <>
        <SetupField label="4-digit PIN" hint="An additional app lock after signing in.">
          <input className="input" type="password" name="pin" inputMode="numeric" pattern="[0-9]{4}" minLength={4} maxLength={4} required autoComplete="new-password" />
        </SetupField>
        <SetupField label="Confirm PIN" hint="Enter the same four digits.">
          <input className="input" type="password" name="pinConfirm" inputMode="numeric" pattern="[0-9]{4}" minLength={4} maxLength={4} required autoComplete="new-password" />
        </SetupField>
      </>}
      {error && <p className="auth-msg err" role="alert">{error}</p>}
      <button className="btn" disabled={busy} type="submit">{busy ? 'Setting up…' : 'Continue'}</button>
      {practice
        ? <button className="link-btn" type="button" disabled={busy} onClick={() => call('closeAccountSetupPreview')}>Back to the app</button>
        : <button className="link-btn" type="button" disabled={busy} onClick={() => call('signOut')}>Log out</button>}
    </form>
  );
}
