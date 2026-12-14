import { useEffect } from 'react';
import { ListDropdown } from '../components/list-dropdown.js';
import { SegmentedControl } from '../components/segmented-control.js';
import { call, getIdeaTypes, getStore } from '../api/operate.js';
import { useStoreRevision } from './ui.jsx';

export const SHOW_STATUS_OPTIONS = [
  { value: 'confirmed', label: 'Confirmed' },
  { value: 'hold', label: 'Hold' },
  { value: 'cancelled', label: 'Cancelled' },
];

export function isArtistAccount() {
  const t = getStore()?.settings?.accountType;
  return !t || t === 'dj';
}

export function artistDropdownOptions(current?: string) {
  const store = getStore();
  const rows: { name: string; org?: string }[] = [];
  const seen = new Set<string>();
  const add = (name: string, org?: string) => {
    const t = String(name || '').trim();
    if (!t) return;
    const key = org ? `${org}\0${t.toLowerCase()}` : t.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    rows.push({ name: t, org: org || '' });
  };
  const sources = [
    ...(store?._membershipArtists || []),
    ...(store?.artists || []),
  ];
  sources.forEach((a: any) => add(a.name || a.display_name, a.organisationName));
  if (current) add(current);
  const orgLabels = new Set(rows.map((r) => r.org).filter(Boolean));
  const showOrg = orgLabels.size > 1;
  return rows
    .sort((a, b) => {
      const c = a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
      if (c !== 0) return c;
      return (a.org || '').localeCompare(b.org || '', undefined, { sensitivity: 'base' });
    })
    .map((r) => ({
      value: r.name,
      label: showOrg && r.org ? `${r.name} · ${r.org}` : r.name,
    }));
}

/** Fixed order — matches Ideas content types; labels stay title case. */
const CONTENT_CAPTURE_TYPE_KEYS = [
  'reel',
  'caption',
  'hook',
  'youtube',
  'podcast',
  'interview',
  'location',
  'other',
] as const;

function contentTypeLabel(key: string, types: Record<string, { label?: string }>) {
  const fromEngine = types[key]?.label;
  if (fromEngine) return fromEngine;
  if (key === 'other') return 'Idea';
  return key.charAt(0).toUpperCase() + key.slice(1);
}

export function contentCaptureCanonical(value?: string) {
  const raw = String(value || '').trim();
  if (!raw) return '';
  const types = getIdeaTypes() || {};
  for (const key of CONTENT_CAPTURE_TYPE_KEYS) {
    const label = contentTypeLabel(key, types);
    if (raw === label || raw.toLowerCase() === label.toLowerCase() || raw.toLowerCase() === key) {
      return label;
    }
  }
  return raw
    .split(/\s+/)
    .map((w) => (w ? w.charAt(0).toUpperCase() + w.slice(1) : ''))
    .join(' ');
}

export function contentCaptureOptions(current?: string) {
  const types = getIdeaTypes() || {};
  const opts: { value: string; label: string }[] = [
    { value: '', label: 'None' },
    ...CONTENT_CAPTURE_TYPE_KEYS.map((key) => {
      const label = contentTypeLabel(key, types);
      return { value: label, label };
    }),
  ];
  const cur = contentCaptureCanonical(current);
  if (cur && !opts.some((o) => o.value === cur)) {
    opts.push({ value: cur, label: cur });
  }
  return opts;
}

export function ShowStatusControl({
  controlId,
  value,
  onChange,
}: {
  controlId: string;
  value: string;
  onChange: (next: string) => void;
}) {
  return (
    <>
      <SegmentedControl
        fullWidth
        size="md"
        aria-label="Show status"
        value={value}
        onChange={onChange}
        options={SHOW_STATUS_OPTIONS}
      />
      <input type="hidden" id={`${controlId}-val`} value={value} readOnly />
    </>
  );
}

export function ArtistBasicsControl({
  inputId,
  value,
  onChange,
}: {
  inputId: string;
  value: string;
  onChange: (next: string) => void;
}) {
  useStoreRevision();
  const store = getStore();
  useEffect(() => {
    if (isArtistAccount()) return;
    void Promise.resolve(call('ensureMembershipArtistsLoaded')).catch(() => {});
  }, []);
  if (isArtistAccount()) {
    const saveAs = store?.settings?.artistName || 'You';
    return (
      <>
        <input type="hidden" id={inputId} value={saveAs} readOnly />
        <div className="input" aria-readonly style={{ color: 'var(--text-2)' }}>
          You
        </div>
      </>
    );
  }
  const options = artistDropdownOptions(value);
  const selected = value || options[0]?.value || '';
  return (
    <ListDropdown
      id={inputId}
      value={selected}
      onChange={onChange}
      options={options}
      placeholder="Select artist…"
    />
  );
}

export function ContentCaptureControl({
  inputId,
  value,
  onChange,
}: {
  inputId: string;
  value: string;
  onChange: (next: string) => void;
}) {
  const options = contentCaptureOptions(value);
  const selected = contentCaptureCanonical(value);
  return (
    <ListDropdown
      id={inputId}
      value={selected}
      onChange={onChange}
      options={options}
      placeholder="Select content type…"
      showAllOptions
    />
  );
}