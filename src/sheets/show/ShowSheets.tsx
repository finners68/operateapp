import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { HoldToConfirm } from '../../components/hold-to-confirm.js';
import { SegmentedControl } from '../../components/segmented-control.js';
import { ListDropdown } from '../../components/list-dropdown.js';
import { NoteItemsEditor, NoteItemsField } from '../../show/NoteItems.jsx';
import { AddTravelPicker, TravelLegsGroup } from '../../show/Travel.jsx';
import { DayTimelineBody } from '../../show/Prep.jsx';
import { ShowDealForm } from '../../show/DealForm.jsx';
import { ShowReminderForm } from '../../show/ReminderForm.jsx';
import {
  ArtistBasicsControl,
  ContentCaptureControl,
  ShowStatusControl,
  artistDropdownOptions,
  contentCaptureCanonical,
  isArtistAccount,
} from '../../show/showBasicsFields.jsx';
import { Icon } from '../../show/ui.jsx';
import { VenueAddressAutocomplete } from '../../components/venue-address-autocomplete.jsx';
import { AirportSearchField } from '../../components/airport-search-field.jsx';
import { call, enhanceDateTimeFields, getCats, getDaySheetText, getDriverJourneys, getEvent, getPassFileAccept, getStore, parseDT, subscribeStore } from '../../api/operate.js';

import { clickableProps } from '../../components/clickable.js';
const caretToEndOnFocus = (el: HTMLInputElement | HTMLTextAreaElement) => {
  if (el.readOnly || el.disabled) return;
  const len = el.value.length;
  if (!len) return;
  requestAnimationFrame(() => {
    if (document.activeElement !== el) return;
    try {
      if (el.selectionStart === 0 && el.selectionEnd === 0) {
        el.setSelectionRange(len, len);
      }
    } catch (_) { /* ignore */ }
  });
};
const onTextFocus = (e: { currentTarget: HTMLInputElement | HTMLTextAreaElement }, extra?: (ev: any) => void) => {
  caretToEndOnFocus(e.currentTarget);
  extra?.(e);
};
const Field = ({ label, id, value = '', placeholder, type = 'text', className = 'input', children, onFocus, onInput, onChange, uncontrolled = false, ...rest }: Record<string, any>) => {
  const controlled = !uncontrolled && (onInput != null || onChange != null);
  return (
  <div className="field" style={rest.style}>
    {label ? (
      <label
        htmlFor={id}
        onMouseDown={(e: any) => {
          if (!id || e.button !== 0) return;
          const el = document.getElementById(id);
          if (!(el instanceof HTMLInputElement) && !(el instanceof HTMLTextAreaElement)) return;
          e.preventDefault();
          el.focus();
          caretToEndOnFocus(el);
        }}
      >
        {label}
      </label>
    ) : null}
    {children || (
      <input
        id={id}
        type={type}
        className={className}
        {...(controlled ? { value } : { defaultValue: value })}
        placeholder={placeholder}
        onFocus={(e: any) => onTextFocus(e, onFocus)}
        onInput={onInput}
        onChange={onChange}
        {...rest}
      />
    )}
  </div>
  );
};
const TextArea = ({ label, id, value = '', placeholder, style, onFocus, onChange }: Record<string, any>) => (
  <div className="field">
    <label
      htmlFor={id}
      onMouseDown={(e: any) => {
        if (!id || e.button !== 0) return;
        const el = document.getElementById(id);
        if (!(el instanceof HTMLTextAreaElement)) return;
        e.preventDefault();
        el.focus();
        caretToEndOnFocus(el);
      }}
    >
      {label}
    </label>
    <textarea
      id={id}
      className="textarea"
      {...(onChange ? { value } : { defaultValue: value })}
      placeholder={placeholder}
      style={style}
      onFocus={(e: any) => onTextFocus(e, onFocus)}
      onChange={onChange}
    />
  </div>
);
const Spacer = () => <div className="spacer" />;
const picker = (id: any) => call('openInputPicker', id);
function parseIata(v: any){
  const s = String(v ?? '').trim().toUpperCase();
  if(/^[A-Z]{3}$/.test(s)) return s;
  const m = s.match(/\b([A-Z]{3})\b/);
  return m ? m[1] : '';
}
const flipArrangement = (current: string, setArrange: (v: string) => void) => {
  setArrange(current === 'time' ? 'pre' : 'time');
  call('haptic');
};

function DriverArrangeSwap({ mode, timeChild, preChild }: Record<string, any>){
  const atTime = mode === 'time';
  const shellRef = useRef<HTMLDivElement>(null);
  const timeRef = useRef<HTMLDivElement>(null);
  const preRef = useRef<HTMLDivElement>(null);
  const [animReady, setAnimReady] = useState(false);

  const targetHeight = useCallback(() => {
    const pane = atTime ? timeRef.current : preRef.current;
    return pane?.scrollHeight ?? 0;
  }, [atTime]);

  const setShellHeight = useCallback((animate: boolean) => {
    const shell = shellRef.current;
    if (!shell) return;
    const next = targetHeight();
    if (!animate || !animReady) {
      shell.style.height = `${next}px`;
      return;
    }
    const start = shell.getBoundingClientRect().height;
    if (Math.abs(start - next) < 1) {
      shell.style.height = `${next}px`;
      return;
    }
    shell.classList.add('is-resizing');
    shell.style.height = `${start}px`;
    requestAnimationFrame(() => {
      shell.style.height = `${next}px`;
    });
  }, [targetHeight, animReady]);

  useLayoutEffect(() => {
    setShellHeight(false);
    const id = requestAnimationFrame(() => setAnimReady(true));
    return () => cancelAnimationFrame(id);
  }, []);

  useLayoutEffect(() => {
    setShellHeight(animReady);
  }, [atTime, setShellHeight, animReady]);

  useEffect(() => {
    const shell = shellRef.current;
    if (!shell) return;
    const onEnd = (e: TransitionEvent) => {
      if (e.propertyName !== 'height') return;
      shell.classList.remove('is-resizing');
      shell.style.height = `${targetHeight()}px`;
    };
    shell.addEventListener('transitionend', onEnd);
    const ro = typeof ResizeObserver !== 'undefined'
      ? new ResizeObserver(() => {
          if (!shell.classList.contains('is-resizing')) setShellHeight(false);
        })
      : null;
    if (timeRef.current) ro?.observe(timeRef.current);
    if (preRef.current) ro?.observe(preRef.current);
    return () => {
      shell.removeEventListener('transitionend', onEnd);
      ro?.disconnect();
    };
  }, [setShellHeight, targetHeight, atTime]);

  return (
    <div
      ref={shellRef}
      className={`driver-arrange-swap${animReady ? ' is-anim-ready' : ''}`}
      data-mode={atTime ? 'time' : 'pre'}
    >
      <div ref={timeRef} className={`driver-arrange-swap-pane${atTime ? ' is-visible' : ''}`}>{timeChild}</div>
      <div ref={preRef} className={`driver-arrange-swap-pane${!atTime ? ' is-visible' : ''}`}>{preChild}</div>
    </div>
  );
}

const Seg = ({ id, values, selected, onPick, className = '' }: Record<string, any>) => (
  <div className={`seg${className ? ' '+className : ''}`} id={id}>{values.map((v: any) => {
    const [value, label = value] = Array.isArray(v) ? v : [v, `${v[0].toUpperCase()}${v.slice(1)}`];
    return <button type="button" key={value} data-v={value} className={selected === value ? 'on' : ''} onClick={(e: any) => { call('segPick', e.currentTarget); if(onPick) onPick(value); }}>{label}</button>;
  })}</div>
);
const Swatches = ({ id, selected = 'purple', allowDefault = false }: Record<string, any>) => {
  const cats = getCats() || {};
  const hasSelection = selected != null && selected !== '';
  return (
    <div className="swatches" id={id}>
      {allowDefault ? (
        <div {...clickableProps}
          key="__default"
          className={`sw sw-default${!hasSelection ? ' on' : ''}`}
          style={{ background: 'var(--text)' }}
          data-cat=""
          title="Default"
          onClick={(e: any) => call('pickCat', e.currentTarget)}
        />
      ) : null}
      {Object.entries(cats).map(([key, color]: any) =>
        <div {...clickableProps}
          key={key}
          className={`sw${hasSelection && key === selected ? ' on' : ''}`}
          style={{ background: color }}
          data-cat={key}
          onClick={(e: any) => call('pickCat', e.currentTarget)}
        />
      )}
    </div>
  );
};
const eventOf = (props: any) => props.event || getEvent(props.eid || props.id) || {};

function showEventHasAdvancedBasics(e: Record<string, any> | null | undefined) {
  if (!e) return false;
  return Boolean(
    e.arrival || e.endTime
      || (e.status && e.status !== 'confirmed') || e.content || (e.notes && String(e.notes).trim()),
  );
}

