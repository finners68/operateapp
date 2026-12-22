import { useState } from 'react';
import { SegmentedControl } from '../../components/segmented-control.js';
import { Icon } from '../../show/ui.jsx';
import { call, fmtMoney, getCats, getIdeaTypes, getMonths, getRoles, getSel, getStore, showTitle } from '../../api/operate.js';
import { clickableProps } from '../../components/clickable.js';

const Spacer=()=> <div className="spacer"/>;
const Field=({label,id,value='',placeholder,type='text',inputMode,children}: Record<string, any>)=><div className="field"><label>{label}</label>{children||<input id={id} type={type} inputMode={inputMode} className="input" defaultValue={value||''} placeholder={placeholder}/>}</div>;
const store=()=>getStore()||{};
const events=()=>store().events||[];
const eventOptions=(_selected?: any)=><><option value="">— Not linked —</option>{events().filter((e: any)=>(e.kind||'show')==='show').map((e: any)=><option key={e.id} value={e.id}>{showTitle(e)} · {[e.city,e.country].filter(Boolean).join(', ')}</option>)}</>;

export function IdeaShowPickerSheet({iid,selectedId}: Record<string, any>){
  const idea=(store().ideas||[]).find((x: any)=>x.id===iid);
  return <><div className="searchbar"><span className="ic"><Icon name="search" size={18}/></span><input id="idea-show-pick-search" placeholder="Search venue or city" onInput={()=>call('debouncedIdeaShowPick')}/></div><Field label="Show"><select id="idea-show-pick-select" className="input" defaultValue={selectedId||idea?.eventId||''}>{eventOptions(selectedId||idea?.eventId)}</select></Field><button className="btn" onClick={()=>call('confirmIdeaShowPick')}>Link show</button><Spacer/></>;
}
export function IdeaTripPickerSheet({iid,trips}: Record<string, any>){
  const list=trips||getSel()?.trips?.()||store().trips||[];
  return <><div className="card flush">{list.filter((t: any)=>!t.archived).map((t: any)=><div {...clickableProps} className="row" key={t.id} onClick={()=>call('doAttachIdea',iid,'trip',t.id)}><div className="ic"><Icon name="bag" size={17}/></div><div className="body"><b>{t.name}</b><span>{getSel()?.tripEvents?.(t.id)?.length||0} shows</span></div><Icon name="chevR" size={15}/></div>)}</div><Spacer/></>;
}
export function IdeaAttachSheet({eid,ideas}: Record<string, any>){
  const list=ideas||(store().ideas||[]).filter((i: any)=>i.eventId!==eid), types=getIdeaTypes()||{};
  return <>{list.length?<div className="card flush" style={{marginBottom:12}}>{list.map((i: any)=>{const t=types[i.type]||types.other||{};return <div {...clickableProps} className="row" key={i.id} onClick={()=>call('doAttachIdea',i.id,'event',eid)}><div className="ic"><Icon name={t.icon||'idea'} size={16}/></div><div className="body"><b>{i.title}</b><span>{t.label||i.type}{i.eventId||i.tripId?' · linked elsewhere':''}</span></div><Icon name="plus" size={15}/></div>})}</div>:<div className="hint" style={{padding:'6px 2px 12px'}}>No other ideas yet.</div>}<button className="btn secondary" onClick={()=>{call('closeSheet');call('sheetIdea')}}><Icon name="plus" size={15}/> New idea</button><Spacer/></>;
}
export function IdeaEditSheet({iid,idea}: Record<string, any>){
  const i=idea||(store().ideas||[]).find((x: any)=>x.id===iid)||{},types=getIdeaTypes()||{};
  return <><div className="field"><label>Idea</label><textarea id="id-title" className="textarea" style={{minHeight:70}} defaultValue={i.title||''} placeholder="What's the concept?"/></div><Field label="Type"><div className="swatches" id="id-type" style={{gap:8,flexWrap:'wrap'}}>{Object.entries(types).map(([k,v]: any)=><button type="button" className={`chip ${(i.type||'reel')===k?'on':''}`} data-v={k} key={k} onClick={(e: any)=>call('chipPick',e.currentTarget)}>{v.label}</button>)}</div></Field><Field label="Priority"><div className="seg" id="id-prio">{[['high','High'],['med','Medium'],['low','Low']].map(([k,l]: any)=><button type="button" data-v={k} className={(i.prio||'med')===k?'on':''} key={k} onClick={(e: any)=>call('segPick',e.currentTarget)}>{l}</button>)}</div></Field><div className="field"><label>Details</label><textarea id="id-note" className="textarea" style={{minHeight:64}} defaultValue={i.note||''} placeholder="Script, references, notes…"/></div><Field label="Link to a show"><div className="searchbar"><span className="ic"><Icon name="search" size={18}/></span><input id="id-event-search" placeholder="Search venue or city" onInput={()=>call('debouncedIdeaEventSelect')}/></div><select id="id-event" className="input" defaultValue={i.eventId||''}>{eventOptions(i.eventId)}</select></Field><button className="btn" id="id-save" onClick={()=>call('saveIdea',iid||'')}>{iid?'Save':'Add idea'}</button><Spacer/></>;
}

