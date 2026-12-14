import { call, getEvent } from '../api/operate.js';
import { Icon } from './ui.jsx';

function RemField({ label, id, value = '', placeholder, type = 'text' }: Record<string, any>){
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input className="input" id={id} type={type} defaultValue={value} placeholder={placeholder} />
    </div>
  );
}

/** Reminder picker — sheet or inline on the show page (inline keeps the page open). */
export function ShowReminderForm({
  eid,
  existing,
  options = [],
  morningAt,
  warning,
  inline = false,
}: Record<string, any>){
  const e: any = getEvent(eid) || {};
  const now = Date.now();
  const current = existing || call('reminderFor', eid) || null;
  const base = call('setStartMs', e.date, e.setTime);
  const generated =
    base == null
      ? []
      : (
          [
            [0, 'At set time'],
            [30, '30 min before set'],
            [60, '1 hour before set'],
            [120, '2 hours before set'],
            [180, '3 hours before set'],
          ] as const
        )
          .map(([mins, label]) => ({ at: base - (mins as number) * 60000, label }))
          .filter((o) => o.at > now);
  const morning = morningAt || call('parseDT', e.date, '09:00')?.getTime?.();
  const keep = inline || undefined;
  const opts = options.length ? options : generated;

  return (
    <div className={inline ? 'show-prep-reminder-form' : undefined}>
      {current ? (
        <div className="hint" style={{ padding: '0 2px 12px' }}>
          A reminder is already set for this show. Pick a new time to replace it, or remove it below.
        </div>
      ) : null}
      <RemField
        label="What to remind you of"
        id="rem-note"
        value={current?.label}
        placeholder="e.g. Bring your USB · check monitors"
      />
      {opts.map((o: any, i: number) => (
        <button
          key={i}
          type="button"
          className="btn secondary"
          style={{ marginBottom: 8 }}
          onClick={() => call('setShowReminder', eid, o.at, o.label, keep)}
        >
          <Icon name="reminder" size={15} /> {o.label}
        </button>
      ))}
      {morning > now ? (
        <button
          type="button"
          className="btn secondary"
          style={{ marginBottom: 8 }}
          onClick={() => call('setShowReminder', eid, morning, 'Morning of show', keep)}
        >
          <Icon name="reminder" size={15} /> On the morning · 9am
        </button>
      ) : null}
      <RemField label="Custom time" id="rem-when" type="datetime-local" />
      <button type="button" className="btn" onClick={() => call('setShowReminderCustom', eid, keep)}>
        Set custom reminder
      </button>
      {current ? (
        <button
          type="button"
          className="btn danger"
          style={{ marginTop: 10 }}
          onClick={() => call('clearShowReminder', eid, keep)}
        >
          <Icon name="trash" size={16} /> Remove reminder
        </button>
      ) : null}
      {warning ? (
        <div className="hint" style={{ padding: '12px 2px 0', lineHeight: 1.4 }}>
          {warning}
        </div>
      ) : null}
    </div>
  );
}