export function ShowEventSheet({ eid, event }: Record<string, any>){
  const e = event || (eid ? getEvent(eid) : null);
  const now = new Date();
  const date = e?.date || `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-${String(now.getDate()).padStart(2,'0')}`;
  const cat = e?.color || 'purple';
  const color = (getCats() || {})[cat] || '#7c3aed';
  const initialArtist = e?.artist || (isArtistAccount() ? '' : artistDropdownOptions(e?.artist)[0]?.value || '');
  const initialContent = contentCaptureCanonical(e?.content);
  const [status, setStatus] = useState(e?.status || 'confirmed');
  const [artist, setArtist] = useState(initialArtist);
  const [content, setContent] = useState(initialContent);
  const [advancedOpen, setAdvancedOpen] = useState(() => showEventHasAdvancedBasics(e));
  const refreshPreview = () => {
    call('updateEventPreviewVenue');
    call('updateEventPreviewMeta');
  };
  return <>
    <div className="dhero sheet-event-preview" id="ev-preview" style={{ background:`linear-gradient(155deg,${color}33,var(--card) 65%)`, borderColor:`${color}44` }}>
      <div className="cat-bar" style={{ background:color }} />
      <div className="sheet-event-tone" style={{ fontSize:12,fontWeight:700,textTransform:'uppercase',letterSpacing:'.06em',color }}>{eid?'Edit show':'New show'}</div>
      <div id="ev-preview-venue" style={{fontSize:20,fontWeight:600,marginTop:4}}>{e?.eventName || e?.venue || 'Event name'}</div>
      {e?.eventName && e?.venue ? <div style={{fontSize:13,opacity:.75,marginTop:2}}>{e.venue}</div> : null}
      <div id="ev-preview-meta" style={{ fontSize: 14, opacity: 0.88, marginTop: 8, color: 'var(--text-2)' }}>
        {call('eventPreviewMeta', e) || 'Place and date'}
      </div>
    </div>
    <Field label="Event" id="ev-event-name" uncontrolled value={e?.eventName} placeholder="e.g. Parklife, Support slot" onInput={() => call('updateEventPreviewVenue')} />
    <Field label="Venue" id="ev-venue" uncontrolled value={e?.venue} placeholder="e.g. Shelter" onInput={() => call('updateEventPreviewVenue')} />
    <div className="field picker-field" onClick={() => picker('ev-date')}><label>Date</label><input id="ev-date" type="date" className="input" defaultValue={date} onChange={() => call('updateEventPreviewMeta')} onClick={(x: any)=>{x.stopPropagation();picker('ev-date')}} /></div>
    <div className="field picker-field" onClick={() => picker('ev-set')}><label>Set time</label><input id="ev-set" type="time" className="input" defaultValue={e?.setTime || '23:00'} onClick={(x: any)=>{x.stopPropagation();picker('ev-set')}} /></div>
    <VenueAddressAutocomplete
      inputId="ev-addr"
      defaultValue={e?.venueAddr || ''}
      onUpdated={refreshPreview}
    />
    <Field label="Address line 2" id="ev-addr2" value={e?.venueAddr2} placeholder="Building, floor, unit (optional)" />
    <div className="row-2"><Field label="City" id="ev-city" uncontrolled value={e?.city} placeholder="Amsterdam" onInput={() => call('updateEventPreviewMeta')} /><Field label="Region" id="ev-region" value={e?.venueRegion} placeholder="North Holland" /></div>
    <div className="row-2"><Field label="Postcode" id="ev-postcode" value={e?.venuePostcode} placeholder="1012 AB" /><Field label="Country" id="ev-country" uncontrolled value={e?.country} placeholder="Netherlands" onInput={() => call('updateEventPreviewMeta')} /></div>
    <button
      type="button"
      className="btn secondary sheet-event-advanced-toggle"
      aria-expanded={advancedOpen}
      onClick={() => { setAdvancedOpen((v) => !v); call('haptic'); }}
    >
      <Icon name={advancedOpen ? 'chevUp' : 'chevDown'} size={16} />
      {advancedOpen ? 'Hide advanced details' : 'Advanced details'}
    </button>
    <div className="sheet-event-advanced" id="ev-advanced" hidden={!advancedOpen}>
      <div className="field picker-field" onClick={() => picker('ev-arr')}><label>Arrival</label><input id="ev-arr" type="time" className="input" defaultValue={e?.arrival || ''} onClick={(x: any)=>{x.stopPropagation();picker('ev-arr')}} /></div>
      {eid ? (
        <div className="field picker-field" onClick={() => picker('ev-end')}>
          <label>End time</label>
          <input id="ev-end" type="time" className="input" defaultValue={e?.endTime || ''} onClick={(x: any)=>{x.stopPropagation();picker('ev-end')}} />
        </div>
      ) : null}
      {!isArtistAccount() ? (
        <Field label="Artist">
          <ArtistBasicsControl inputId="ev-artist" value={artist} onChange={setArtist} />
        </Field>
      ) : null}
      {eid && e?.endTime && e?.setTime && e.endTime < e.setTime ? (
        <div className="hint" style={{ textAlign:'left', padding:'0 2px 10px' }}>Ends after midnight — treated as the next morning, still on this show day.</div>
      ) : null}
      <Field label="Status">
        <ShowStatusControl controlId="ev-status" value={status} onChange={setStatus} />
      </Field>
      <Field label="Content To Capture">
        <ContentCaptureControl inputId="ev-content" value={content} onChange={setContent} />
      </Field>
      {eid ? <NoteItemsField label="Internal notes" listId="ev-notes" value={e?.notes} placeholder="Team-only notes" /> : null}
      <Field label="Colour"><Swatches id="ev-cat" selected={cat} /></Field>
    </div>
    {eid ? <button type="button" className="btn secondary" style={{marginBottom:10}} onClick={()=>{call('closeSheet',true,{noReturn:true});call('eventMenu',eid)}}><Icon name="edit" size={16} /> All show sections…</button> : null}
    <button type="button" className="btn" id="ev-save" onClick={()=>call('saveEvent',eid||'')}>{eid?'Save changes':'Add show'}</button><Spacer />
  </>;
}

export function ShowAddTravelSheet({ eid }: Record<string, any>){
  const e = eventOf({ eid });
  if(!e) return <div className="hint">Show not found.</div>;
  return <>
    <p className="sheet-lede">Choose how you are getting there.</p>
    <AddTravelPicker show={e} inSheet />
    <Spacer />
  </>;
}

export function ShowTravelSheet({ eid }: Record<string, any>){
  const e = eventOf({ eid });
  if(!e) return <div className="hint">Show not found.</div>;
  return <>
    <p className="sheet-lede">Flights, ground transport, trains and other legs for this show.</p>
    <TravelLegsGroup show={e} />
    <Spacer />
  </>;
}

function travelLegIcon(mode: any){
  if(mode === 'coach') return 'bus';
  return mode || 'train';
}

function travelLegSpec(mode: any){
  const icon = travelLegIcon(mode);
  const specs = {
    train: {
      lede: 'Add each train in the trip, including changes.',
      from: 'From station',
      to: 'To station',
      fromPh: 'e.g. Amsterdam Centraal',
      toPh: 'e.g. Brussel-Zuid',
      code: 'Train number',
      codePh: 'e.g. ICE 123',
      save: 'Add train',
      showCode: true,
      showPlatform: true,
      showOperator: true,
      showBooking: true
    },
    bus: {
      lede: 'Stops, times and the coach service.',
      from: 'From',
      to: 'To',
      fromPh: 'Departure stop',
      toPh: 'Arrival stop',
      code: 'Service number',
      codePh: 'e.g. FlixBus 1234',
      save: 'Add coach',
      showCode: true,
      showOperator: true,
      showBooking: true
    },
    ferry: {
      lede: 'Ports, times and the sailing.',
      from: 'From port',
      to: 'To port',
      fromPh: 'e.g. Dover',
      toPh: 'e.g. Calais',
      code: 'Sailing / service number',
      codePh: 'e.g. DFDS 809',
      save: 'Add ferry',
      showCode: true,
      showOperator: true,
      showBooking: true
    },
    walk: {
      lede: 'Where you walk, and roughly when.',
      from: 'From',
      to: 'To',
      fromPh: 'Start',
      toPh: 'Finish',
      save: 'Add walk'
    },
    cycle: {
      lede: 'Where you cycle, and roughly when.',
      from: 'From',
      to: 'To',
      fromPh: 'Start',
      toPh: 'Finish',
      save: 'Add cycle'
    }
  };
  return specs[icon] || specs.train;
}

function LogisticsPassThumb({ itemId, pass }: { itemId: string; pass: any }) {
  const canEdit = !!call('passEditable');
  const pk = !!call('isPkPass', pass);
  const isImg = pass.kind === 'image' && !pk;
  const open = (ev: any) => {
    ev.stopPropagation();
    call('openPassByRef', itemId, pass.id);
  };
  const del = (ev: any) => {
    ev.stopPropagation();
    call('delItemPass', itemId, pass.id);
  };
  const label = pk ? (pass.name || 'Wallet pass') : (pass.name || 'Ticket');
  return (
    <div {...clickableProps} className="thumb" onClick={open}>
      {isImg && pass.data ? <img src={pass.data} alt="" /> : (
        <div className="pdf"><Icon name="ticket" size={26} /><span>{label}</span></div>
      )}
      {canEdit ? (
        <div {...clickableProps} className="del-badge" onClick={del}><Icon name="x" size={13} /></div>
      ) : null}
    </div>
  );
}