export function NoteAddChoiceSheet({folderId}: Record<string, any>){
  return <div className="card flush"><div {...clickableProps} className="row" onClick={()=>{call('closeSheet');call('sheetNote',folderId)}}><div className="ic"><Icon name="note" size={17}/></div><div className="body"><b>Note</b><span>{folderId?'New note in this folder':'New unfiled note'}</span></div><Icon name="chevR" size={15}/></div><div {...clickableProps} className="row" onClick={()=>{call('closeSheet');call('promptCreateNoteFolder')}}><div className="ic"><Icon name="folder" size={17}/></div><div className="body"><b>Folder</b><span>Group notes together</span></div><Icon name="chevR" size={15}/></div></div>;
}
export function NoteMoveFolderSheet({noteId,folders}: Record<string, any>){
  const note: any=(store().notes||[]).find((x: any)=>x.id===noteId)||{}, list=folders||getSel()?.noteFolders?.()||store().noteFolders||[];
  const row=(id: any,name: any,count?: any)=><div {...clickableProps} className="row" key={id||'none'} onClick={()=>{call('closeSheet');call('assignNoteFolder',noteId,id||null)}}><div className="ic"><Icon name={id?'folder':'note'} size={17}/></div><div className="body"><b>{name}</b><span>{id?`${count||0} notes`:'Keep this note unfiled'}</span></div>{note.folderId===id?<span className="tag">Current</span>:<Icon name="chevR" size={15}/>}</div>;
  return <><div className="card flush">{row(null,'No folder')}{list.map((f: any)=>row(f.id,f.name||'Folder',getSel()?.notesInFolder?.(f.id)?.length))}</div><Spacer/><button className="btn secondary" onClick={()=>{call('closeSheet');call('promptNewFolderForNote',noteId)}}><Icon name="folder" size={16}/> New folder…</button></>;
}

export function TripTimelineOptionsSheet({runKey,stepId,step}: Record<string, any>){
  const run=call('runOf',runKey), s=step||(run?(call('runTimeline',run)||[]).find((x: any)=>x.id===stepId):null)||{};
  return <>{s.time||s.sub?<p className="sheet-lede">{[s.time,s.sub].filter(Boolean).join(' · ')}</p>:null}<button className="btn" onClick={()=>{call('closeSheet');call('editTimelineStep',runKey,stepId)}}><Icon name="edit" size={16}/> Edit</button><button className="btn secondary" style={{marginTop:10}} onClick={()=>{call('closeSheet');call('completeRunStep',runKey,stepId)}}><Icon name={s.done?'x':'check'} size={16}/> {s.done?'Mark not done':'Mark done'}</button><Spacer/><button className="btn secondary" onClick={()=>call('closeSheet')}>Cancel</button><Spacer/></>;
}
export function TripEditSheet({tid,trip}: Record<string, any>){
  const t=trip||(store().trips||[]).find((x: any)=>x.id===tid)||{},cats=getCats()||{};
  return <><Field label="Trip name" id="tr-name" value={t.name} placeholder="e.g. Europe Weekend"/><div className="row-2"><Field label="Start" id="tr-start" type="date" value={t.startDate}/><Field label="End" id="tr-end" type="date" value={t.endDate}/></div><Field label="Colour"><div className="swatches" id="tr-cat">{Object.entries(cats).map(([k,v]: any)=><div {...clickableProps} className={`sw${(t.color||'pink')===k?' on':''}`} style={{background:v}} data-cat={k} key={k} onClick={(e: any)=>call('pickCat',e.currentTarget)}/>)}</div></Field>{!tid?<div className="hint" style={{textAlign:'left',padding:'2px 2px 6px'}}>A default packing checklist will be added.</div>:null}<button className="btn" id="tr-save" onClick={()=>call('saveTrip',tid||'')}>{tid?'Save changes':'Create trip'}</button><Spacer/></>;
}

