import { useSyncExternalStore } from 'react';
import { call, getAuthUser, getStore, subscribeStore } from '../api/operate.js';
import { Icon } from '../show/ui.jsx';
import { isVenueSide } from '../venue/side.js';
import { useVenue } from '../venue/venueStore.js';

function useStoreTick(){
  return useSyncExternalStore(
    subscribeStore,
    () => getStore()?._seq || 0,
    () => 0
  );
}

function PageIntro({ id, title, body }: Record<string, any>){
  const html = call('pageIntro', id, title, body);
  if(!html) return null;
  return <div dangerouslySetInnerHTML={{ __html: html }} />;
}

function SetRow({ icon, iconBg, iconColor, title, sub, trail, onClick, toggle, danger, asLabel, children }: Record<string, any>){
  const Comp = asLabel ? 'label' : 'div';
  const clickable = !!(onClick || asLabel || toggle);
  const rowClick = onClick || (toggle ? () => toggle.onChange() : undefined);
  return (
    <Comp className={`set-row${clickable ? ' tap' : ''}`} onClick={rowClick}>
      <div className="ic" style={{ background: iconBg, color: iconColor }}><Icon name={icon} size={17} /></div>
      <div className="body">
        <b style={danger ? { color: 'var(--red)' } : undefined}>{title}</b>
        {sub != null ? <span>{sub}</span> : null}
      </div>
      {toggle != null ? (
        <button type="button" className={`toggle ${toggle.on ? 'on' : ''}`} onClick={(e: any) => { e.stopPropagation(); toggle.onChange(); }}>
          <i />
        </button>
      ) : trail != null ? (
        <div className="trail">{trail} {onClick || asLabel ? <Icon name="chevR" size={15} /> : null}</div>
      ) : null}
      {children}
    </Comp>
  );
}

function Section({ title, danger, children }: Record<string, any>){
  return (
    <>
      <div className={`set-title${danger ? ' is-danger' : ''}`}>{title}</div>
      <div className="set-group">{children}</div>
    </>
  );
}

