import { useState } from 'react';
import { Icon } from '../../show/ui.jsx';
import { ShowListTitle } from '../../show/ShowListTitle.jsx';
import {
  ArtistBasicsControl,
  ContentCaptureControl,
  ShowStatusControl,
  artistDropdownOptions,
  contentCaptureCanonical,
  isArtistAccount,
} from '../../show/showBasicsFields.jsx';
import { call, fmtDate, getCats, getMon, getStore, parseDT, showTitle } from '../../api/operate.js';
import { clickableProps } from '../../components/clickable.js';

const Field=({label,id,value='',placeholder,type='text',children,...rest}: Record<string, any>)=><div className="field"><label>{label}</label>{children||<input id={id} type={type} className="input" defaultValue={value||''} placeholder={placeholder} {...rest}/>}</div>;
const Spacer=()=> <div className="spacer"/>;
const store=()=>getStore()||{};
const itinerary=(id: any)=>(store().itineraries||[]).find((x: any)=>x.id===id)||{};
const shows=()=> (store().events||[]).filter((e: any)=>(e.kind||'show')==='show');

export function ItineraryStartSheet(){
  return <><p className="sheet-lede">First choose what this upload is for — then pick the file.</p><div className="edit-section-grid">
    <button className="edit-section-btn" onClick={()=>call('beginItineraryNewShow')}><Icon name="plus" size={16}/><span><b>New show</b><small>Upload → review basics</small></span></button>
    <button className="edit-section-btn" onClick={()=>call('beginItineraryExistingShow')}><Icon name="music" size={16}/><span><b>Existing show</b><small>Add an itinerary to a show you already have</small></span></button>
  </div><Spacer/></>;
}
export function ItineraryNewShowSheet(){
  return <><p className="sheet-lede">Upload the itinerary. We’ll read the details, then you check the show basics.</p><label className="btn" style={{marginTop:8}}><Icon name="plus" size={18}/> Upload itinerary<input type="file" accept="image/*,application/pdf" multiple hidden onChange={(e: any)=>call('submitItinerary',e.currentTarget,'new')}/></label><Spacer/></>;
}
function ShowPickRow({ show, selected, onPick }: Record<string, any>){
  const cats = getCats() || {};
  const col = cats[show.color] || cats.purple || '#6E35F7';
  const months = getMon() || [];
  const d = parseDT(show.date);
  const place = [show.city, show.country].filter(Boolean).join(', ');
  const detail = [place, fmtDate(show.date)].filter(Boolean).join(' · ');
  const statusTag = show.status && show.status !== 'confirmed'
    ? <span className={`tag ${show.status}`} style={{ marginLeft: 6, verticalAlign: 'middle', fontSize: 10, padding: '2px 7px' }}>{show.status}</span>
    : null;
  return (
    <button type="button" className={`row itn-show-row${selected ? ' is-on' : ''}`} onClick={() => onPick(show.id)}>
      {d ? (
        <div className="ic show-date-ic" style={{ background: `${col}22`, color: col }}>
          <span className="show-date-day">{d.getDate()}</span>
          <span className="show-date-mon">{months[d.getMonth()] || ''}</span>
        </div>
      ) : (
        <div className="ic show-date-ic" style={{ background: `${col}22`, color: col }}>—</div>
      )}
      <div className="body">
        <b><ShowListTitle show={show} statusTag={statusTag} /></b>
        <span>{detail || 'No date'}</span>
      </div>
      <div className="trail">{selected ? <Icon name="check" size={16} /> : null}</div>
    </button>
  );
}
export function ItineraryExistingShowSheet({items}: Record<string, any>){
  const list=items||shows();
  const [picked, setPicked] = useState(list[0]?.id || '');
  if(!list.length) return <><div className="empty" style={{padding:'18px 8px'}}><div className="ic"><Icon name="music" size={26}/></div><b>No shows yet</b><span>Create a show first, or choose New show instead.</span></div><button className="btn secondary" onClick={()=>call('beginItineraryNewShow')}><Icon name="plus" size={16}/> New show from itinerary</button><Spacer/></>;
  return <>
    <p className="sheet-lede">Pick the show, then upload. You’ll review the details before anything is added.</p>
    <div className="field">
      <label>Show</label>
      <input id="itn-pick-show" type="hidden" value={picked} readOnly />
      <div className="card flush itn-show-pick">
        {list.map((s: any) => <ShowPickRow key={s.id} show={s} selected={s.id === picked} onPick={setPicked} />)}
      </div>
    </div>
    <label className="btn" style={{marginTop:8}}><Icon name="plus" size={18}/> Upload itinerary<input type="file" accept="image/*,application/pdf" multiple hidden onChange={(e: any)=>call('submitItinerary',e.currentTarget,'existing')}/></label>
    <Spacer/>
  </>;
}
export function ItinerarySendingSheet({ variant = 'new', phase = 'loading', message, itineraryId }: Record<string, any>){
  if(variant === 'existing' && phase === 'failed'){
    return <>
      <div className="empty" style={{ padding:'28px 10px' }}>
        <div className="ic"><Icon name="x" size={28}/></div>
        <b>Upload failed</b>
        <span>{message || 'Itinerary upload failed. Try another file or try again later.'}</span>
      </div>
      {itineraryId ? (
        <button type="button" className="btn" onClick={() => call('sendExistingItineraryUpload', itineraryId)}>
          <Icon name="checkList" size={15}/> Try again
        </button>
      ) : null}
      <button type="button" className="btn secondary" style={{ marginTop:10 }} onClick={() => call('closeSheet', true, { noReturn:true })}>
        Close
      </button>
      <Spacer/>
    </>;
  }
  if(variant === 'existing'){
    return <>
      <div className="empty" style={{ padding:'28px 10px' }}>
        <div className="ic"><Icon name="loader" size={28}/></div>
        <b>Adding to show…</b>
        <span>Please wait while your itinerary is uploaded and processed.</span>
      </div>
      <Spacer/>
    </>;
  }
  return <><div className="empty" style={{padding:'28px 10px'}}><div className="ic"><Icon name="loader" size={28}/></div><b>Sending your file…</b><span>Reading the itinerary. Waiting for show basics.</span></div><Spacer/></>;
}