export function CalendarAddLogisticSheet({showId,event,presetKind,presetIcon,lockedMode}: Record<string, any>){
  const e=event||events().find((x: any)=>x.id===showId)||{};
  const [kind,setKind]=useState(presetKind||'travel');
  const [icon,setIcon]=useState(presetIcon||'plane');
  const stay=kind==='stay';
  const locked=!!lockedMode;
  const modes=[['plane','Flight'],['car','Ground'],['ferry','Ferry'],['train','Train'],['bus','Coach'],['walk','Walk'],['cycle','Cycle']];
  const travelCopy={
    plane:{from:'From',to:'To',fromPh:'Departure',toPh:'Arrival',code:'Flight number',codePh:'KL1008'},
    car:{from:'From',to:'To',fromPh:'Pickup',toPh:'Drop-off',code:'',codePh:''},
    ferry:{from:'From port',to:'To port',fromPh:'e.g. Dover',toPh:'e.g. Calais',code:'Sailing / service number',codePh:'e.g. DFDS 809'},
    train:{from:'From station',to:'To station',fromPh:'e.g. Amsterdam Centraal',toPh:'e.g. Brussel-Zuid',code:'Train number',codePh:'e.g. ICE 123'},
    bus:{from:'From',to:'To',fromPh:'Departure stop',toPh:'Arrival stop',code:'Service number',codePh:'e.g. FlixBus 1234'},
    walk:{from:'From',to:'To',fromPh:'Start',toPh:'Finish',code:'',codePh:''},
    cycle:{from:'From',to:'To',fromPh:'Start',toPh:'Finish',code:'',codePh:''}
  }[icon]||{from:'From',to:'To',fromPh:'Departure',toPh:'Arrival',code:'Service number',codePh:''};
  const showCode=!!travelCopy.code;
  const showDriver=!stay && icon==='car';
  const showPlatform=!stay && icon==='train';
  return <>
    {locked?null:<Field label="Type"><div className="seg" id="al-kind">{[['travel','Travel'],['stay','Accommodation']].map(([k,l]: any)=><button type="button" data-v={k} className={kind===k?'on':''} key={k} onClick={(x: any)=>{call('segPick',x.currentTarget);setKind(k);}}>{l}</button>)}</div></Field>}
    <div id="al-travel-fields" style={stay?{display:'none'}:undefined}>
      {locked?null:<Field label="Travel mode"><div className="seg" id="al-icon">{modes.map(([k,l]: any)=><button type="button" data-v={k} className={icon===k?'on':''} key={k} onClick={(x: any)=>{call('segPick',x.currentTarget);setIcon(k);}}>{l}</button>)}</div></Field>}
      {locked?<input type="hidden" id="al-icon-fixed" value={icon}/>:null}
      {locked?<input type="hidden" id="al-kind-fixed" value="travel"/>:null}
      {showCode?<Field label={travelCopy.code} id="al-code" placeholder={travelCopy.codePh}/>:null}
      {showPlatform?<Field label="Platform (optional)" id="al-platform" placeholder="e.g. 5a"/>:null}
      <div className="row-2"><Field label={travelCopy.from} id="al-from" placeholder={travelCopy.fromPh}/><Field label={travelCopy.to} id="al-to" placeholder={travelCopy.toPh}/></div>
      <div className="row-2"><Field label="Departure" id="al-start" type="time"/><Field label="Arrival" id="al-end" type="time"/></div>
      <div id="al-driver-name-wrap" style={{display:showDriver?'':'none'}}>
        <Field label="Driver name" id="al-driver-name" placeholder="e.g. John Smith"/>
        <Field label="Company / operator (optional)" id="al-operator" placeholder="e.g. Parklife Ground Transport"/>
      </div>
    </div>
    <div id="al-stay-fields" style={stay?undefined:{display:'none'}}>
      <Field label="Accommodation name" id="al-place" placeholder="e.g. Hilton"/>
      <Field label="Address" id="al-addr" placeholder="Street, city"/>
      <Field label="Check-in time" id="al-checkin" type="time"/>
    </div>
    <Field label="Date" id="al-date" type="date" value={e.date}/>
    <button className="btn" onClick={()=>call('saveLogisticFor',showId)}>Add</button>
    <Spacer/>
  </>;
}
export function CalendarItemSheet({id,item}: Record<string, any>){
  const e=item||events().find((x: any)=>x.id===id)||{},travel=e.kind==='travel',stay=e.kind==='stay',icons=[['plane','Flight'],['car','Ground'],['ferry','Ferry'],['train','Train'],['bus','Coach'],['walk','Walk'],['cycle','Cycle']];
  return <><Field label="Date" id="it-date" type="date" value={e.date}/>{travel?<><Field label="Travel mode"><div className="seg" id="it-icon">{icons.map(([k,l]: any)=><button type="button" data-v={k} className={(e.icon||'plane')===k?'on':''} key={k} onClick={(x: any)=>call('segPick',x.currentTarget)}>{l}</button>)}</div></Field><Field label="Service number (optional)" id="it-code" value={e.flightNo || e.trainNo || e.ferryNo || e.coachNo} placeholder="KL1008 / train no."/>{(e.icon||'plane')==='car'?<><Field label="Driver name" id="it-driver-name" value={e.driverName} placeholder="John Smith"/><Field label="Company / operator (optional)" id="it-operator" value={e.operator && e.operator!==e.driverName?e.operator:''} placeholder="Parklife Ground Transport"/></>:null}<div className="row-2"><Field label="From" id="it-from" value={e.fromName || e.from} placeholder="Departure"/><Field label="To" id="it-to" value={e.toName || e.to} placeholder="Arrival"/></div><div className="row-2"><Field label="Departure" id="it-start" type="time" value={e.start}/><Field label="Arrival" id="it-end" type="time" value={e.end}/></div>{(e.icon||'plane')==='car'?<><Field label="Driver phone" id="it-phone" type="tel" value={e.phone}/><Field label="WhatsApp (if different)" id="it-wa" type="tel" value={e.whatsapp}/></>:null}</>:null}{stay?<><Field label="Accommodation name" id="it-place" value={e.place} placeholder="Hilton"/><Field label="Address" id="it-addr" value={e.addr} placeholder="Address"/><Field label="Check-in" id="it-info" value={(e.info||'').replace(/^Check-in:\s*/i,'')} placeholder="14:00"/><Field label="Booking reference" id="it-ref" value={e.bookingRef} placeholder="Confirmation number"/></>:null}<button className="btn" onClick={()=>call('saveItem',id)}>Save</button><Spacer/><button className="btn danger" onClick={()=>call('delItem',id)}><Icon name="trash" size={15}/> Delete</button><Spacer/></>;
}