function TravelLegTickets({ legId }: { legId?: string }) {
  const readPasses = useCallback(() => {
    if (!legId) return [];
    const it = (getStore()?.events || []).find((x: any) => x.id === legId);
    return Array.isArray(it?.passes) ? it.passes : [];
  }, [legId]);
  const [passes, setPasses] = useState(readPasses);
  useEffect(() => {
    setPasses(readPasses());
    return subscribeStore(() => setPasses(readPasses()));
  }, [legId, readPasses]);
  if (!legId) {
    return <div className="hint" style={{ padding: '6px 2px 0' }}>Save the journey first to attach tickets.</div>;
  }
  return (
    <div className="flight-card-tickets" style={{ marginTop: 10 }}>
      {passes.length ? (
        <div className="thumb-row" style={{ marginTop: 8 }}>
          {passes.map((p: any) => <LogisticsPassThumb key={p.id} itemId={legId} pass={p} />)}
        </div>
      ) : null}
      <label className="chip cta-filter-chip fl-pass-chip">
        <Icon name="ticket" size={15} /> Add ticket
        <input
          type="file"
          accept={getPassFileAccept() || 'image/*,application/pdf'}
          hidden
          onChange={(e: any) => call('uploadItemPass', legId, e.currentTarget)}
        />
      </label>
    </div>
  );
}

function TravelLegTimeField({ label, className, defaultValue = '', inputId }: Record<string, any>) {
  const open = (ev: any) => {
    ev.stopPropagation();
    picker(inputId);
  };
  return (
    <div className="field picker-field" onClick={() => picker(inputId)}>
      <label>{label}</label>
      <input
        id={inputId}
        type="time"
        className={`input ${className}`}
        defaultValue={defaultValue}
        readOnly
        onClick={open}
      />
    </div>
  );
}

export function ShowTravelLegSheet({ eid, mode, legId }: Record<string, any>){
  const editPayload = legId ? call('travelRouteGroupForEdit', legId) : null;
  const sheetEid = editPayload?.eid || eid;
  const sheetMode = editPayload?.mode || mode;
  const e = eventOf({ eid: sheetEid });
  const spec = travelLegSpec(sheetMode);
  const icon = travelLegIcon(sheetMode);
  const isTrain = icon === 'train';
  const isEdit = Boolean(legId && editPayload);
  const [legs, setLegs] = useState(() =>
    editPayload?.legs?.length ? editPayload.legs : [{ key: 'leg-1' }]
  );
  const editLegIds = editPayload?.legIds?.join(',') || '';
  const legsRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const root = legsRef.current?.closest('.sheet-body');
    if (root) enhanceDateTimeFields(root);
  }, [legs.length]);

  if(!e || !e.id) return <div className="hint">Show not found.</div>;

  const addChange = () => {
    const rows = document.querySelectorAll('#tl-legs .tl-leg');
    const last = rows[rows.length - 1];
    const toEl = last ? last.querySelector('.tl-to') as HTMLInputElement | null : null;
    const prevTo = toEl ? toEl.value : '';
    setLegs((list: any) => [...list, { key: 'leg-' + Date.now(), from: prevTo }]);
  };
  const removeLeg = (key: any) => setLegs((list: any) => {
    if (list.length <= 1 || list[0]?.key === key) return list;
    return list.filter((l: any) => l.key !== key);
  });

  const legFields = (leg: any, i: any) => {
    const startId = isTrain ? `tl-start-${leg.key}` : 'tl-start';
    const endId = isTrain ? `tl-end-${leg.key}` : 'tl-end';
    return (
      <div className={`tl-leg${isTrain ? ' tl-leg-card' : ''}`} key={leg.key}>
        {isTrain ? (
          <div className="tl-leg-head">
            <span>{legs.length > 1 ? `Train ${i + 1}` : 'Train'}</span>
          </div>
        ) : null}
        <div className="row-2">
          <Field label={spec.from}><input className="input tl-from" defaultValue={leg.from || ''} placeholder={spec.fromPh} /></Field>
          <Field label={spec.to}><input className="input tl-to" defaultValue={leg.to || ''} placeholder={spec.toPh} /></Field>
        </div>
        <div className="row-2">
          <TravelLegTimeField label="Departure" className="tl-start" inputId={startId} defaultValue={leg.start || ''} />
          <TravelLegTimeField label="Arrival" className="tl-end" inputId={endId} defaultValue={leg.end || ''} />
        </div>
        {spec.showCode ? <Field label={spec.code}><input className="input tl-code" defaultValue={leg.code || ''} placeholder={spec.codePh} /></Field> : null}
        {spec.showPlatform ? <Field label="Platform (optional)"><input className="input tl-platform" defaultValue={leg.platform || ''} placeholder="e.g. 5a" /></Field> : null}
        {isTrain && spec.showOperator ? (
          <Field label="Operator (optional)">
            <input className="input tl-operator" defaultValue={leg.operator || ''} placeholder="Company or operator" />
          </Field>
        ) : null}
        {isEdit && leg.id ? <TravelLegTickets legId={leg.id} /> : null}
        {isTrain && i > 0 ? (
          <button type="button" className="btn danger" style={{ marginTop: 10 }} onClick={() => removeLeg(leg.key)}>
            <Icon name="trash" size={16} /> Remove train
          </button>
        ) : null}
      </div>
    );
  };

  const saveLabel = isEdit
    ? (isTrain ? 'Save train journey' : String(spec.save || '').replace(/^Add /, 'Save '))
    : spec.save;
  const sheetLede = isEdit && isTrain
    ? 'Update stations, times and operator for this trip.'
    : spec.lede;
  const legCount = editPayload?.legIds?.length || 0;
  const removeHoldLabel = (() => {
    if (icon === 'train') return legCount > 1 ? 'Hold to remove train journeys' : 'Hold to remove train journey';
    if (icon === 'bus') return 'Hold to remove coach';
    if (icon === 'ferry') return 'Hold to remove ferry';
    if (icon === 'walk') return 'Hold to remove walk';
    if (icon === 'cycle') return 'Hold to remove cycle';
    return 'Hold to remove journey';
  })();

  return <>
    <p className="sheet-lede">{sheetLede}</p>
    <div className="field picker-field" onClick={() => picker('tl-date')}>
      <label>Date</label>
      <input
        id="tl-date"
        type="date"
        className="input"
        defaultValue={editPayload?.date || e.date}
        readOnly
        onClick={(ev: any) => { ev.stopPropagation(); picker('tl-date'); }}
      />
    </div>
    <div id="tl-legs" ref={legsRef}>{isTrain ? legs.map(legFields) : legFields(editPayload?.legs?.[0] || { key: 'leg-1' }, 0)}</div>
    {isTrain ? (
      <button type="button" className="btn secondary" style={{ marginBottom: 12 }} onClick={addChange}>
        <Icon name="plus" size={15} /> Add a change
      </button>
    ) : null}
    {!isTrain && spec.showOperator ? (
      <Field label="Operator (optional)" id="tl-operator" value={editPayload?.legs?.[0]?.operator || ''} placeholder="Company or operator" />
    ) : null}
    {isTrain ? (
      <div className="field">
        <label>Passengers</label>
        <FlightPaxList trainLegId={isEdit ? (editPayload?.legIds?.[0] || '') : ''} initial={editPayload?.passengers || []} />
        <div className="hint" style={{padding:'8px 2px 0'}}>Same train for everyone — each person has their own seat and ticket.</div>
      </div>
    ) : null}
    {isEdit && !isTrain && editPayload?.legs?.[0]?.id ? (
      <TravelLegTickets legId={editPayload.legs[0].id} />
    ) : null}
    {!isEdit ? (
      <div className="hint" style={{ padding: '0 2px 8px' }}>You can add tickets after you save this journey.</div>
    ) : null}
    {spec.showBooking ? (
      <Field label="Booking reference (optional)" id="tl-ref" value={editPayload?.bookingRef || ''} placeholder="Confirmation number" />
    ) : null}
    <TextArea label="Notes (optional)" id="tl-notes" value={editPayload?.notes || ''} placeholder="Anything else for this journey…" style={{ minHeight: 64 }} />
    <button type="button" className="btn" id="tl-save" onClick={() => call('saveTravelLeg', sheetEid, icon, editLegIds)}>{saveLabel}</button>
    {isEdit && legCount ? (
      <div className="fl-remove-flight-hold" style={{ marginTop: 10 }}>
        <HoldToConfirm
          tone="danger"
          size="lg"
          duration={1600}
          resetAfter={0}
          label={removeHoldLabel}
          holdingLabel="Keep holding…"
          doneLabel="Removed"
          icon={<Icon name="trash" size={16} />}
          onConfirm={() => call('removeShowTravelLegs', editLegIds)}
        />
      </div>
    ) : null}
    <Spacer />
  </>;
}
function blankHotelRoom(){
  return { id: call('uid', 'hrm') || `hrm-${Date.now()}`, room: '', bookingRef: '', guests: '' };
}
function hotelRoomsForSheet(h: any){
  const list = Array.isArray(h?.rooms) ? h.rooms.filter((r: any) => r && (r.room || r.bookingRef || r.guests)) : [];
  if(list.length) return list.map((r: any) => ({
    id: r.id || call('uid', 'hrm') || `hrm-${Date.now()}`,
    room: r.room || '',
    bookingRef: r.bookingRef || r.ref || '',
    guests: r.guests || ''
  }));
  const ref = call('hotelBookingRef', h) || h.conf || h.bookingRef || '';
  return [{ id: call('uid', 'hrm') || `hrm-${Date.now()}`, room: h.room || '', bookingRef: ref, guests: '' }];
}
function HotelRoomRow({ room, onRemove, canRemove }: Record<string, any>){
  const id = room.id;
  return (
    <div className="hotel-room-row" data-hotel-room={id}>
      <div className="row-2">
        <Field label="Room" id={`ho-rm-${id}-room`} value={room.room} placeholder="412, Twin, Suite…" />
        <Field label="Booking ref" id={`ho-rm-${id}-ref`} value={room.bookingRef} placeholder="ABC123" />
      </div>
      <div className="row-2" style={{ marginTop: 10 }}>
        <Field label="Guests (optional)" id={`ho-rm-${id}-guests`} value={room.guests} placeholder="Who is in this room" />
        {canRemove ? (
          <button type="button" className="btn secondary" style={{ alignSelf: 'end' }} onClick={() => { onRemove(); call('haptic'); }}>
            <Icon name="trash" size={16} /> Remove room
          </button>
        ) : <span />}
      </div>
    </div>
  );
}
function HotelRoomList({ initial }: Record<string, any>){
  const [rows, setRows] = useState(() => hotelRoomsForSheet(initial));
  const add = () => { setRows((cur: any) => [...cur, blankHotelRoom()]); call('haptic'); };
  const remove = (rid: string) => {
    setRows((cur: any) => {
      const next = cur.filter((r: any) => r.id !== rid);
      return next.length ? next : [blankHotelRoom()];
    });
  };
  return (
    <>
      <p className="sheet-lede">Add a row per room when people have different rooms or booking references.</p>
      <div id="ho-rooms-list" className="hotel-rooms-list">
        {rows.map((r: any, i: number) => (
          <HotelRoomRow key={r.id} room={r} canRemove={rows.length > 1} onRemove={() => remove(r.id)} />
        ))}
      </div>
      <button type="button" className="btn secondary" style={{ marginTop: 10 }} onClick={add}>
        <Icon name="plus" size={16} /> Add room
      </button>
    </>
  );
}
export function ShowHotelSheet(props: any){
  const e=eventOf(props), h=props.hotel || e.hotel || {};
  const conf=call('hotelBookingRef',h) || h.conf || h.bookingRef || '';
  const checkInTime = String(h.checkInTime || h.checkIn || '').trim();
  const checkOutTime = String(h.checkOutTime || h.checkOut || '').trim();
  return <>
    <Field label="Name" id="ho-name" value={h.name} placeholder="Kimpton De Witt" />
    <VenueAddressAutocomplete
      inputId="ho-addr"
      fieldPrefix="ho"
      defaultValue={h.address || ''}
      label="Address"
      placeholder="Search hotel or address on Google…"
    />
    <Field label="Address line 2" id="ho-addr2" value={h.address2} placeholder="Building, floor, unit (optional)" />
    <div className="row-2"><Field label="City" id="ho-city" value={h.city} placeholder={e.city||'Amsterdam'} /><Field label="Region" id="ho-region" value={h.region} placeholder="North Holland" /></div>
    <div className="row-2"><Field label="Postcode" id="ho-post" value={h.postcode} placeholder="1012 AB" /><Field label="Country" id="ho-country" value={h.country||e.country} placeholder="Netherlands" /></div>
    <div className="row-2"><Field label="Phone" id="ho-phone" type="tel" value={h.phone} placeholder="+31 20 123 4567" /><Field label="Email" id="ho-email" type="email" value={h.email} placeholder="reservations@hotel.com" /></div>
    <div className="row-2"><Field label="Check in" id="ho-in" type="date" value={h.checkin||e.date} /><Field label="Check out" id="ho-out" type="date" value={h.checkout} /></div>
    <div className="row-2"><Field label="Check-in time" id="ho-checkin-time" type="time" value={checkInTime} placeholder="15:00" /><Field label="Check-out time" id="ho-checkout-time" type="time" value={checkOutTime} placeholder="11:00" /></div>
    <HotelRoomList initial={h} />
    <Field label="Main booking ref (optional)" id="ho-conf" value={conf} placeholder="Use if everything shares one reference" />
    <NoteItemsField label="Hotel notes" listId="ho-notes" value={h.notes} placeholder="Late checkout, parking, breakfast, etc." />
    <button className="btn" id="ho-save" onClick={()=>call('saveHotel',props.eid||props.id)}>Save</button>
    {e.hotel ? <button className="btn danger" style={{marginTop:10}} onClick={()=>call('removeHotel',props.eid||props.id)}><Icon name="trash" size={16}/> Remove stay</button>:null}<Spacer />
  </>;
}