export function ItineraryReviewSheet({id,fields}: Record<string, any>){
  const it=itinerary(id),f=fields||it.scanFields||{},settings=store().settings||{};
  const normalDate=call('normalizeScanDate',f.date), normalTime=(v: any)=>call('normalizeScanTime',v)||'';
  const now=new Date(),today=`${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-${String(now.getDate()).padStart(2,'0')}`;
  const venue=f.venue||f.venueName||'';
  const eventName=f.eventName||f.event_name||f.event||f.name||'';
  const date=normalDate||it.date||today,cat=f.color||'purple';
  const color=(getCats()||{})[cat]||'#7c3aed';
  const scanArtist = String(f.artist || settings.artistName || '').trim();
  const [status, setStatus] = useState(f.status || 'confirmed');
  const [artist, setArtist] = useState(
    scanArtist || (isArtistAccount() ? '' : artistDropdownOptions(scanArtist)[0]?.value || ''),
  );
  const [content, setContent] = useState(contentCaptureCanonical(f.content));
  return <>
    <div className="dhero sheet-event-preview" id="ev-preview" style={{borderColor:'var(--stroke)'}}><div className="cat-bar" style={{background:color}}/><div className="sheet-event-tone" style={{fontSize:12,fontWeight:700,textTransform:'uppercase',letterSpacing:'.06em',color}}>New show from itinerary</div><div id="ev-preview-venue" style={{fontSize:20,fontWeight:600,marginTop:4}}>{eventName||venue||'Event name'}</div>{eventName&&venue?<div style={{fontSize:13,opacity:.75,marginTop:2}}>{venue}</div>:null}</div>
    <Field label="Event name" id="itn-rev-event-name" value={eventName} placeholder="e.g. Parklife, Support slot" onInput={()=>call('updateEventPreviewVenue')}/>
    <Field label="Venue name" id="itn-rev-venue" value={venue} placeholder="e.g. Shelter" onInput={()=>call('updateEventPreviewVenue')}/>
    <Field label="Address" id="itn-rev-addr" value={f.venueAddress||f.venueAddr} placeholder="Street and number"/>
    <Field label="Address line 2" id="itn-rev-addr2" value={f.venueAddress2||f.venueAddr2} placeholder="Building, floor, unit (optional)"/>
    <div className="row-2"><Field label="City" id="itn-rev-city" value={f.city} placeholder="Amsterdam"/><Field label="Region" id="itn-rev-region" value={f.venueRegion||f.region} placeholder="North Holland"/></div>
    <div className="row-2"><Field label="Postcode" id="itn-rev-postcode" value={f.venuePostcode||f.postcode} placeholder="1012 AB"/><Field label="Country" id="itn-rev-country" value={f.country} placeholder="Netherlands"/></div>
    <Field label="Date" id="itn-rev-date" type="date" value={date}/>
    <div className="row-2"><Field label="Arrival" id="itn-rev-arr" type="time" value={normalTime(f.arrival)}/><Field label="Set time" id="itn-rev-set" type="time" value={normalTime(f.setTime)||'23:00'}/></div>
    <div className="row-2">
      <Field label="End time" id="itn-rev-end" type="time" value={normalTime(f.endTime)}/>
      <Field label="Artist">
        <ArtistBasicsControl inputId="itn-rev-artist" value={artist} onChange={setArtist} />
      </Field>
    </div>
    <Field label="Status">
      <ShowStatusControl controlId="itn-rev-status" value={status} onChange={setStatus} />
    </Field>
    <Field label="Content To Capture">
      <ContentCaptureControl inputId="itn-rev-content" value={content} onChange={setContent} />
    </Field>
    <div className="field"><label>Internal notes</label><textarea id="itn-rev-notes" className="textarea" defaultValue={f.notes||f.remarks||''} placeholder="Team-only notes"/></div>
    <Field label="Colour"><div className="swatches" id="itn-rev-cat">{Object.entries(getCats()||{}).map(([k,v]: any)=><div {...clickableProps} className={`sw${k===cat?' on':''}`} style={{background:v}} data-cat={k} key={k} onClick={(e: any)=>call('pickCat',e.currentTarget)}/>)}</div></Field>
    <button className="btn" id="itn-rev-save" onClick={()=>call('saveItineraryReview',id)}>Create show</button>
    <button className="btn secondary" style={{marginTop:10}} onClick={()=>call('scanItineraryForReview',id)}><Icon name="checkList" size={15}/> Try again</button>
    <button className="btn danger" style={{marginTop:10}} onClick={()=>call('discardItineraryReview',id)}><Icon name="trash" size={15}/> Discard upload</button><Spacer/>
  </>;
}
function previewValue(label: any, value: any){
  const text = String(value || '').trim();
  if(!text) return '';
  if(label === 'Date' && /^\d{4}-\d{2}-\d{2}/.test(text) && fmtDate) return fmtDate(text.slice(0, 10));
  return text;
}
function fieldPick(f: any, ...keys: any[]){
  for(const key of keys){
    const value = f[key];
    if(value != null && String(value).trim()) return String(value).trim();
  }
  return '';
}
function itineraryPreviewRows(fields: any){
  const f = fields || {};
  const rows = [
    ['Event', fieldPick(f, 'eventName', 'event_name', 'EventName', 'event')],
    ['Venue', fieldPick(f, 'venue', 'venueName', 'venue_name', 'venu')],
    ['City', fieldPick(f, 'city')],
    ['Country', fieldPick(f, 'country')],
    ['Date', fieldPick(f, 'date')],
    ['Set time', fieldPick(f, 'setTime', 'set_time')],
    ['End time', fieldPick(f, 'endTime', 'end_time')],
    ['Arrival', fieldPick(f, 'arrival')],
    ['Hotel', fieldPick(f, 'hotelName', 'hotel_name')],
    ['Address', fieldPick(f, 'hotelAddress', 'venueAddress', 'venueAddr', 'address')],
    ['Driver', fieldPick(f, 'driverName', 'driver_name')],
    ['Soundcheck', fieldPick(f, 'soundcheck')],
  ].map(([label, value]: any) => ({ label, value: previewValue(label, value) })).filter((row: any) => row.value);
  return rows;
}
function itineraryExistingPreviewRows(fields: any){
  const f = fields || {};
  const rows = [
    ['Event', fieldPick(f, 'eventName', 'event_name', 'EventName')],
    ['Artist', fieldPick(f, 'artist')],
    ['Date', fieldPick(f, 'date')],
    ['Set time', fieldPick(f, 'setTime', 'set_time')],
    ['End time', fieldPick(f, 'endTime', 'end_time')],
    ['Venue', fieldPick(f, 'venue', 'venu', 'venueName', 'venue_name')],
    ['Address', fieldPick(f, 'address', 'venueAddress')],
    ['Address line 2', fieldPick(f, 'address2', 'venueAddress2')],
    ['City', fieldPick(f, 'city')],
    ['Region', fieldPick(f, 'region', 'venueRegion')],
    ['Postcode', fieldPick(f, 'postcode', 'venuePostcode')],
    ['Country', fieldPick(f, 'country')],
  ].map(([label, value]: any) => ({ label, value: previewValue(label, value) })).filter((row: any) => row.value);
  return rows;
}
export function ItineraryExistingReviewSheet({id, fields, showName}: Record<string, any>){
  const it = itinerary(id);
  const rows = itineraryExistingPreviewRows(fields || it.scanFields || {});
  const name = showName || 'this show';
  return <>
    <p className="sheet-lede">Does this look correct for <b>{name}</b>? If yes, we’ll add the itinerary and open the show. If not, nothing is added.</p>
    <div className="card flush" style={{marginBottom:14}}>
      {rows.length ? rows.map((row: any) => (
        <div className="home-line" key={row.label}><b>{row.label}</b><span>{row.value}</span></div>
      )) : <div className="home-quiet">No preview details came back from the file. You can still confirm if you trust the upload, or go back and try again.</div>}
    </div>
    <button className="btn" id="itn-exist-confirm" onClick={()=>call('confirmExistingItineraryReview', id)}>Yes, add to show</button>
    <button className="btn secondary" style={{marginTop:10}} onClick={()=>call('rejectExistingItineraryReview', id)}>No, don’t add</button>
    <button className="btn secondary" style={{marginTop:10}} onClick={()=>call('sendExistingItineraryUpload', id)}><Icon name="checkList" size={15}/> Upload again</button>
    <Spacer/>
  </>;
}
export function ItineraryDiscardSheet({id}: Record<string, any>){
  const discard=()=>{
    const s=store(),it=(s.itineraries||[]).find((x: any)=>x.id===id);
    if(it) call('notifyItineraryDecision',it,'cancelled',{reason:'discarded'});
    call('clearItineraryReviewGuards');
    s.itineraries=(s.itineraries||[]).filter((x: any)=>x.id!==id);
    call('persist','user_preferences');
    call('closeSheet',true,{noReturn:true});
    call('renderView');
    call('toast','Upload discarded','trash');
  };
  return <><p style={{fontSize:15,color:'var(--text-2)',lineHeight:1.5,margin:'2px 2px 18px'}}>This cancels the itinerary and stops the upload.</p><button className="btn danger" id="itn-discard-yes" onClick={discard}>Discard</button><Spacer/><button className="btn secondary" onClick={()=>call('sheetItineraryReview',id)}>Keep editing</button></>;
}
export function ItineraryDetailsSheet({id,item}: Record<string, any>){
  const it=item||itinerary(id), list=shows();
  return <><Field label="What is this?" id="itn-src" value={call('itinerarySourceLabel', it.source) || it.source || ''} placeholder="ABOSS itinerary / Google flight status"/><div className="row-2"><Field label="Date" id="itn-date" type="date" value={it.date}/><Field label="Time (optional)" id="itn-time" type="time" value={it.time}/></div><Field label="For which show?"><select id="itn-show" className="input" defaultValue={it.showId||''}><option value="">— Not linked —</option>{list.map((s: any)=><option key={s.id} value={s.id}>{s.venue} · {fmtDate(s.date)}</option>)}</select></Field><div className="field"><label>Notes</label><textarea id="itn-note" className="textarea" defaultValue={it.note||''} placeholder="Anything to flag — gate, hotel, key times…"/></div><div className="field"><label>Screenshots</label><div className="thumb-row">{(it.imgs||[]).map((im: any)=><div {...clickableProps} className="thumb" key={im.id} onClick={()=>call('openItineraryAttachment',id,im.id)}>{im.kind==='image'?<img src={im.data} alt=""/>:<div className="pdf"><Icon name="file" size={26}/><span>{im.name||'PDF'}</span></div>}<div className="del-badge" onClick={(e: any)=>{e.stopPropagation();call('delItinShot',id,im.id)}}><Icon name="x" size={13}/></div></div>)}<label className="thumb thumb-add"><Icon name="plus" size={22}/><span>Add</span><input type="file" accept="image/*,application/pdf" multiple hidden onChange={(e: any)=>call('addItineraryShots',id,e.currentTarget)}/></label></div></div><button className="btn" id="itn-save" onClick={()=>call('saveItinerary',id)}>Save itinerary</button><Spacer/></>;
}