export function CalendarBlockSheet({ id, item, date }: Record<string, any>){
  const e = item || (id ? events().find((x: any) => x.id === id) : null);
  const defDate = e?.date || date || '';
  const timed = !!(e && !e.allDay && (e.start || e.end));
  const [span, setSpan] = useState(timed ? 'time' : 'day');
  return <>
    <p className="sheet-lede">Mark a full day or a time range as unavailable — it appears on the calendar with a block symbol.</p>
    <Field label="Label" id="cb-title" value={e?.title || ''} placeholder="e.g. Day off, Studio, Travel"/>
    <Field label="Date" id="cb-date" type="date" value={defDate}/>
    <div className="field">
      <label>Block</label>
      <SegmentedControl
        fullWidth
        size="md"
        aria-label="Block type"
        value={span}
        onChange={setSpan}
        options={[
          { value: 'day', label: 'Whole day' },
          { value: 'time', label: 'Time range' },
        ]}
      />
      <input type="hidden" id="cb-span-val" value={span} readOnly />
    </div>
    {span === 'time' ? (
      <div className="row-2">
        <Field label="From" id="cb-start" type="time" value={e?.start || ''}/>
        <Field label="Until" id="cb-end" type="time" value={e?.end || ''}/>
      </div>
    ) : null}
    <Field label="Notes (optional)" id="cb-notes" value={e?.info || ''} placeholder="Optional reminder"/>
    <button type="button" className="btn" onClick={() => call('saveCalendarBlock', id || '')}>
      {id ? 'Save block' : 'Add block'}
    </button>
  {id ? (
      <>
        <Spacer/>
        <button type="button" className="btn danger" onClick={() => call('delItem', id)}><Icon name="trash" size={15}/> Remove block</button>
      </>
    ) : null}
    <Spacer/>
  </>;
}