export function ShowFlightsListSheet({ eid, flights }: Record<string, any>){
  const e=eventOf({eid});
  const raw=flights || (e && e.flights) || [];
  const sorted=call('sortFlightsChrono', raw, e && e.date);
  const list=Array.isArray(sorted)?sorted:raw;
  return <><p className="sheet-lede">Flights already on this show — tap one to edit route, gate and passengers.</p>
    <div className="card flush">{list.map((f: any)=>{
      const from=(f.from||'?').toString().trim().toUpperCase()||'?';
      const to=(f.to||'?').toString().trim().toUpperCase()||'?';
      return <div {...clickableProps} className="row" key={f.id} onClick={()=>call('openFlightFromList',eid,f.id)}>
      <div className="ic"><Icon name="plane" size={18}/></div>
      <div className="body">
        <b>{f.code||'Flight'}</b>
        <span className="flight-route" aria-label={`${from} to ${to}`} style={{marginTop:6}}>
          <span className="flight-route-code">{from}</span>
          <span className="flight-route-rail" aria-hidden="true">
            <span className="flight-route-line"></span>
            <span className="flight-route-icon is-air"><Icon name="planeTop" size={13}/></span>
            <span className="flight-route-line"></span>
          </span>
          <span className="flight-route-code">{to}</span>
        </span>
        {(f.gate||f.terminal)?<span style={{display:'block',marginTop:4}}>{[f.gate?`Gate ${f.gate}`:'', f.terminal?`Term ${f.terminal}`:''].filter(Boolean).join(' · ')}</span>:null}
      </div>
      <Icon name="chevR" size={15}/>
    </div>;
    })}</div>
    <button className="btn secondary" style={{marginTop:14}} onClick={()=>call('openFlightFromList',eid,'__new__')}><Icon name="plus" size={16}/> Add flight</button><Spacer />
  </>;
}

export function ShowContactsListSheet({ eid, contacts }: Record<string, any>){
  const e=eventOf({eid});
  const list=contacts || call('showKeyContactEntries', e) || [];
  return <>
    <p className="sheet-lede">Everyone saved on this show — tap a person to edit, or remove them from here.</p>
    {list.length ? (
      <div className="card flush">{list.map((c: any)=>(
        <div {...clickableProps} className="row" key={c.kind+'-'+c.id} onClick={()=>call('openKeyContactFromList',eid,c.kind,c.id)}>
          <div className="ic"><Icon name="user" size={18}/></div>
          <div className="body">
            <b>{c.role||'Contact'}</b>
            <span>{[c.name, c.phone].filter(Boolean).join(' · ')||'Tap to add details'}</span>
          </div>
          <button
            type="button"
            className="header-btn"
            title="Remove"
            style={{ width: 34, height: 34, flexShrink: 0 }}
            onClick={(ev: any)=>{ ev.stopPropagation(); call('removeKeyContactFromList',eid,c.kind,c.id); }}
          >
            <Icon name="trash" size={15}/>
          </button>
        </div>
      ))}</div>
    ) : (
      <div className="hint" style={{padding:'8px 4px 12px'}}>No key contacts yet — add a liaison, driver, or anyone else you need on the day.</div>
    )}
    <button className="btn secondary" style={{marginTop:14}} onClick={()=>call('openKeyContactFromList',eid,'new')}><Icon name="plus" size={16}/> Add contact</button>
    <Spacer />
  </>;
}

function blankFlightPax(){
  return { id: call('uid','pax') || `pax-${Date.now()}`, name: '', seat: '', booking_reference: '', passes: [] };
}

function FlightPaxList({ eid, fid, initial, trainLegId }: Record<string, any>){
  const savedId = trainLegId || fid;
  const [rows, setRows] = useState(() => (initial?.length ? initial.map((p: any) => ({ ...p })) : [blankFlightPax()]));
  const add = () => {
    setRows((cur: any) => [...cur, blankFlightPax()]);
    call('haptic');
  };
  const remove = (paxId: string) => {
    if(trainLegId && paxId) call('persistTrainPaxRemoval', trainLegId, paxId);
    else if(fid && paxId) call('persistFlightPaxRemoval', eid, fid, paxId);
    setRows((cur: any) => {
      const next = cur.filter((p: any) => p.id !== paxId);
      return next.length ? next : [blankFlightPax()];
    });
    if(!savedId) call('haptic');
  };
  return (
    <>
      <div id="fl-pax-list">
        {rows.map((p: any, i: number) => (
          <PaxRow key={p.id || `pax-row-${i}`} pax={p} eid={eid} fid={fid} trainLegId={trainLegId} onRemove={() => remove(p.id)} />
        ))}
      </div>
      <button type="button" className="btn secondary" style={{ marginTop: 8 }} onClick={add}><Icon name="plus" size={15}/> Add person</button>
    </>
  );
}

