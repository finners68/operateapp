import { useCallback, useRef, useState } from 'react';
import { call, getIdeaTypes, getStore } from '../api/operate.js';
import { contentCaptureCanonical } from './showBasicsFields.jsx';
import { Subsection, PrepBlock, EmptyTap, Icon, useStoreRevision } from './ui.jsx';
import { NoteItemsEditor } from './NoteItems.jsx';
import { LiveTimelineStepRow, TimelineDayRow } from './timelineShared.jsx';
import { openTimelineStep } from './openTimelineStep.js';

import { clickableProps } from '../components/clickable.js';
function groupedTimelineDays(show: any, tl: any){
  const grouped = call('groupShowTimelineByDay', show, tl);
  if(grouped && grouped.groups && grouped.groups.length) return grouped;
  return { multi: false, groups: [{ date: show.date || '', label: '', today: false, steps: tl }] };
}

function previewRows(show: any, tl: any){
  const { groups } = groupedTimelineDays(show, tl);
  const rows: any[] = [];
  groups.forEach((g: any, i: any) => {
    const steps = g.steps || [];
    if(!steps.length) return;
    if(g.label){
      rows.push({ type: 'day', key: 'day-' + (g.date || i), label: g.label, today: !!g.today });
    }
    steps.forEach((s: any) => rows.push({ type: 'step', key: s.id, step: s }));
  });
  return rows;
}

/** Show overview timeline rows — shared by show page, edit panel, and timeline sheet. */
export function DayTimelineBody({ show, empty, steps }: Record<string, any>){
  useStoreRevision();
  const tl = steps || call('showDayTimeline', show) || show.timeline || [];
  const rows = tl.length ? previewRows(show, tl) : [];
  const openEdit = () => call('sheetShowTimeline', show.id);
  if(!tl.length){
    return empty ?? (
      <EmptyTap
        icon="clock"
        title="No schedule yet"
        sub="Add show details — this overview fills in automatically"
        onClick={openEdit}
      />
    );
  }
  return (
    <div className="timeline show-day-timeline tl-preview">
      {rows.map((row: any) => {
        if(row.type === 'day') return <TimelineDayRow key={row.key} label={row.label} today={row.today} />;
        return (
          <LiveTimelineStepRow
            key={row.key}
            step={row.step}
            live={null}
            onToggle={() => call('toggleShowTimelineStep', show.id, row.step.id)}
            onOpen={(s: any) => openTimelineStep(show, s)}
          />
        );
      })}
    </div>
  );
}

/** Day plan — same subsection card header as Travel, Venue, Day prep blocks. */
export function DayOverview({ show, embedded, steps }: Record<string, any>){
  const tl = steps || call('showDayTimeline', show) || show.timeline || [];
  const openEdit = () => call('sheetShowTimeline', show.id);
  const addLabel = tl.length ? 'Edit' : 'Add';
  return (
    <section className={`show-day-overview${embedded ? ' is-embedded' : ''}`}>
      <Subsection
        id={`ss-${show.id}-timeline`}
        title="Show timeline"
        addLabel={addLabel}
        onAdd={openEdit}
        defaultOpen
      >
        <DayTimelineBody show={show} steps={steps} />
      </Subsection>
    </section>
  );
}

/** Nested checklist-style timeline (kept for sheets / older surfaces). */
export function Timeline({ show }: Record<string, any>){
  const tl = call('showDayTimeline', show) || show.timeline || [];
  return (
    <Subsection
      id={`ss-${show.id}-timeline`}
      title="Day timeline"
      addLabel={tl.length ? 'Edit' : 'Add'}
      onAdd={() => call('sheetShowTimeline', show.id)}
      defaultOpen={false}
    >
      {tl.length ? (
        <>
          <div className="card flush">
            {tl.map((s: any) => (
              <div key={s.id} className={`check is-circle ${s.done ? 'done' : ''}`} data-id={s.id}>
                <div {...clickableProps} className="box" onClick={() => call('toggleShowTimelineStep', show.id, s.id)}>
                  <Icon name="check" size={15} />
                </div>
                <div {...clickableProps}
                  className="lbl"
                  style={{ flex: 1, minWidth: 0 }}
                  onClick={() => openTimelineStep(show, s)}
                >
                  <b>{s.time || '—'}</b> {s.title || 'Step'}
                  {s.sub ? <span style={{ display: 'block', fontSize: 12, color: 'var(--text-3)', fontWeight: 400, marginTop: 2 }}>{s.sub}</span> : null}
                </div>
              </div>
            ))}
          </div>
          <div className="hint" style={{ textAlign: 'left', padding: '8px 4px 0' }}>
            Flights, hotel, transport and set time appear here automatically. Tap Edit to add custom steps.
          </div>
        </>
      ) : (
        <EmptyTap
          icon="clock"
          title="Add show details — timeline fills in automatically"
          onClick={() => call('sheetShowTimeline', show.id)}
        />
      )}
    </Subsection>
  );
}