export function CalendarMonthPickSheet({ y, m }: Record<string, any>){
  const MONTHS=getMonths()||[];
  const now=new Date();
  const viewY=Number(y), viewM=Number(m);
  const [year,setYear]=useState(Number.isFinite(viewY)?viewY:now.getFullYear());
  const pick=(mi: any)=>{
    call('closeSheet');
    call('calGoToMonth', year, mi);
  };
  return <>
    <div className="cal-month-pick-head">
      <button type="button" className="cal-nav" aria-label="Previous year" onClick={()=>setYear((v: any)=>v-1)}>
        <Icon name="chevL" size={18}/>
      </button>
      <div className="cal-month-pick-year">{year}</div>
      <button type="button" className="cal-nav" aria-label="Next year" onClick={()=>setYear((v: any)=>v+1)}>
        <Icon name="chevR" size={18}/>
      </button>
    </div>
    <div className="cal-month-pick-grid">
      {MONTHS.map((label: any, i: any)=>{
        const viewing=year===viewY && i===viewM;
        const isNow=year===now.getFullYear() && i===now.getMonth();
        return (
          <button
            type="button"
            key={label}
            className={`cal-month-pick-cell${viewing?' is-viewing':''}${isNow?' is-now':''}`}
            onClick={()=>pick(i)}
          >
            {String(label).slice(0, 3)}
          </button>
        );
      })}
    </div>
    <button type="button" className="btn secondary" onClick={()=>{ call('closeSheet'); call('calToday'); }}>
      This month
    </button>
    <Spacer/>
  </>;
}

export function CalendarUploadSheet(){
  return <>
    <p className="sheet-lede">
      Upload images of your calendar — screenshots from your phone or computer are fine. Add one or more; we’ll read them and add the details.
    </p>
    <label className="btn" style={{ marginTop: 8 }}>
      <Icon name="image" size={18} /> Choose images
      <input
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={(e: any) => call('submitCalendarUpload', e.currentTarget)}
      />
    </label>
    <div className="hint" style={{ textAlign: 'left', padding: '10px 2px 0' }}>
      Screenshots and saved photos are both accepted. You can select several at once.
    </div>
    <Spacer />
  </>;
}

export function BoardingPassSheet({itemId,passId,flightId='',pass}: Record<string, any>){
  const p=pass||call('findPassByRef',itemId,passId,flightId)||{},pk=!!(p.kind==='pkpass'||p.mime==='application/vnd.apple.pkpass'),img=p.kind==='image'&&!pk,args=[itemId,passId,flightId];
  return <>{img&&p.data?<div {...clickableProps} className="thumb" style={{width:'100%',height:180,marginBottom:12}} onClick={()=>call('viewPassImage',...args)}><img src={p.data} alt=""/></div>:<div className="hint" style={{textAlign:'left',padding:'0 2px 12px'}}><Icon name="ticket" size={18}/> {p.name||(pk?'Apple Wallet pass':'Boarding pass')}</div>}{img&&p.data?<button className="btn" onClick={()=>call('viewPassImage',...args)}><Icon name="image" size={16}/> View</button>:null}{pk?<><button className="btn" style={{marginTop:10}} onClick={()=>call('addPassToAppleWallet',...args)}><Icon name="wallet" size={16}/> Add to Apple Wallet</button><div className="hint" style={{textAlign:'left',padding:'8px 2px 0'}}>On iPhone, opening this .pkpass file lets Apple Wallet add it.</div></>:null}<button className="btn secondary" style={{marginTop:10}} onClick={()=>call('downloadPassFile',...args)}><Icon name="file" size={16}/> Download / Open</button>{typeof navigator!=='undefined'&&typeof navigator.share==='function'?<button className="btn secondary" style={{marginTop:10}} onClick={()=>call('sharePassFile',...args)}><Icon name="share" size={16}/> Share</button>:null}{!pk?<div className="hint" style={{textAlign:'left',padding:'12px 2px 0'}}>Photos and PDFs cannot be added to Apple Wallet; Wallet requires a signed .pkpass file from the airline.</div>:null}<Spacer/></>;
}