function PaxRow({ pax, eid, fid, trainLegId, onRemove }: Record<string, any>){
  const pid=pax.id || call('uid','pax') || `pax-${Math.random()}`;
  const canAttach = !!(trainLegId || fid);
  const ticketLabel = trainLegId ? 'Add ticket' : 'Add boarding pass';
  const saveHint = trainLegId ? 'Save the train first to attach tickets.' : 'Save the flight first to attach boarding passes.';
  return <div className="fl-pax-row" data-pax-id={pid} style={{border:'1px solid var(--stroke)',borderRadius:11,padding:12,marginBottom:8}}>
    <div className="row-2"><Field label="Name"><input className="input fl-pax-name" defaultValue={pax.name||''} placeholder="Passenger name"/></Field><Field label="Seat"><input className="input fl-pax-seat" defaultValue={pax.seat||''} placeholder="4A"/></Field></div>
    <Field label="Booking reference"><input className="input fl-pax-ref" defaultValue={pax.booking_reference||pax.bookingRef||''} placeholder="ABC123"/></Field>
    {canAttach ? (
      <label className="chip cta-filter-chip fl-pass-chip">
        <Icon name="ticket" size={15}/> {ticketLabel}
        <input type="file" accept={getPassFileAccept()||'image/*,application/pdf'} hidden onChange={(e: any)=> trainLegId ? call('uploadTrainPaxPass', trainLegId, e.currentTarget, pid) : call('uploadPass',eid,fid,e.currentTarget,pid)}/>
      </label>
    ) : (
      <div className="hint" style={{padding:'6px 2px 0'}}>{saveHint}</div>
    )}
    <button type="button" className="btn danger" style={{ marginTop: 10 }} onClick={() => onRemove?.()}>
      <Icon name="trash" size={16}/> Remove person
    </button>
  </div>;
}
export function ShowFlightSheet({ eid, fid, flight, passengers }: Record<string, any>){
  const e=eventOf({eid}); const f=flight || (e.flights||[]).find((x: any)=>x.id===fid) || {}; const editing=!!(flight || (e.flights||[]).find((x: any)=>x.id===fid));
  const dep=call('flightParseDep',f.dep,e.date) || {date:e.date||'',time:''};
  const initialPax = passengers || f.passengers || [];
  const fromInit = f.fromCode || parseIata(f.from) || parseIata(f.fromName);
  const toInit = f.toCode || parseIata(f.to) || parseIata(f.toName);
  const [dayOfOpen, setDayOfOpen] = useState(() => Boolean(
    String(f.gate || '').trim() || String(f.fstatus || '').trim() || String(f.delay || '').trim(),
  ));
  return <>
    <Field label="Flight number" id="fl-code" value={f.code} placeholder="KL1008" />
    <div className="row-2">
      <AirportSearchField id="fl-from" label="From" initialCode={fromInit} />
      <AirportSearchField id="fl-to" label="To" initialCode={toInit} />
    </div>
    <Field label="Airline / operator (optional)" id="fl-operator" value={f.operator} placeholder="KLM" />
    <div className="row-2">
      <div className="field picker-field" onClick={() => picker('fl-dep-date')}>
        <label>Date</label>
        <input id="fl-dep-date" type="date" className="input" defaultValue={dep.date||e.date} readOnly onClick={(ev: any) => { ev.stopPropagation(); picker('fl-dep-date'); }}/>
      </div>
      <div className="field picker-field" onClick={() => picker('fl-dep-time')}>
        <label>Departs</label>
        <input id="fl-dep-time" type="time" className="input" defaultValue={dep.time||''} readOnly onClick={(ev: any) => { ev.stopPropagation(); picker('fl-dep-time'); }}/>
      </div>
    </div>
    <Field label="Terminal" id="fl-term" value={f.terminal} placeholder="2" />
    <div className={`sheet-fold${dayOfOpen ? ' open' : ''}`}>
      <button
        type="button"
        className="sheet-fold-head"
        aria-expanded={dayOfOpen}
        onClick={() => {
          setDayOfOpen((v) => !v);
          call('haptic');
        }}
      >
        <span className="sheet-section-k">Day-of flight info</span>
        <span className="fold-chev" aria-hidden="true"><Icon name="chevDown" size={16} /></span>
      </button>
      <div className="sheet-fold-body">
        <div className="row-2">
          <Field label="Gate" id="fl-gate" value={f.gate} placeholder="B12" />
          <Field label="Status" id="fl-status" value={f.fstatus} placeholder="On time / Boarding" />
        </div>
        <Field label="Delay" id="fl-delay" value={f.delay} placeholder="+25 min" />
      </div>
    </div>
    <NoteItemsField label="Journey notes" listId="fl-notes" value={f.notes} placeholder="Connection tips, meeting point, baggage…" />
    <div className="field">
      <label>Passengers</label>
      <FlightPaxList eid={eid} fid={editing ? (f.id || '') : ''} initial={initialPax} />
      <div className="hint" style={{padding:'8px 2px 0'}}>Same flight for everyone — each person has their own seat and boarding pass.</div>
    </div>
    <button type="button" className="btn" id="fl-save" onClick={()=>call('saveFlight',eid,editing?f.id:'')}>Save flight</button>
    {editing ? (
      <div className="fl-remove-flight-hold" style={{ marginTop: 10 }}>
        <HoldToConfirm
          tone="danger"
          size="lg"
          duration={1600}
          resetAfter={0}
          label="Hold to remove flight"
          holdingLabel="Keep holding…"
          doneLabel="Removed"
          icon={<Icon name="trash" size={16} />}
          onConfirm={() => {
            call('delFlight', eid, f.id);
            call('closeSheet');
          }}
        />
      </div>
    ) : null}
    <Spacer />
  </>;
}

export function ShowFlightPassengersSheet({ eid, fid, flight, passengers }: Record<string, any>){
  const e=eventOf({eid});
  const f=flight || (e.flights||[]).find((x: any)=>x.id===fid) || {};
  const initialPax = passengers || f.passengers || [];
  const code=f.code || 'this flight';
  return <>
    <p className="sheet-lede">{code} — names, seats and boarding passes.</p>
    <FlightPaxList eid={eid} fid={f.id || ''} initial={initialPax} />
    <div className="hint" style={{padding:'8px 2px 12px'}}>Same flight for everyone — each person has their own seat and boarding pass.</div>
    <button className="btn" id="fl-pax-save" onClick={()=>call('saveFlightPassengers',eid,f.id)}>Save passengers</button>
    <Spacer />
  </>;
}

export function ShowTrainPassengersSheet({ legId, passengers }: Record<string, any>){
  const initialPax = passengers || [];
  return <>
    <p className="sheet-lede">Names, seats and tickets for this train journey.</p>
    <FlightPaxList trainLegId={legId || ''} initial={initialPax} />
    <div className="hint" style={{padding:'8px 2px 12px'}}>Same train for everyone — each person has their own seat and ticket.</div>
    <button className="btn" id="fl-pax-save" onClick={()=>call('saveTrainPassengers', legId)}>Save passengers</button>
    <Spacer />
  </>;
}

export function ShowContactDriverSheet({ eid, driver }: Record<string, any>){
  const d=driver||eventOf({eid}).driver||{}, phone=d.phone||'', wa=d.whatsapp||phone;
  return <>{d.name?<div className="hint" style={{textAlign:'left',padding:'0 2px 12px'}}>{d.name}{d.pickup?` · ${d.pickup}`:''}</div>:null}
    {phone?<button className="btn" onClick={()=>call('callNumber',phone)}><Icon name="phone" size={17}/> Call</button>:null}
    {wa?<button className="btn secondary" style={{marginTop:10}} onClick={()=>call('whatsapp',wa)}><Icon name="chat" size={17}/> Message on WhatsApp</button>:null}<Spacer /></>;
}
export function ShowTransportListSheet({ eid, drivers }: Record<string, any>){
  const list=drivers || call('orderedDrivers',eventOf({eid})) || [];
  return <><div className="card flush">{list.map((x: any,i: any)=>{
    const d=call('ensureDriverLocations', x.d||x) || (x.d||x);
    const label=call('driverJourneyLabel', d) || d.journey || d.name || 'Transport';
    return <div className="info-line" key={d.id||i}>
      <div className="ic"><Icon name={d.noGround?'car':'user'} size={17}/></div>
      <div className="tx" style={{flex:1}}>
        <div className="k">{label}{d.time?` · ${d.time}`:''}</div>
        <div className="v">{d.noGround?(call('groundArrangeSummary',d)||'Arrange at time'):`${d.name||d.vehicle||'Pre-arranged'}${d.phone?` · ${d.phone}`:''}`}</div>
      </div>
      {d.noGround
        ? <button className="header-btn" onClick={()=>call('openExternal','https://m.uber.com/','uber://')}><Icon name="car" size={16}/></button>
        : <>
            {d.phone?<button className="header-btn" title="Call" onClick={()=>call('callNumber',d.phone)}><Icon name="phone" size={16}/></button>:null}
            {d.whatsapp||d.phone?<button className="header-btn" title="WhatsApp" onClick={()=>call('whatsapp',d.whatsapp||d.phone)}><Icon name="chat" size={16}/></button>:null}
            {d.phone?<button className="header-btn" title="Copy" onClick={()=>call('copyText',d.phone)}><Icon name="copy" size={16}/></button>:null}
          </>}
    </div>;
  })}</div><Spacer /></>;
}
export function ShowContactReachSheet({ name, phone, whatsapp, subtitle, intent }: Record<string, any>){
  const ph = String(phone || '').trim();
  const wa = String(whatsapp || phone || '').trim();
  const mode = intent === 'message' ? 'message' : intent === 'call' ? 'call' : null;
  const showWa = !!wa;
  const showMobile = !!ph || (!mode && !!wa);
  const prompt = mode === 'call'
    ? 'Call using WhatsApp or mobile?'
    : mode === 'message'
      ? 'Message using WhatsApp or mobile?'
      : 'How do you want to reach them?';
  const onWhatsApp = () => call('whatsapp', wa);
  const onMobile = () => {
    if(mode === 'message') call('textNumber', ph);
    else call('callNumber', ph || (!mode ? wa : ph));
  };
  return <>
    {name ? (
      <div className="hint" style={{ textAlign: 'left', padding: '0 2px 12px' }}>
        {name}{subtitle ? ` · ${subtitle}` : ''}
      </div>
    ) : null}
    <div className="hint" style={{ textAlign: 'left', padding: '0 2px 12px', lineHeight: 1.45 }}>
      {prompt}
    </div>
    {showWa ? (
      <button type="button" className="btn" onClick={onWhatsApp}>
        <Icon name="chat" size={17}/> WhatsApp
      </button>
    ) : null}
    {(showMobile || (!mode && ph)) ? (
      <button
        type="button"
        className={showWa ? 'btn secondary' : 'btn'}
        style={{ marginTop: showWa ? 10 : 0 }}
        onClick={onMobile}
      >
        <Icon name="phone" size={17}/> Mobile
      </button>
    ) : null}
    {!showWa && !ph ? (
      <div className="hint" style={{ padding: '8px 4px 12px' }}>No phone number saved for this person.</div>
    ) : null}
    <Spacer />
  </>;
}

