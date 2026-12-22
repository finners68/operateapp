import { call } from '../api/operate.js';
import { CompactAddRow, Icon } from './ui.jsx';

const CONTACT_GROUPS = [
  { key: 'show', title: 'Show & Venue', hint: 'Venue staff, organisers and other show-day contacts', icon: 'user' as const },
  { key: 'drivers', title: 'Drivers', hint: 'Ground transport for this show', icon: 'car' as const },
  { key: 'hotel', title: 'Hotel', hint: 'Reception and accommodation contacts', icon: 'bed' as const },
] as const;

type ContactPerson = {
  role: string;
  name: string;
  phone: string;
  whatsapp: string;
  notes: string;
  journey?: string;
  kind: 'liaison' | 'contact' | 'driver' | 'hotel';
  id?: string;
  contactId?: string;
  driverIdx?: number;
};

export function buildShowContactsGrouped(show: any): Record<(typeof CONTACT_GROUPS)[number]['key'], ContactPerson[]>{
  const showVenue: ContactPerson[] = [];
  const drivers: ContactPerson[] = [];
  const hotel: ContactPerson[] = [];

  const promoter = show.promoter;
  if(promoter && (promoter.name || promoter.phone || promoter.whatsapp)){
    showVenue.push({
      role: 'Artist liaison',
      name: promoter.name || 'Liaison',
      phone: promoter.phone || '',
      whatsapp: promoter.whatsapp || '',
      notes: promoter.notes || '',
      kind: 'liaison',
      contactId: promoter.id || promoter.contact_id || '',
    });
  }

  (show.contacts || []).forEach((ct: any) => {
    if(String(ct.role || '').toLowerCase() === 'driver') return;
    if(!ct.name && !ct.phone && !ct.whatsapp) return;
    const role = call('showContactRoleLabel', ct.role) || ct.role || 'Contact';
    showVenue.push({
      role,
      name: ct.name || 'Contact',
      phone: ct.phone || '',
      whatsapp: ct.whatsapp || '',
      notes: ct.notes || '',
      kind: 'contact',
      id: ct.id,
      contactId: ct.contactId || ct.contact_id || '',
    });
  });

  const driverList = call('orderedDrivers', show) || [];
  driverList.forEach(({ d, idx }: any) => {
    if(!d) return;
    if(d.noGround && !(d.phone || d.whatsapp) && !d.name) return;
    if(!d.name && !d.phone && !d.whatsapp) return;
    const jl = call('driverJourneyLabel', d) || d.journey || '';
    const journey = [jl, d.time || d.start].filter(Boolean).join(' · ');
    const notes = String(d.notes || d.pickup || '').trim();
    drivers.push({
      role: '',
      name: d.name || 'Driver',
      phone: d.phone || '',
      whatsapp: d.whatsapp || '',
      journey,
      notes,
      kind: 'driver',
      driverIdx: idx,
      contactId: d.id || d.contact_id || '',
    });
  });
  drivers.forEach((row, i) => {
    row.role = `Driver ${i + 1}`;
  });

  const h = show.hotel;
  if(h && (h.name || h.phone || h.whatsapp)){
    const bits: string[] = [];
    if(h.checkin) {
      const fd = call('fmtDate', h.checkin);
      if(fd) bits.push(fd);
    }
    if(show.city) bits.push(show.city);
    hotel.push({
      role: 'Reception',
      name: h.name || 'Hotel',
      phone: h.phone || '',
      whatsapp: h.whatsapp || '',
      notes: bits.join(' · '),
      kind: 'hotel',
    });
  }

  return { show: showVenue, drivers, hotel };
}

function openPerson(show: any, p: ContactPerson){
  if(p.kind === 'liaison') return call('sheetPromoter', show.id);
  if(p.kind === 'driver') return call('sheetDriver', show.id, p.driverIdx);
  if(p.kind === 'hotel') return call('sheetHotel', show.id);
  return call('sheetEventContact', show.id, p.id);
}

export function openReachSheet(p: ContactPerson, intent: 'call' | 'message'){
  const mobile = String(p.phone || '').trim();
  const waRaw = String(p.whatsapp || '').trim();
  if(!mobile && !waRaw) return;
  call('sheetContactReach', {
    name: p.name,
    phone: mobile,
    whatsapp: waRaw || mobile,
    subtitle: p.role,
    intent,
  });
}

function displayNumber(p: ContactPerson){
  const n = String(p.phone || '').trim() || String(p.whatsapp || '').trim();
  return n || '—';
}

function ContactEntry({ show, person: p }: { show: any; person: ContactPerson }){
  const mobile = String(p.phone || '').trim();
  const waRaw = String(p.whatsapp || '').trim();
  const canReach = !!(mobile || waRaw);

  return (
    <div className="show-contacts-entry">
      <button
        type="button"
        className="show-contacts-entry-main"
        onClick={() => openPerson(show, p)}
      >
        <span className="show-contacts-entry-role">{p.role}</span>
        {p.journey ? <span className="show-contacts-entry-journey">{p.journey}</span> : null}
        <span className="show-contacts-entry-name">{p.name}</span>
        <span className="show-contacts-entry-number">{displayNumber(p)}</span>
        {p.notes ? <span className="show-contacts-entry-notes">{p.notes}</span> : null}
      </button>
      {canReach ? (
        <div className="show-contacts-entry-actions">
          <button
            type="button"
            className="chip cta-filter-chip show-contact-card__chip"
            aria-label={`Call ${p.name}`}
            onClick={() => openReachSheet(p, 'call')}
          >
            <Icon name="phone" size={14} /> Phone
          </button>
          <button
            type="button"
            className="chip cta-filter-chip show-contact-card__chip"
            aria-label={`Message ${p.name}`}
            onClick={() => openReachSheet(p, 'message')}
          >
            <Icon name="chat" size={14} /> Message
          </button>
        </div>
      ) : null}
    </div>
  );
}

function ContactBucket({
  title,
  icon,
  people,
  show,
}: {
  title: string;
  icon: 'user' | 'car' | 'bed';
  people: ContactPerson[];
  show: any;
}){
  return (
    <div className="card flush show-contacts-bucket">
      <div className="show-contacts-bucket-head">
        <span className="show-contacts-bucket-ic" aria-hidden="true">
          <Icon name={icon} size={17} />
        </span>
        <div className="show-contacts-bucket-title">{title}</div>
      </div>
      <div className="show-contacts-bucket-body">
        {people.length ? (
          people.map((p, i) => (
            <ContactEntry
              key={p.contactId || p.id || `${p.kind}-${p.role}-${p.name}-${i}`}
              show={show}
              person={p}
            />
          ))
        ) : (
          <p className="show-contacts-bucket-empty">None saved yet.</p>
        )}
      </div>
    </div>
  );
}

export default function ContactsGroup({ show }: Record<string, any>){
  const grouped = buildShowContactsGrouped(show);
  const total = grouped.show.length + grouped.drivers.length + grouped.hotel.length;

  if(!total){
    return (
      <CompactAddRow
        label="Add a key contact"
        onAdd={() => call('sheetKeyContacts', show.id)}
        addLabel="Add"
      />
    );
  }

  return (
    <>
      <div className="show-contacts-grouped">
        {CONTACT_GROUPS.map((cat) => (
          <ContactBucket
            key={cat.key}
            title={cat.title}
            icon={cat.icon}
            people={grouped[cat.key]}
            show={show}
          />
        ))}
      </div>
      <div className="show-contacts-edit-footer">
        <button type="button" className="quiet-add" onClick={() => call('sheetKeyContacts', show.id)}>
          Edit contacts
        </button>
      </div>
    </>
  );
}