export default function SettingsPage(){
  useStoreTick();
  const venue = useVenue();
  const store = getStore();
  const s = store?.settings || {};
  const sec = s.security || {};
  const secOn = !!call('secOn');
  const scopeLabel = !secOn ? 'Off' : sec.scope === 'app' ? 'Whole app' : 'Finance only';
  const acct = call('acct') || { label: '', desc: '', icon: 'user' };
  const backLabel = call('overlayBackLabel') || 'Back';
  const devMode = !!call('isDevHardwireMode');
  const authUser = getAuthUser();
  const signedIn = !!authUser;
  const orgName = store?.organisationName
    || (devMode ? (call('getHardcodedOrgName', store?.organisationId) || '') : '')
    || '';
  const showOrg = devMode || (signedIn && !!(orgName || store?.organisationId));
  const syncLabel = call('syncStatusLabel') || '';
  const themePref = call('getOperateThemePreference') || 'dark';
  const themeSub = call('operateThemeLabel', themePref) || 'Dark';
  const accountSub = signedIn
    ? (authUser.email || 'Signed in')
    : (call('isSyncEnabled') ? 'Sign in to sync' : (call('isAuthRequired') ? 'Sign in & sync' : 'Local only'));

  return (
    <>
      <div className="detail-top">
        <div className="detail-bar">
          <button type="button" className="back-btn" onClick={() => call('back')}>
            <Icon name="chevL" size={20} /> {backLabel}
          </button>
          <div style={{ fontSize: 16, fontWeight: 700 }}>Settings</div>
          <div style={{ width: 36 }} />
        </div>
      </div>
      <div className="screen-pad">
        <PageIntro
          id="settings"
          title="Set up Operate"
          body="Your name, home airport, the USB reminder, and how an itinerary fills a show. Cloud sync and backups are further down."
        />

        <Section title="Workspace">
          <SetRow
            icon={isVenueSide() ? 'ticket' : 'mic'}
            iconBg="var(--accent-soft)"
            iconColor="var(--accent-2)"
            title="Side of Operate"
            sub={isVenueSide() ? 'Venue · book artists into your rooms' : 'Artist · your shows, travel and tours'}
            trail="Switch"
            onClick={() => call('openSheetReact', 'Choose a side', 'venue.side', {})}
          />
          {isVenueSide() ? (
            <SetRow
              icon="pin"
              iconBg="var(--accent-soft)"
              iconColor="var(--accent-2)"
              title={venue.profile.name || 'Venue details'}
              sub={`${venue.profile.rooms.length} room${venue.profile.rooms.length === 1 ? '' : 's'} · ${venue.profile.currency} · saved on this device`}
              trail="Edit"
              onClick={() => call('openSheetReact', 'Venue details', 'venue.profile', {})}
            />
          ) : null}
        </Section>

        <Section title="Account">
          <SetRow
            icon={acct.icon || 'user'}
            iconBg="var(--accent-soft)"
            iconColor="var(--accent-2)"
            title="Account type"
            sub={`${acct.label || 'Choose a type'}${acct.desc ? ` · ${acct.desc}` : ''}`}
            trail="Change"
            onClick={() => call('sheetAccountType')}
          />
          <SetRow
            icon="user" iconBg="var(--accent-soft)" iconColor="var(--accent-2)"
            title={s.artistName === 'You' ? 'Your name' : s.artistName}
            sub={acct.label}
            trail="Edit"
            onClick={() => call('editProfileName')}
          />
          <SetRow
            icon="camera" iconBg="var(--pink)" iconColor="#fff"
            title="Home header photo"
            sub={s.homeHeader ? 'Custom photo set' : 'Add a photo, then choose which part shows'}
            trail={s.homeHeader ? 'Change' : 'Add'}
            asLabel
          >
            <input type="file" accept="image/*" style={{ display: 'none' }} onChange={(e: any) => call('uploadHomeHeader', e.target)} />
          </SetRow>
          {s.homeHeader ? (
            <SetRow
              icon="image" iconBg="var(--pink)" iconColor="#fff"
              title="Choose what shows"
              sub="Drag the photo so the right part sits in the Home band"
              trail="Adjust"
              onClick={() => call('adjustHomeHeader')}
            />
          ) : null}
          {s.homeHeader ? (
            <SetRow
              icon="trash" iconBg="var(--red-soft)" iconColor="var(--red)"
              title="Remove header photo" sub="Back to the plain header" danger
              trail="" onClick={() => call('removeHomeHeader')}
            />
          ) : null}
          {devMode ? null : (
            <SetRow
              icon="user"
              iconBg="var(--card-2)"
              iconColor="var(--text-2)"
              title="Account details"
              sub={accountSub}
              trail=""
              onClick={() => call('sheetAccount')}
            />
          )}
          {signedIn && (
            <div className="set-row">
              <button type="button" className="btn secondary" onClick={() => call('signOut')}>
                Log out
              </button>
            </div>
          )}
        </Section>

        {showOrg ? (
          <Section title="Organisation management">
            <SetRow
              icon="globe"
              iconBg="var(--card-2)"
              iconColor="var(--text-2)"
              title="Organisations"
              sub="People, invites, and joining"
              trail=""
              onClick={() => call('sheetOrganisation')}
            />
          </Section>
        ) : null}

        <Section title="Appearance">
          <div className="set-row" style={{ display: 'block', paddingBottom: 14 }}>
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12, marginBottom: 10 }}>
              <div className="ic" style={{ background: 'var(--accent-soft)', color: 'var(--accent-2)' }}>
                <Icon name="sun" size={17} />
              </div>
              <div className="body" style={{ flex: 1, minWidth: 0 }}>
                <b>Theme</b>
                <span>Light, dark or follow your device — layout stays the same</span>
              </div>
              <div className="trail" style={{ flexShrink: 0 }}>{themeSub}</div>
            </div>
            <div
              className="seg"
              style={{ width: '100%' }}
              onClick={(e: any) => e.stopPropagation()}
              onKeyDown={(e: any) => e.stopPropagation()}
            >
              <button
                type="button"
                className={themePref === 'dark' ? 'on' : ''}
                onClick={() => call('setOperateThemePreference', 'dark')}
              >
                Dark
              </button>
              <button
                type="button"
                className={themePref === 'light' ? 'on' : ''}
                onClick={() => call('setOperateThemePreference', 'light')}
              >
                Light
              </button>
              <button
                type="button"
                className={themePref === 'system' ? 'on' : ''}
                onClick={() => call('setOperateThemePreference', 'system')}
              >
                System
              </button>
            </div>
          </div>
        </Section>

        <Section title="Notifications">
          <SetRow
            icon="bell"
            iconBg={s.usbReminder !== false ? 'var(--accent-soft)' : 'var(--card-2)'}
            iconColor={s.usbReminder !== false ? 'var(--accent-2)' : 'var(--text-2)'}
            title="Show-end reminder"
            sub="Nudge to grab your USB when the set ends"
            toggle={{ on: s.usbReminder !== false, onChange: () => call('toggleUsbReminder') }}
          />
        </Section>

        <Section title="Imports">
          <SetRow
            icon="file" iconBg="var(--card-2)" iconColor="var(--text-2)"
            title="Scan onto a show"
            sub="Fills blank fields only. Details you've already entered stay."
            trail="Kept"
          />
          <SetRow
            icon="bed" iconBg="var(--card-2)" iconColor="var(--text-2)"
            title="New hotel or driver"
            sub="Added from a scan only when the show doesn't already have one."
            trail="If missing"
          />
          <SetRow
            icon="plus" iconBg="var(--card-2)" iconColor="var(--text-2)"
            title="New show"
            sub="You review the basics before the show is created."
            trail="Review"
          />
          <SetRow
            icon="archive" iconBg="var(--card-2)" iconColor="var(--text-2)"
            title="Full file on an existing show"
            sub="Processed in the background. Settings cannot change how those details are applied."
            trail="Automatic"
          />
        </Section>

        <Section title="Security">
          <SetRow
            icon="lock"
            iconBg={secOn ? 'var(--green-soft)' : 'var(--card-2)'}
            iconColor={secOn ? 'var(--green)' : 'var(--text-2)'}
            title="Passcode lock"
            sub={secOn ? `On · ${scopeLabel}` : 'Protect the app with a passcode'}
            toggle={{ on: secOn, onChange: () => call('toggleSecurity') }}
          />
          {secOn ? (
            <>
              <SetRow icon="shield" iconBg="var(--card-2)" iconColor="var(--text-2)" title="What to lock" />
              <div className="set-row" style={{ paddingTop: 0 }}>
                <div className="seg" style={{ width: '100%' }}>
                  <button type="button" className={sec.scope === 'finance' ? 'on' : ''} onClick={() => call('setLockScope', 'finance')}>Finance only</button>
                  <button type="button" className={sec.scope === 'app' ? 'on' : ''} onClick={() => call('setLockScope', 'app')}>Whole app</button>
                </div>
              </div>
              <SetRow
                icon="face" iconBg="var(--card-2)" iconColor="var(--text-2)"
                title="Face ID / biometrics"
                sub="Use device unlock, fall back to passcode"
                toggle={{ on: !!sec.biometric, onChange: () => call('toggleBiometric') }}
              />
              <SetRow icon="unlock" iconBg="var(--card-2)" iconColor="var(--text-2)" title="Change passcode" trail="" onClick={() => call('changePasscode')} />
            </>
          ) : null}
        </Section>

        <Section title="Money">
          <SetRow
            icon="globe" iconBg="var(--card-2)" iconColor="var(--text-2)"
            title="Base currency & rates"
            sub={`${s.baseCurrency} · ${(call('currencyCodes', s) || Object.keys(s.fx || {})).length} currencies`}
            trail="" onClick={() => call('sheetCurrency')}
          />
          <SetRow
            icon="wallet2" iconBg="var(--card-2)" iconColor="var(--text-2)"
            title="Billing & invoicing"
            sub={s.billing?.name || 'Set up for invoices'}
            trail="" onClick={() => call('openBilling')}
          />
        </Section>

        <Section title="Touring">
          <SetRow
            icon="planeUp" iconBg="var(--accent-soft)" iconColor="var(--accent-2)"
            title="Home airport"
            sub="Leaving starts a tour · returning ends it"
            trail={(() => { const code = s.homeAirport || 'AMS'; const name = call('airportName', code); return name ? `${code} · ${name}` : code; })()}
            onClick={() => call('editHomeAirport')}
          />
          <SetRow
            icon="bag" iconBg="var(--card-2)" iconColor="var(--text-2)"
            title="Default packing list"
            sub={`${(s.packingTemplate || []).length} items`}
            trail="" onClick={() => call('sheetPacking')}
          />
        </Section>

        <Section title="Sync & data">
          <SetRow
            icon="globe"
            iconBg={call('syncActive') ? 'var(--green-soft)' : 'var(--card-2)'}
            iconColor={call('syncActive') ? 'var(--green)' : 'var(--text-2)'}
            title="Cloud sync"
            sub={<span id="sync-row-sub">{syncLabel}</span>}
          />
          <SetRow
            icon="clock" iconBg="var(--card-2)" iconColor="var(--text-2)"
            title="Last synced"
            sub={<span id="sync-last-sub">{call('syncLastLabel') || 'Not yet'}</span>}
          />
          {call('syncActive') ? (
            <SetRow
              icon="refresh" iconBg="var(--card-2)" iconColor="var(--text-2)"
              title={call('syncNeedsRetry') ? 'Retry sync' : 'Refresh from cloud'}
              sub="Save anything waiting, then load the latest"
              trail=""
              onClick={() => call('refreshFromCloud')}
            />
          ) : null}
          <SetRow icon="file" iconBg="var(--card-2)" iconColor="var(--text-2)" title="Export my data" sub="Download a backup of everything you've entered" trail="" onClick={() => call('exportData')} />
          <SetRow icon="archive" iconBg="var(--card-2)" iconColor="var(--text-2)" title="Restore from backup" sub="Import a backup file to restore your data" trail="" asLabel>
            <input type="file" accept="application/json,.json" style={{ display: 'none' }} onChange={(e: any) => call('importData', e.target)} />
          </SetRow>
        </Section>

        <Section title="Advanced">
          {devMode ? (
            <SetRow
              icon="globe"
              iconBg={call('syncActive') ? 'var(--green-soft)' : 'var(--card-2)'}
              iconColor={call('syncActive') ? 'var(--green)' : 'var(--text-2)'}
              title="Dev mode"
              sub="Organisation tools"
              trail="Manage"
              onClick={() => call('sheetAccount')}
            />
          ) : null}
          <SetRow
            icon="map" iconBg="var(--blue-soft)" iconColor="var(--blue)"
            title="Restore journey details"
            sub="Re-fill routes, hotels & flight labels from backup or tour catalog"
            trail=""
            onClick={() => call('restoreMissingLogistics')}
          />
        </Section>

        <Section title="Danger zone" danger>
          <SetRow
            icon="trash" iconBg="var(--red-soft)" iconColor="var(--red)"
            title="Delete all app data"
            sub="Permanently remove everything on this device"
            danger
            trail=""
            onClick={() => call('confirmReset')}
          />
        </Section>

        <div className="hint">Operate · local-first with optional cloud sync via Supabase.</div>
        <div className="spacer" />
      </div>
    </>
  );
}