export function ShowContactLiaisonSheet({ eid, liaison }: Record<string, any>){
  const p=liaison||eventOf({eid}).promoter||{};
  return <ShowContactReachSheet name={p.name} phone={p.phone} whatsapp={p.whatsapp || p.phone} subtitle="Artist liaison" />;
}

export function ShowReminderSheet(props: Record<string, any>){
  return <><ShowReminderForm {...props} /><Spacer /></>;
}
export function ShowFlightInfoSheet({ id, item }: Record<string, any>){
  const e=item || (getStore()?.events||[]).find((x: any)=>x.id===id) || {}, has=e.flightNo||e.gate||e.terminal||e.fstatus||e.delay;
  return <><Field label="Flight number" id="fi-no" value={e.flightNo} placeholder="KL1008"/><Field label="Terminal (optional)" id="fi-term" value={e.terminal} placeholder="2"/><div className="hint" style={{padding:'6px 2px'}}>Status, gate and delay update automatically when you track the flight.</div><button className="btn" id="fi-save" onClick={()=>call('saveFlightInfo',id)}>Save flight</button>{has?<button className="btn danger" style={{marginTop:10}} onClick={()=>call('clearFlightInfo',id)}><Icon name="trash" size={15}/> Clear flight info</button>:null}<Spacer /></>;
}

function groundVehiclePrefill(d: any){
  if(d.vehicle) return d.vehicle;
  if(d.noGround) return '';
  const gt=String(d.groundType||'').toLowerCase();
  if(gt==='private_car') return 'Private car';
  if(gt==='chauffeur') return 'Chauffeur';
  if(gt==='shuttle') return 'Shuttle';
  if(gt==='minibus') return 'Minibus';
  if(gt==='bus') return 'Bus';
  return '';
}
function groundPreferredKey(d: any){
  if(typeof window!=='undefined' && typeof window.groundPreferredKey==='function'){
    return window.groundPreferredKey(d);
  }
  const stored=String(d.preferredMethod||d.preferred_method||'').toLowerCase();
  if(stored==='uber'||stored==='taxi'||stored==='either') return stored;
  const gt=String(d.groundType||'').toLowerCase();
  if(gt==='uber'||gt==='taxi') return gt;
  return 'either';
}

function uiPlaceKind(kind: any, name: any){
  if(typeof window!=='undefined' && typeof window.v2UiPlaceKind==='function'){
    return window.v2UiPlaceKind(kind, name) || '';
  }
  const k=String(kind||'').toLowerCase();
  if(k==='airport'||k==='hotel'||k==='venue'||k==='custom') return k;
  const t=String(name||'').trim().toLowerCase();
  if(t==='airport'||t==='hotel'||t==='venue') return t;
  if(name) return 'custom';
  return '';
}

export function ShowTransportSheet({ eid, idx, driver, journeys }: Record<string, any>){
  const e=eventOf({eid});
  const list=call('showDrivers',e)||[];
  const raw=driver || (idx!=null?list[idx]:null) || {};
  const d=call('applyGeneralDriverPlaces', Object.assign({}, raw), e) || call('ensureDriverLocations', raw) || raw;
  const [arrange, setArrange]=useState(d.noGround || d.arrangement==='arrange_at_time'?'time':'pre');
  const [pref, setPref]=useState(groundPreferredKey(d));
  const [fromKind, setFromKind]=useState(uiPlaceKind(d.fromKind, d.fromName || d.from));
  const [toKind, setToKind]=useState(uiPlaceKind(d.toKind, d.toName || d.to));
  const [groundType, setGroundType]=useState(d.groundType || '');
  const presets=journeys || getDriverJourneys() || [];
  const kinds=[
    ['airport','Airport'],
    ['hotel','Hotel'],
    ['venue','Venue'],
    ['custom','Custom']
  ];
  const placeOptions = [{ value: '', label: 'Select…' }, ...kinds.map(([k, l]: any) => ({ value: k, label: l }))];
  const groundTypeOptions = [
    ['taxi','Taxi'],
    ['uber','Uber'],
    ['private_car','Private car'],
    ['chauffeur','Chauffeur'],
    ['shuttle','Shuttle'],
    ['minibus','Minibus'],
    ['bus','Bus'],
    ['other','Other'],
  ].map(([k, l]: any) => ({ value: k, label: l }));
  const applyPreset = (j: any) => {
    const p = call('parseDriverJourney', j) || {};
    setFromKind(uiPlaceKind('', p.from));
    setToKind(uiPlaceKind('', p.to));
  };
  const customFrom = fromKind==='custom';
  const customTo = toKind==='custom';
  return <>
    <p className="sheet-lede">Already organised, or sort it when you travel.</p>
    <Field label="Time" id="dr-time" type="time" value={d.time}/>
    <div className="row-2">
      <Field label="From">
        <ListDropdown id="dr-from" value={fromKind} onChange={setFromKind} options={placeOptions} />
      </Field>
      <Field label="To">
        <ListDropdown id="dr-to" value={toKind} onChange={setToKind} options={placeOptions} />
      </Field>
    </div>
    {(customFrom || customTo) ? (
      <>
        {customFrom ? (
          <>
            <Field label="From name" id="dr-from-name" value={fromKind==='custom'?(d.fromName || (!['Airport','Hotel','Venue'].includes(d.from)?d.from:'')) : ''} placeholder="Artist Entrance"/>
            <Field label="From address (optional)" id="dr-from-addr" value={d.fromAddress || ''} placeholder="Street, city…"/>
          </>
        ) : null}
        {customTo ? (
          <>
            <Field label="To name" id="dr-to-name" value={toKind==='custom'?(d.toName || (!['Airport','Hotel','Venue'].includes(d.to)?d.to:'')) : ''} placeholder="Backstage gate"/>
            <Field label="To address (optional)" id="dr-to-addr" value={d.toAddress || ''} placeholder="Street, city…"/>
          </>
        ) : null}
      </>
    ) : null}
  {presets.length ? (
    <div className="chips driver-journey-presets">
      {presets.map((j: any)=>(
        <button type="button" className="chip cta-filter-chip" key={j} onClick={()=>applyPreset(j)}>{j}</button>
      ))}
    </div>
  ) : null}
    <Field label="Arrangement">
      <div
        id="dr-mode"
        className="driver-arrange-seg-wrap"
        role="button"
        tabIndex={0}
        aria-label={arrange === 'time' ? 'Arrange at time — tap to switch' : 'Pre-arranged — tap to switch'}
        onClick={() => flipArrangement(arrange, setArrange)}
        onKeyDown={(e: any) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            flipArrangement(arrange, setArrange);
          }
        }}
      >
        <SegmentedControl
          fullWidth
          size="md"
          theme="dark"
          aria-label="Arrangement"
          value={arrange}
          onChange={() => {}}
          options={[
            { value: 'pre', label: 'Pre-arranged' },
            { value: 'time', label: 'Arrange at time' },
          ]}
        />
        <input type="hidden" id="dr-mode-val" value={arrange} readOnly />
      </div>
    </Field>
    <div className="driver-arrange-fields">
    <DriverArrangeSwap
      mode={arrange}
      timeChild={(
        <Field label="Preferred method (optional)">
          <div id="dr-pref">
            <SegmentedControl
              fullWidth
              size="md"
              theme="dark"
              aria-label="Preferred method"
              value={pref}
              onChange={setPref}
              options={[
                { value: 'uber', label: 'Uber' },
                { value: 'taxi', label: 'Taxi' },
                { value: 'either', label: 'Either' },
              ]}
            />
            <input type="hidden" id="dr-pref-val" value={pref} readOnly />
          </div>
        </Field>
      )}
      preChild={(
        <Field label="Transport type">
          <ListDropdown
            id="dr-ground-type"
            value={groundType}
            onChange={setGroundType}
            options={groundTypeOptions}
          />
        </Field>
      )}
    />
    <DriverArrangeSwap
      mode={arrange}
      timeChild={(
        <NoteItemsField label="Notes (optional)" listId="dr-notes" value={d.notes} placeholder="Meet at Arrivals, etc." />
      )}
      preChild={(
        <>
          <Field label="Transport company (optional)" id="dr-company" value={d.operator || ''} placeholder="Parklife Ground Transport"/>
          <Field label="Driver name" id="dr-name" value={d.name} placeholder="John Smith"/>
          <Field label="Driver phone" id="dr-phone" type="tel" value={d.phone} placeholder="+31 6 12345678"/>
          <Field label="Vehicle details (optional)" id="dr-vehicle" value={groundVehiclePrefill(d)} placeholder="Van, black car, minibus…"/>
          <NoteItemsField label="Notes (optional)" listId="dr-notes" value={d.notes} placeholder="Plate, meeting point, etc." />
        </>
      )}
    />
    </div>
    <button className="btn" id="dr-save" onClick={()=>call('saveDriver',eid,idx??null)}>{idx!=null?'Save ground transport':'Add'}</button>
    {idx != null ? (
      <div className="fl-remove-flight-hold" style={{ marginTop: 10 }}>
        <HoldToConfirm
          tone="danger"
          size="lg"
          duration={1600}
          resetAfter={0}
          label="Hold to remove ground transport"
          holdingLabel="Keep holding…"
          doneLabel="Removed"
          icon={<Icon name="trash" size={16} />}
          onConfirm={() => call('removeDriver', eid, idx)}
        />
      </div>
    ) : null}
    <Spacer />
  </>;
}
export function ShowVenueSheet(props: any){const e=eventOf(props),eid=props.eid||props.id;return <><Field label="Venue name" id="va-venue" value={e.venue} placeholder="Venue name"/><Field label="Address" id="va-addr" value={e.venueAddr} placeholder="Street and number"/><Field label="Address line 2" id="va-addr2" value={e.venueAddr2} placeholder="Building, floor, unit (optional)"/><div className="row-2"><Field label="City" id="va-city" value={e.city} placeholder="Amsterdam"/><Field label="Region" id="va-region" value={e.venueRegion} placeholder="North Holland"/></div><div className="row-2"><Field label="Postcode" id="va-postcode" value={e.venuePostcode} placeholder="1012 AB"/><Field label="Country" id="va-country" value={e.country} placeholder="Netherlands"/></div><button className="btn" id="va-save" onClick={()=>call('saveVenueAddr',eid)}>Save</button><Spacer /></>;}
export function ShowArtistLiaisonSheet(props: any){
  const e=eventOf(props), p=props.liaison||e.promoter||{}, eid=props.eid||props.id;
  return <>
    <Field label="Name" id="pr-name" value={p.name} placeholder="Lena"/>
    <Field label="Phone" id="pr-phone" type="tel" value={p.phone} placeholder="+31 6 99887766"/>
    <Field label="WhatsApp (if different)" id="pr-wa" type="tel" value={p.whatsapp&&p.whatsapp!==p.phone?p.whatsapp:''} placeholder="Same as phone if left blank"/>
    <CardHint>Leave WhatsApp blank to use the phone number for both.</CardHint>
    <TextArea label="Note" id="pr-notes" value={p.notes || ''} placeholder="Gate code, meet at load-in, speaks Dutch…"/>
    <button className="btn" id="pr-save" onClick={()=>call('savePromoter',eid)}>Save contact</button>
    {e.promoter?<button className="btn danger" style={{marginTop:10}} onClick={()=>call('removePromoter',eid)}><Icon name="trash" size={16}/> Remove contact</button>:null}
    <Spacer />
  </>;
}
function CardHint({ children }: Record<string, any>){
  return <div className="hint" style={{ padding: '2px 2px 8px' }}>{children}</div>;
}