export function EventMenuSheet({ eid }: Record<string, any>){
  const open = (fnName: any) => () => call('openFromEventMenu', eid, () => call(fnName, eid));
  return (
    <>
      <p className="sheet-lede">Update any part of this show — basics, travel, venue, deal or prep.</p>
      <div className="edit-section-grid">
        <button type="button" className="edit-section-btn" onClick={open('sheetEvent')}><Icon name="edit" size={16}/><span><b>Show basics</b><small>Venue, date, times, status</small></span></button>
        <button type="button" className="edit-section-btn" onClick={open('sheetHotel')}><Icon name="bed" size={16}/><span><b>Accommodation</b><small>Stay & confirmation</small></span></button>
        <button type="button" className="edit-section-btn" onClick={open('sheetShowTravel')}><Icon name="plane" size={16}/><span><b>Travel</b><small>Flights, ground & other legs</small></span></button>
        <button type="button" className="edit-section-btn" onClick={open('sheetAdvance')}><Icon name="file" size={16}/><span><b>Show-day details</b><small>Stage, catering, access</small></span></button>
        <button type="button" className="edit-section-btn" onClick={open('sheetFinance')}><Icon name="coins" size={16}/><span><b>Deal</b><small>Fee, expenses, paid</small></span></button>
        <button type="button" className="edit-section-btn" onClick={open('sheetShowTimeline')}><Icon name="clock" size={16}/><span><b>Day timeline</b><small>Schedule for show day</small></span></button>
        <button type="button" className="edit-section-btn" onClick={open('sheetShowChecklist')}><Icon name="checkList" size={16}/><span><b>Checklist</b><small>Prep tasks</small></span></button>
        <button type="button" className="edit-section-btn" onClick={open('sheetKeyContacts')}><Icon name="users" size={16}/><span><b>Contacts</b><small>Liaison, drivers & key people</small></span></button>
      </div>
      <Spacer />
      <button type="button" className="btn danger" onClick={() => { call('closeSheet', true, { noReturn: true }); if(typeof window !== 'undefined') window.sheetReturnStack = []; call('confirmDeleteEvent', eid); }}>
        <Icon name="trash" size={16} /> Delete show
      </button>
      <Spacer />
    </>
  );
}

export function TripMenuSheet({ tid }: Record<string, any>){
  const trip: any = (store().trips || []).find((t: any) => t.id === tid) || {};
  return (
    <>
      <button type="button" className="btn secondary" onClick={() => { call('closeSheet'); call('sheetTrip', tid); }}>
        <Icon name="edit" size={16} /> Edit trip
      </button>
      <Spacer />
      {trip.archived ? (
        <button type="button" className="btn secondary" onClick={() => { call('closeSheet'); call('unarchiveTrip', tid); }}>
          <Icon name="archive" size={16} /> Unarchive
        </button>
      ) : (
        <button type="button" className="btn secondary" onClick={() => { call('closeSheet'); call('confirmCompleteTrip', tid); }}>
          <Icon name="flag" size={16} /> Complete & archive
        </button>
      )}
      <Spacer />
      <button type="button" className="btn danger" onClick={() => { call('closeSheet'); call('confirmDeleteTrip', tid); }}>
        <Icon name="trash" size={16} /> Delete trip
      </button>
      <Spacer />
    </>
  );
}

