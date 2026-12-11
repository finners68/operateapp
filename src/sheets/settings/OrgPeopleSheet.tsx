import { useEffect, useState } from 'react';
import { call } from '../../api/operate.js';
import { Icon } from '../../show/ui.jsx';

const Spacer = () => <div className="spacer" />;

type Person = {
  kind: string;
  id: string;
  name: string;
  email: string;
  role: string;
  status: string;
  code?: string;
  link?: string;
};

export function OrgPeopleSheet({ orgId = '', orgName: orgNameProp = '' }: { orgId?: string; orgName?: string }){
  const [people, setPeople] = useState<Person[]>([]);
  const [orgName, setOrgName] = useState(orgNameProp);
  const [canManage, setCanManage] = useState(false);
  const [isOwner, setIsOwner] = useState(false);
  const [busy, setBusy] = useState(false);
  const [currentUserId, setCurrentUserId] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try{
        const data = await call('listOrganisationPeople', orgId);
        if(!cancelled){
          setPeople(data?.people || []);
          setOrgName(data?.organisationName || orgNameProp || '');
          setCanManage(!!data?.canManage);
          setIsOwner(!!data?.isOwner);
          setCurrentUserId(data?.currentUserId || '');
        }
      }catch(err){
        if(!cancelled) setError(err instanceof Error ? err.message : 'Could not load people.');
      }finally{
        if(!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [orgId, orgNameProp]);

  async function changeRole(id: string, role: string){
    setBusy(true); setError('');
    try{ await call('setOrganisationMemberRole', id, role, orgId); }
    catch(err){ setError(err instanceof Error ? err.message : 'Could not update this role.'); }
    finally{ setBusy(false); }
  }
  async function remove(id: string){
    try{ await call('removeOrganisationMember', id, orgId); }
    catch(err){ setError(err instanceof Error ? err.message : 'Could not remove this person.'); }
  }
  return (
    <>
      <p className="hint" style={{ textAlign: 'left', padding: '2px 2px 14px' }}>
        {orgName ? `People and open invites for ${orgName}.` : 'People and open invites.'} Joined means they already have an account. Invited means the invite is still open.
      </p>
      <button type="button" className="btn" onClick={() => call('sheetInviteCrew', orgId, orgName || orgNameProp)}>
        <Icon name="users" size={16} /> Invite teammate
      </button>
      {loading ? <p className="hint">Loading people…</p> : null}
      {error ? <p className="auth-msg err" role="alert">{error}</p> : null}
      {!loading && !error && !people.length ? (
        <p className="hint">No one else is here yet. Invite a teammate to see them on this list.</p>
      ) : null}
      <div className="org-people">
        {people.map((person) => (
          <div className="org-person" key={`${person.kind}-${person.id}`}>
            <div className="org-person-main">
              <b>{person.name}</b>
              {person.email && person.email !== person.name ? <span>{person.email}</span> : null}
            </div>
            <div className="org-person-meta">
              <span>{person.role}</span>
              <span className={`org-person-status is-${person.status.toLowerCase()}`}>{person.status}</span>
            </div>
            {person.status === 'Invited' && (person.code || person.link) ? (
              <button
                type="button"
                className="link-btn"
                onClick={() => {
                  call('copyText', person.code || person.link);
                  call('toast', person.code ? 'Code copied' : 'Link copied', 'check');
                }}
              >
                {person.code ? `Copy code ${person.code}` : 'Copy invite link'}
              </button>
            ) : null}
            {canManage && person.status === 'Invited' ? (
              <button
                type="button"
                className="link-btn org-person-remove"
                onClick={() => call(
                  'confirmSheet',
                  'Cancel this invite?',
                  `${person.name} will not be able to join with this invite.`,
                  'Cancel invite',
                  () => call('revokeOrganisationInvite', person.id),
                  true
                )}
              >
                Cancel invite
              </button>
            ) : null}
            {canManage && person.status === 'Joined' && person.role !== 'Owner' && (person.role === 'Member' || isOwner) && person.id !== currentUserId ? (
              <button type="button" className="link-btn" disabled={busy} onClick={() => void changeRole(person.id, person.role === 'Admin' ? 'member' : 'admin')}>
                {person.role === 'Admin' ? 'Make member' : 'Make admin'}
              </button>
            ) : null}
            {canManage && person.status === 'Joined' && person.role !== 'Owner' && (person.role !== 'Admin' || isOwner) && person.id !== currentUserId ? (
              <button
                type="button"
                className="link-btn org-person-remove"
                onClick={() => call(
                  'confirmSheet',
                  'Remove this person?',
                  `${person.name} will lose access to this organisation. Their account is not deleted.`,
                  'Remove',
                  () => void remove(person.id),
                  true
                )}
              >
                Remove
              </button>
            ) : null}
          </div>
        ))}
      </div>
      <Spacer />
    </>
  );
}