type RoRow = { id?: string; time?: string; label?: string; title?: string };

function advanceFormSeed(a: any){
  const access = call('parseAdvanceAccess', a.access || '') || { time: '', via: '' };
  const wifi = call('parseAdvanceWifi', a) || { name: '', pass: '' };
  const sched: RoRow[] = a.schedule?.length
    ? a.schedule.map((s: RoRow) => ({
        ...s,
        time: call('parseAdvanceTime', s.time || '') || String(s.time || '').trim().slice(0, 5),
        label: s.label || s.title || '',
      }))
    : [{ time: '', label: '' }];
  return {
    stage: a.stage || '',
    schedule: sched,
    accessTime: access.time || '',
    accessVia: access.via || '',
    soundcheck: call('parseAdvanceTime', a.soundcheck || '') || '',
    curfew: call('parseAdvanceTime', a.curfew || '') || '',
    dressingRoom: a.dressingRoom || '',
    guestlist: a.guestlist || '',
    catering: a.catering || '',
    parking: a.parking || '',
    wifiName: wifi.name || '',
    wifiPassword: wifi.pass || '',
    navAddr: a.navAddr || '',
    navAddr2: a.navAddr2 || '',
    navCity: a.navCity || '',
    navRegion: a.navRegion || '',
    navPostcode: a.navPostcode || '',
    navCountry: a.navCountry || '',
    remarks: a.remarks || '',
  };
}

export function ShowDayDetailsSheet(props: any){
  const e = eventOf(props);
  const eid = props.eid || props.id;
  const a = props.advance || e.advance || {};
  const section = props.section === 'arrival' || props.section === 'backstage' ? props.section : 'all';
  const showArrival = section === 'arrival' || section === 'all';
  const showBackstage = section === 'backstage' || section === 'all';
  const [form, setForm] = useState(() => advanceFormSeed(a));
  const sheetRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const root = sheetRef.current?.closest('.sheet-body');
    if (root) enhanceDateTimeFields(root);
  }, [form.schedule.length, section]);

  const setKey = (key: string, value: string) => setForm((f: any) => ({ ...f, [key]: value }));

  const setScheduleRow = (i: number, patch: Partial<RoRow>) => {
    setForm((f: any) => {
      const schedule = f.schedule.map((row: RoRow, idx: number) => (idx === i ? { ...row, ...patch } : row));
      return { ...f, schedule };
    });
  };

  const addScheduleRow = () => setForm((f: any) => ({ ...f, schedule: [...f.schedule, { time: '', label: '' }] }));

  const removeScheduleRow = (i: number) => {
    setForm((f: any) => {
      const schedule = f.schedule.filter((_: RoRow, idx: number) => idx !== i);
      return { ...f, schedule: schedule.length ? schedule : [{ time: '', label: '' }] };
    });
  };

  const save = () => call('saveAdvanceFromPayload', eid, form);

  const arrivalFields = <>
    <Field label="Stage / area" id="ad-stage" value={form.stage} placeholder="Temple stage" onInput={(ev: any) => setKey('stage', ev.target.value)} />
    <div className="field">
      <label>Running order</label>
      <div id="ad-ro" className="advance-ro-list">
        {form.schedule.map((s: RoRow, i: number) => (
          <div className="row-2 ro-edit advance-ro-row" key={s.id || `ro-${i}`} data-id={s.id || ''}>
            <Field
              label="Time"
              id={`ad-ro-t-${i}`}
              type="time"
              className="input ro-t"
              value={s.time || ''}
              onInput={(ev: any) => setScheduleRow(i, { time: ev.target.value })}
              style={{ flex: '0 0 34%' }}
            />
            <Field label="Item">
              <input
                className="input ro-l"
                value={s.label || s.title || ''}
                placeholder="Soundcheck / Set / Curfew"
                onChange={(ev: any) => setScheduleRow(i, { label: ev.target.value })}
              />
            </Field>
            <button type="button" className="del advance-ro-remove" aria-label="Remove running order item" onClick={() => removeScheduleRow(i)}>
              <Icon name="x" size={16} />
            </button>
          </div>
        ))}
      </div>
      <button type="button" className="btn secondary" style={{ padding: 9, marginTop: 6 }} onClick={addScheduleRow}>
        <Icon name="plus" size={14} /> Add time
      </button>
    </div>
    <Field label="Navigation address" id="ad-nav-addr" value={form.navAddr} placeholder="Street and number" onInput={(ev: any) => setKey('navAddr', ev.target.value)} />
    <Field label="Address line 2" id="ad-nav-addr2" value={form.navAddr2} placeholder="Building, gate, unit (optional)" onInput={(ev: any) => setKey('navAddr2', ev.target.value)} />
    <div className="row-2">
      <Field label="City" id="ad-nav-city" value={form.navCity} placeholder="Amsterdam" onInput={(ev: any) => setKey('navCity', ev.target.value)} />
      <Field label="Region" id="ad-nav-region" value={form.navRegion} placeholder="North Holland" onInput={(ev: any) => setKey('navRegion', ev.target.value)} />
    </div>
    <div className="row-2">
      <Field label="Postcode" id="ad-nav-postcode" value={form.navPostcode} placeholder="1012 AB" onInput={(ev: any) => setKey('navPostcode', ev.target.value)} />
      <Field label="Country" id="ad-nav-country" value={form.navCountry} placeholder="Netherlands" onInput={(ev: any) => setKey('navCountry', ev.target.value)} />
    </div>
    <div className="field">
      <label>Access / arrival</label>
      <div className="advance-access-row">
        <Field
          label="Time"
          id="ad-access-time"
          type="time"
          className="input"
          value={form.accessTime}
          onInput={(ev: any) => setKey('accessTime', ev.target.value)}
        />
        <span className="advance-via-sep" aria-hidden="true">via</span>
        <Field label="Through">
          <input className="input" id="ad-access-via" value={form.accessVia} placeholder="Gate C, artist entrance…" onChange={(ev: any) => setKey('accessVia', ev.target.value)} />
        </Field>
      </div>
    </div>
    <Field label="Parking" id="ad-park" value={form.parking} placeholder="Artist lot P2" onInput={(ev: any) => setKey('parking', ev.target.value)} />
    <div className="row-2">
      <Field label="Sound check" id="ad-sc" type="time" value={form.soundcheck} onInput={(ev: any) => setKey('soundcheck', ev.target.value)} />
      <Field label="Curfew" id="ad-curfew" type="time" value={form.curfew} onInput={(ev: any) => setKey('curfew', ev.target.value)} />
    </div>
  </>;

  const backstageFields = <>
    <Field label="Dressing room" id="ad-dr" value={form.dressingRoom} placeholder="Cabin 4, shared" onInput={(ev: any) => setKey('dressingRoom', ev.target.value)} />
    <Field label="Guest list" id="ad-gl" value={form.guestlist} placeholder="+4, email by Thu" onInput={(ev: any) => setKey('guestlist', ev.target.value)} />
    <Field label="Catering / rider" id="ad-cat" value={form.catering} placeholder="Backstage catering, rider in DR" onInput={(ev: any) => setKey('catering', ev.target.value)} />
    <div className="field">
      <label>Wi‑Fi</label>
      <div className="row-2" style={{ marginTop: 6 }}>
        <Field label="Network name" id="ad-wifi-name" value={form.wifiName} placeholder="SSID" onInput={(ev: any) => setKey('wifiName', ev.target.value)} />
        <Field label="Password" id="ad-wifi-pass" value={form.wifiPassword} placeholder="Password" onInput={(ev: any) => setKey('wifiPassword', ev.target.value)} />
      </div>
    </div>
    <TextArea label="Remarks" id="ad-rem" value={form.remarks} placeholder="Anything else from the advance sheet…" onChange={(ev: any) => setKey('remarks', ev.target.value)} />
  </>;

  return <div ref={sheetRef}>
    {showArrival ? arrivalFields : null}
    {showArrival && showBackstage ? <div style={{ height: 8 }} aria-hidden="true" /> : null}
    {showBackstage ? backstageFields : null}
    <button className="btn" id="ad-save" type="button" onClick={save}>Save details</button>
    <Spacer />
  </div>;
}
const CONTACT_ROLE_OPTIONS = [
  { value: '', label: 'Select role…' },
  { value: 'artist_liaison', label: 'Artist Liaison' },
  { value: 'promoter', label: 'Promoter' },
  { value: 'production', label: 'Production' },
  { value: 'venue_manager', label: 'Venue Manager' },
  { value: 'driver', label: 'Driver' },
  { value: 'emergency', label: 'Emergency' },
  { value: '__other__', label: 'Other' },
];