export function InvoicePickShowSheet(){
  const evs = events().filter((e: any) => e.finance && e.finance.fee > 0);
  const invoices = store().invoices || [];
  return (
    <>
      <div className="card flush">
        {evs.map((e: any) => {
          const inv = invoices.find((iv: any) => iv.eventId === e.id);
          return (
            <div {...clickableProps}
              key={e.id}
              className="row"
              onClick={() => {
                call('closeSheet');
                if(inv) call('openView', 'invoice', inv.id);
                else call('createInvoiceFromEvent', e.id);
              }}
            >
              <div className="ic" style={{ background: 'var(--blue-soft)', color: 'var(--blue)' }}><Icon name="money" size={17} /></div>
              <div className="body">
                <b>{showTitle(e)}</b>
                <span>{e.city} · {fmtMoney(e.finance.fee, e.finance.currency)}{inv ? ' · invoiced' : ''}</span>
              </div>
              <Icon name="chevR" size={15} />
            </div>
          );
        })}
      </div>
      <Spacer />
    </>
  );
}

export function InvoiceAddLineSheet({ id }: Record<string, any>){
  return (
    <>
      <div className="row-2">
        <div className="field" style={{ flex: 2 }}><label>Description</label><input id="il-label" className="input" placeholder="Travel, extra set…" /></div>
        <Field label="Amount" id="il-amt" type="number" inputMode="decimal" />
      </div>
      <button type="button" className="btn" onClick={() => call('saveInvLine', id)}>Add</button>
      <Spacer />
    </>
  );
}

export function InvoiceMetaSheet({ id, invoice }: Record<string, any>){
  const inv = invoice || (store().invoices || []).find((x: any) => x.id === id) || {};
  return (
    <>
      <Field label="Bill to (client)" id="iv-client" value={inv.client} />
      <div className="field"><label>Client address</label><textarea id="iv-caddr" className="textarea" style={{ minHeight: 60 }} defaultValue={inv.clientAddr || ''} /></div>
      <div className="row-2">
        <Field label="Issue date" id="iv-date" type="date" value={inv.date} />
        <Field label="Terms (days)" id="iv-terms" type="number" value={inv.terms || 14} />
      </div>
      <button type="button" className="btn" onClick={() => call('saveInvoiceMeta', id)}>Save</button>
      <Spacer />
    </>
  );
}

export function BillingDetailsSheet({ invId }: Record<string, any>){
  const s = store().settings || {};
  const b = s.billing || {};
  return (
    <>
      <Field label="Name / business" id="bl-name" value={b.name} placeholder="Your legal / act name" />
      <div className="field"><label>Address</label><textarea id="bl-addr" className="textarea" style={{ minHeight: 70 }} placeholder="Billing address" defaultValue={b.address || ''} /></div>
      <div className="row-2">
        <Field label="VAT / Tax ID" id="bl-tax" value={b.taxId} />
        <Field label="Email" id="bl-email" type="email" value={b.email} />
      </div>
      <Field label="Payment details (IBAN / account)" id="bl-iban" value={b.iban} placeholder="IBAN or bank details" />
      <div className="row-2">
        <Field label="Invoice prefix" id="bl-prefix" value={s.invoicePrefix} />
        <Field label="Default terms (days)" id="bl-terms" type="number" value={s.invoiceTerms || 14} />
      </div>
      <button type="button" className="btn" onClick={() => call('saveBilling', invId || '')}>Save details</button>
      <Spacer />
    </>
  );
}