function fmtReminderWhen(at: number){
  try{
    return new Date(at).toLocaleString('en-GB', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  }catch{
    return '';
  }
}

function remindersForShow(show: any){
  const manual = call('reminderFor', show.id);
  const usb = (getStore()?.reminders || []).find(
    (r: any) => r.showId === show.id && !r.fired && (r.kind || '') === 'usb',
  );
  const rows: any[] = [];
  if(manual) rows.push(manual);
  if(usb && usb.id !== manual?.id) rows.push(usb);
  return rows;
}

function DayPrepColumn({
  title,
  addLabel,
  onAdd,
  emptyIcon,
  emptyTitle,
  isEmpty,
  children,
}: Record<string, any>){
  return (
    <div className="day-prep-col show-subsection show-subsection--flat open">
      <div className="show-subsection-head show-subsection-head--static">
        <span>{title}</span>
        <div className="show-subsection-actions">
          {!isEmpty && onAdd ? (
            <button type="button" className="add" onClick={onAdd}>{addLabel || 'Add'}</button>
          ) : null}
        </div>
      </div>
      <div className="show-subsection-body">
        {isEmpty ? (
          <button type="button" className="day-prep-col-add" onClick={onAdd}>
            <Icon name={emptyIcon} size={20} />
            <span>{emptyTitle}</span>
          </button>
        ) : children}
      </div>
    </div>
  );
}

function RemindersColumn({ show }: Record<string, any>){
  useStoreRevision();
  const rows = remindersForShow(show);
  const has = rows.length > 0;
  const open = () => call('sheetReminder', show.id);
  return (
    <DayPrepColumn
      title="Reminders"
      addLabel="Edit"
      onAdd={open}
      emptyIcon="reminder"
      emptyTitle="Add reminder"
      isEmpty={!has}
    >
      <div className="card flush day-prep-col-fill">
        {rows.map((r: any) => {
          const label = r.kind === 'usb' ? "Don't forget your USB" : (r.label || 'Reminder');
          const when = r.at ? fmtReminderWhen(r.at) : '';
          return (
            <div {...clickableProps} key={r.id} className="row day-prep-col-row" onClick={open}>
              <div className="ic" style={{ background: 'var(--orange-soft)', color: 'var(--orange)' }}>
                <Icon name="reminder" size={16} />
              </div>
              <div className="body">
                <b>{label}</b>
                {when ? <span>{when}</span> : null}
              </div>
            </div>
          );
        })}
      </div>
    </DayPrepColumn>
  );
}

function ChecklistColumn({ show }: Record<string, any>){
  useStoreRevision();
  const list = show.checklist || [];
  const done = list.filter((i: any) => i.done).length;
  const title = list.length ? `Checklist · ${done}/${list.length}` : 'Checklist';
  const open = () => call('sheetShowChecklist', show.id);
  return (
    <DayPrepColumn
      title={title}
      addLabel="Add"
      onAdd={open}
      emptyIcon="checkList"
      emptyTitle="Add checklist"
      isEmpty={!list.length}
    >
      <div className="card flush show-prep-checklist day-prep-col-fill">
        {list.map((item: any) => (
          <div key={item.id} className={`check show-prep-check ${item.done ? 'done' : ''}`} data-id={item.id}>
            <div {...clickableProps} className="box" onClick={() => call('toggleEventCheck', show.id, item.id)}>
              <Icon name="check" size={15} />
            </div>
            <div {...clickableProps} className="lbl" onClick={() => call('toggleEventCheck', show.id, item.id)}>
              {item.label}
            </div>
          </div>
        ))}
      </div>
    </DayPrepColumn>
  );
}

function ContentColumn({ show }: Record<string, any>){
  useStoreRevision();
  const store = getStore();
  const linked = (store?.ideas || []).filter((x: any) => x.eventId === show.id);
  const types = getIdeaTypes() || {};
  const has = !!(show.content || linked.length);
  const open = () => call('attachIdeaPickForEvent', show.id);
  return (
    <DayPrepColumn
      title="Content"
      addLabel="Add"
      onAdd={open}
      emptyIcon="camera"
      emptyTitle="Add content"
      isEmpty={!has}
    >
      <div className="day-prep-col-fill">
        {show.content ? (
          <div className="card show-content-plan day-prep-content-snippet">
            <div className="show-content-plan-text">{contentCaptureCanonical(show.content)}</div>
          </div>
        ) : null}
        {linked.length ? (
          <div className="card flush">
            {linked.map((i: any) => {
              const t = types[i.type] || types.other || { label: 'Idea', color: 'var(--accent-2)', icon: 'idea' };
              return (
                <div {...clickableProps} key={i.id} className="row day-prep-col-row" onClick={() => call('openView', 'idea', i.id)}>
                  <div className="ic" style={{ background: `${t.color}22`, color: t.color }}>
                    <Icon name={t.icon} size={16} />
                  </div>
                  <div className="body">
                    <b>{i.title}</b>
                    <span>{t.label}</span>
                  </div>
                </div>
              );
            })}
          </div>
        ) : null}
      </div>
    </DayPrepColumn>
  );
}

/** Day prep — notes first, then optional add-ons in columns. */
export function DayPrep({ show }: Record<string, any>){
  return (
    <div className="day-prep-layout">
      <Notes show={show} />
      <div className="day-prep-extras-grid">
        <RemindersColumn show={show} />
        <ChecklistColumn show={show} />
        <ContentColumn show={show} />
      </div>
    </div>
  );
}

export function Notes({ show }: Record<string, any>){
  const editorRef = useRef<any>(null);
  return (
    <PrepBlock
      title="Internal notes"
      addLabel="Add"
      onAdd={() => editorRef.current?.add()}
    >
      <NoteItemsEditor
        ref={editorRef}
        listId={`show-notes-${show.id}`}
        value={show.notes}
        placeholder="Anything to remember about this show…"
        onCommit={(items: any) => call('saveEventNotes', show.id, items)}
      />
    </PrepBlock>
  );
}

function AttachmentsDropTile({
  showId,
  inputRef,
  dragOver,
  onDragEnter,
  onDragLeave,
  onDragOver,
  onDrop,
  onPick,
}: Record<string, any>){
  return (
    <label
      className={`thumb thumb-add show-attachments-drop${dragOver ? ' is-drag-over' : ''}`}
      onDragEnter={onDragEnter}
      onDragLeave={onDragLeave}
      onDragOver={onDragOver}
      onDrop={onDrop}
      onClick={() => call('haptic')}
    >
      <Icon name="plus" size={22} />
      <span>Drop or tap</span>
      <input
        ref={inputRef}
        type="file"
        accept="image/*,application/pdf"
        multiple
        style={{ display: 'none' }}
        onChange={(e: any) => {
          onPick(e.target.files);
          e.target.value = '';
        }}
      />
    </label>
  );
}

function AttachmentsBody({ show }: Record<string, any>){
  useStoreRevision();
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragOver, setDragOver] = useState(false);
  const dragDepth = useRef(0);
  const list = show.attachments || [];
  const originals = list.filter((a: any) => a && a.fromItinerary);
  const openFile = (a: any) => call('openShowAttachment', show.id, a.id);

  const ingestFiles = useCallback((fileList: FileList | File[] | null) => {
    if(!fileList || !fileList.length) return;
    call('uploadAttachmentFiles', show.id, fileList);
  }, [show.id]);

  const onDragEnter = (e: { preventDefault: () => void }) => {
    e.preventDefault();
    dragDepth.current += 1;
    setDragOver(true);
  };
  const onDragLeave = (e: { preventDefault: () => void }) => {
    e.preventDefault();
    dragDepth.current = Math.max(0, dragDepth.current - 1);
    if(dragDepth.current === 0) setDragOver(false);
  };
  const onDragOver = (e: { preventDefault: () => void }) => {
    e.preventDefault();
  };
  const onDrop = (e: { preventDefault: () => void; dataTransfer: DataTransfer }) => {
    e.preventDefault();
    dragDepth.current = 0;
    setDragOver(false);
    ingestFiles(e.dataTransfer.files);
    call('haptic');
  };

  return (
  <>
    {originals.map((a: any) => (
      <button type="button" className="show-compact-row" key={`itin-${a.id}`} onClick={() => openFile(a)}>
        <span>Original itinerary</span>
        <span className="add">{a.name || 'View'}</span>
      </button>
    ))}
    <div className="show-attachments-block">
      <div className="show-attachments-title">Attachments</div>
      <div className="show-attachments-strip">
        <AttachmentsDropTile
          showId={show.id}
          inputRef={inputRef}
          dragOver={dragOver}
          onDragEnter={onDragEnter}
          onDragLeave={onDragLeave}
          onDragOver={onDragOver}
          onDrop={onDrop}
          onPick={ingestFiles}
        />
        <div className="thumb-row show-attachments-thumbs">
          {list.map((a: any) => (
            <div
              {...clickableProps}
              key={a.id}
              className="thumb"
              onClick={() => openFile(a)}
            >
              {a.kind === 'image' ? (
                <img src={a.data} alt={a.name || 'Attachment'} loading="lazy" decoding="async" />
              ) : (
                <div className="pdf">
                  <Icon name="file" size={26} />
                  <span>{a.fromItinerary ? (a.name || 'Itinerary') : (a.name || 'File')}</span>
                </div>
              )}
              {a.fromItinerary ? <span className="thumb-tag">Itinerary</span> : null}
              <div
                className="del-badge"
                onClick={(e: any) => { e.stopPropagation(); call('delAttachment', show.id, a.id); }}
              >
                <Icon name="x" size={13} />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  </>
  );
}

export function Attachments({ show, standalone }: Record<string, any>){
  if(standalone) return <AttachmentsBody show={show} />;
  return (
    <Subsection id={`ss-${show.id}-attachments`} title="Attachments" defaultOpen={false}>
      <AttachmentsBody show={show} />
    </Subsection>
  );
}