export function ShowContactSheet({ eid, cid, contact }: Record<string, any>){
  const e = eventOf({ eid });
  const c = contact || (e.contacts || []).find((x: any) => x.id === cid) || {};
  const known = CONTACT_ROLE_OPTIONS.some((x) => x.value && x.value === c.role);
  const initialRole = known ? c.role : (c.role ? '__other__' : '');
  const [role, setRole] = useState(initialRole);
  return <>
    <Field label="Name" id="ct-name" value={c.name} placeholder="Alex"/>
    <Field label="Role">
      <ListDropdown
        id="ct-role"
        value={role}
        onChange={setRole}
        options={CONTACT_ROLE_OPTIONS}
        placeholder="Select role…"
      />
    </Field>
    {role === '__other__' ? (
      <div className="field" id="ct-role-other-wrap">
        <label>Custom role</label>
        <input id="ct-role-other" className="input" defaultValue={known ? '' : c.role || ''} placeholder="e.g. Stage manager"/>
      </div>
    ) : null}
    <Field label="Phone" id="ct-phone" type="tel" value={c.phone} placeholder="+44 7…"/>
    <Field label="WhatsApp (if different)" id="ct-wa" type="tel" value={c.whatsapp} placeholder="Same as phone if left blank"/>
    <TextArea label="Note" id="ct-notes" value={c.notes || ''} placeholder="Anything to remember about this person on show day…"/>
    <button className="btn" id="ct-save" onClick={() => call('saveEventContact', eid, cid || '')}>Save contact</button>
    {cid ? <button className="btn danger" style={{ marginTop: 10 }} onClick={() => call('delEventContact', eid, cid)}><Icon name="trash" size={16}/> Remove</button> : null}
    <Spacer />
  </>;
}
export function ShowChecklistSheet({eid,items}: Record<string, any>){const list=items||eventOf({eid}).checklist||[];return <>{list.length?<div className="card flush show-prep-checklist">{list.map((i: any)=><div className={`check show-prep-check${i.done?' done':''}`} data-id={i.id} key={i.id}><div {...clickableProps} className="box" onClick={()=>call('toggleEventCheck',eid,i.id)}><Icon name="check" size={15}/></div><div {...clickableProps} className="lbl" onClick={()=>call('toggleEventCheck',eid,i.id)}>{i.label}</div><button className="del" onClick={()=>call('delEventCheck',eid,i.id)}><Icon name="x" size={16}/></button></div>)}</div>:<div className="hint" style={{padding:'8px 4px 12px'}}>No items yet — add what you need to prep.</div>}<Field label="New item" id="ck-new" placeholder="e.g. Track ID list"/><button className="btn" onClick={()=>call('addEventCheckFromSheet',eid)}><Icon name="plus" size={16}/> Add item</button><Spacer /></>;}
export function ShowNotesSheet({ eid }: Record<string, any>){
  const e = eventOf({ eid });
  return (
    <>
      <p className="sheet-lede">Team-only notes for this show. Saved as you type.</p>
      <NoteItemsEditor
        listId={`show-notes-sheet-${eid}`}
        value={e?.notes}
        placeholder="Anything to remember about this show…"
        onCommit={(items: any) => call('saveEventNotes', eid, items)}
      />
      <Spacer />
    </>
  );
}
export function ShowTimelineSheet({eid}: Record<string, any>){
  const e=eventOf({eid});
  return <>
    <p className="sheet-lede">Full itinerary. Tap a row for details. Tick the circle when a step is done.</p>
    <DayTimelineBody show={e} />
    <button className="btn secondary" style={{marginTop:12}} onClick={()=>call('sheetShowTimelineStep',eid)}><Icon name="plus" size={16}/> Add custom step</button>
    <Spacer />
  </>;
}
export function ShowTimelineStepSheet({eid,sid,step}: Record<string, any>){const e=eventOf({eid}),s=step||(e.timeline||[]).find((x: any)=>x.id===sid)||{};return <><div className="row-2"><Field label="Time" id="est-time" type="time" value={s.time}/><Field label="What" id="est-title" value={s.title} placeholder="Soundcheck"/></div><Field label="Detail (optional)" id="est-sub" value={s.sub} placeholder="Venue, note…"/><button className="btn" id="est-save" onClick={()=>call('saveShowTimelineStep',eid,sid||'')}>{sid?'Save step':'Add step'}</button>{sid?<button className="btn danger" style={{marginTop:10}} onClick={()=>call('delShowTimelineStep',eid,sid)}><Icon name="trash" size={16}/> Remove</button>:null}<Spacer /></>;}
export function ShowTimelineAddSheet({tid}: Record<string, any>){return <><div className="row-2"><Field label="Time" id="ts-time" type="time"/><Field label="What" id="ts-title" placeholder="Soundcheck"/></div><Field label="Detail (optional)" id="ts-sub" placeholder="Venue, note…"/><button className="btn" id="ts-save" onClick={()=>call('saveTimelineStep',tid)}>Add step</button><Spacer /></>;}
export function ShowEmergencySheet({tid}: Record<string, any>){return <><Field label="Name" id="em-name" placeholder="Manager — Alex"/><Field label="Phone" id="em-phone" type="tel" placeholder="+44 7700 900123"/><button className="btn" id="em-save" onClick={()=>call('saveEmergency',tid)}>Add contact</button><Spacer /></>;}
export function ShowDealSheet({ eid }: Record<string, any>){
  return <><ShowDealForm eid={eid} /><Spacer /></>;
}
export function ShowExpenseSheet({eid}: Record<string, any>){return <><div className="row-2"><Field label="What" id="ex-label" placeholder="Flights, accommodation, gear…"/><Field label="Amount" id="ex-amt" type="number" inputMode="decimal" placeholder="220"/></div><button className="btn" onClick={()=>call('saveExpense',eid)}>Add expense</button><Spacer /></>;}
export function ShowDaySheet({eid,text,share=true}: Record<string, any>){const value=text ?? getDaySheetText() ?? '';return <><div className="card" style={{whiteSpace:'pre-wrap',fontSize:13.5,lineHeight:1.55,fontFamily:'ui-monospace,Menlo,monospace',color:'var(--text-2)',maxHeight:'52dvh',overflow:'auto'}}>{value}</div><Spacer/><div style={{display:'flex',gap:9}}><button className="btn" style={{flex:1}} onClick={()=>{call('copyText',value);call('closeSheet')}}><Icon name="copy" size={16}/> Copy</button>{share&&typeof navigator!=='undefined'&&typeof navigator.share==='function'?<button className="btn secondary" style={{flex:1}} onClick={()=>call('daySheetShare')}><Icon name="share" size={16}/> Share</button>:null}</div>{eid?<button className="btn secondary" style={{marginTop:9}} onClick={()=>call('printDaySheet',eid)}><Icon name="file" size={16}/> Print / Save as PDF</button>:null}<Spacer /></>;}