export function ContactViewSheet({ id, contact }: Record<string, any>){
  const c = contact || (store().contacts || []).find((x: any) => x.id === id) || {};
  const roles = getRoles() || {};
  const col = roles[c.role] || roles.Other || 'var(--accent)';
  const initial = ((c.name || '?').trim()[0] || '?').toUpperCase();
  const shows = call('contactShowLinks', c) || [];
  return (
    <>
      <div style={{ display: 'flex', alignItems: 'center', gap: 13, marginBottom: 16 }}>
        <div style={{ width: 54, height: 54, borderRadius: 16, background: `${col}22`, color: col, display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 600, fontSize: 22 }}>{initial}</div>
        <div>
          <div style={{ fontSize: 19, fontWeight: 600 }}>{c.name}</div>
          <div style={{ color: 'var(--text-2)', fontWeight: 400 }}>
            <span className="tag" style={{ background: `${col}22`, color: col }}>{c.role}</span>
            {c.company ? ` ${c.company}` : ''}
          </div>
        </div>
      </div>
      {shows.length ? (
        <div className="contact-show-group">
          <div className="k">Shows</div>
          {shows.map((s: any) => (
            <button key={s.id} type="button" className="contact-show-link" onClick={() => { call('closeSheet'); call('openView', 'event', s.id); }}>
              <span>{s.title}{s.dateLabel ? ` · ${s.dateLabel}` : ''}</span>
              <Icon name="chevR" size={14} />
            </button>
          ))}
        </div>
      ) : null}
      <div className="act-grid" style={{ gridTemplateColumns: 'repeat(4,1fr)', marginBottom: 16 }}>
        <button type="button" className="act" onClick={() => call('callNumber', c.phone || '')}><div className="ic" style={{ background: 'var(--green-soft)', color: 'var(--green)' }}><Icon name="phone" size={19} /></div><span>Call</span></button>
        <button type="button" className="act" onClick={() => call('whatsapp', c.whatsapp || c.phone || '')}><div className="ic" style={{ background: 'var(--green-soft)', color: 'var(--green)' }}><Icon name="chat" size={19} /></div><span>WhatsApp</span></button>
        <button type="button" className="act" onClick={() => { if(c.email) window.location.href = `mailto:${c.email}`; else call('toast', 'No email', 'x'); }}><div className="ic" style={{ background: 'var(--blue-soft)', color: 'var(--blue)' }}><Icon name="note" size={19} /></div><span>Email</span></button>
        <button type="button" className="act" onClick={() => call('copyText', c.phone || '')}><div className="ic" style={{ background: 'var(--card-2)', color: 'var(--text-2)' }}><Icon name="copy" size={19} /></div><span>Copy</span></button>
      </div>
      {c.phone ? <div {...clickableProps} className="info-line" style={{ border: '1px solid var(--stroke)', borderRadius: 11, marginBottom: 8 }} onClick={() => call('copyText', c.phone)}><div className="ic"><Icon name="phone" size={16} /></div><div className="tx"><div className="k">Phone</div><div className="v">{c.phone}</div></div></div> : null}
      {c.email ? <div {...clickableProps} className="info-line" style={{ border: '1px solid var(--stroke)', borderRadius: 11, marginBottom: 8 }} onClick={() => call('copyText', c.email)}><div className="ic"><Icon name="note" size={16} /></div><div className="tx"><div className="k">Email</div><div className="v">{c.email}</div></div></div> : null}
      {c.notes ? <div className="info-line" style={{ border: '1px solid var(--stroke)', borderRadius: 11, marginBottom: 8 }}><div className="ic"><Icon name="edit" size={16} /></div><div className="tx"><div className="k">Notes</div><div className="v" style={{ fontSize: 14 }}>{c.notes}</div></div></div> : null}
      <Spacer />
      <div className="btn-row">
        <button type="button" className="btn secondary" onClick={() => call('sheetContact', c.id)}><Icon name="edit" size={15} /> Edit</button>
        <button type="button" className="btn danger" style={{ flex: '0 0 auto' }} onClick={() => call('delContact', c.id)}><Icon name="trash" size={15} /></button>
      </div>
      <Spacer />
    </>
  );
}

export function ContactEditSheet({ id, contact }: Record<string, any>){
  const c = contact || (id ? (store().contacts || []).find((x: any) => x.id === id) : null) || {};
  const roles = Object.keys(getRoles() || { Promoter: 1, Other: 1 });
  return (
    <>
      <Field label="Name" id="co-name" value={c.name} placeholder="Full name" />
      <div className="row-2">
        <Field label="Role">
          <select id="co-role" className="input" defaultValue={c.role || 'Promoter'}>
            {roles.map((r: any) => <option key={r} value={r}>{r}</option>)}
          </select>
        </Field>
        <Field label="Company" id="co-company" value={c.company} placeholder="Club / agency" />
      </div>
      <Field label="Phone" id="co-phone" type="tel" value={c.phone} />
      <Field label="WhatsApp (if different)" id="co-wa" type="tel" value={c.whatsapp} />
      <Field label="Email" id="co-email" type="email" value={c.email} />
      <div className="field"><label>Notes</label><textarea id="co-notes" className="textarea" style={{ minHeight: 60 }} defaultValue={c.notes || ''} /></div>
      <button type="button" className="btn" id="co-save" onClick={() => call('saveContact', id || '')}>{id ? 'Save' : 'Add contact'}</button>
      <Spacer />
    </>
  );
}

