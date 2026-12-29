/** Load Maps JS + Places, and map a selected place into show venue field ids. */

type OperateConfig = {
  GOOGLE_MAPS_API_KEY?: string;
  GOOGLE_PLACES_API_KEY?: string;
};

type AddressParts = {
  street_number: string;
  route: string;
  subpremise: string;
  locality: string;
  postal_town: string;
  administrative_area_level_1: string;
  postal_code: string;
  country: string;
};

let mapsLoad: Promise<any> | null = null;

export function getGoogleMapsApiKey(): string {
  const cfg = (typeof window !== 'undefined' && (window as { OPERATE_CONFIG?: OperateConfig }).OPERATE_CONFIG) || {};
  return String(cfg.GOOGLE_MAPS_API_KEY || cfg.GOOGLE_PLACES_API_KEY || '').trim();
}

export function loadGoogleMapsPlaces(): Promise<any> {
  const key = getGoogleMapsApiKey();
  if (!key) return Promise.reject(new Error('no_google_maps_key'));

  if (typeof window !== 'undefined' && (window as unknown as { google?: { maps?: { places?: unknown } } }).google?.maps?.places) {
    return Promise.resolve((window as unknown as { google: { maps: unknown } }).google.maps);
  }

  if (!mapsLoad) {
    mapsLoad = new Promise((resolve, reject) => {
      const scriptId = 'operate-google-maps-js';
      const existing = document.getElementById(scriptId);
      if (existing) {
        existing.addEventListener('load', () => resolve((window as unknown as { google: { maps: unknown } }).google.maps));
        existing.addEventListener('error', () => reject(new Error('google_maps_script_error')));
        return;
      }
      const script = document.createElement('script');
      script.id = scriptId;
      script.async = true;
      script.defer = true;
      script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(key)}&libraries=places&loading=async`;
      script.onload = () => {
        const maps = (window as { google?: { maps?: unknown } }).google?.maps;
        if (maps) resolve(maps);
        else reject(new Error('google_maps_missing'));
      };
      script.onerror = () => reject(new Error('google_maps_script_error'));
      document.head.appendChild(script);
    });
  }

  return mapsLoad;
}

function parseAddressComponents(components: { long_name: string; short_name: string; types: string[] }[]): AddressParts {
  const out: AddressParts = {
    street_number: '',
    route: '',
    subpremise: '',
    locality: '',
    postal_town: '',
    administrative_area_level_1: '',
    postal_code: '',
    country: '',
  };
  const set = (type: keyof AddressParts, longName: string) => {
    if (!out[type]) out[type] = longName;
  };
  for (const c of components) {
    const t = c.types || [];
    if (t.includes('street_number')) set('street_number', c.long_name);
    else if (t.includes('route')) set('route', c.long_name);
    else if (t.includes('subpremise')) set('subpremise', c.long_name);
    else if (t.includes('locality')) set('locality', c.long_name);
    else if (t.includes('postal_town')) set('postal_town', c.long_name);
    else if (t.includes('administrative_area_level_1')) set('administrative_area_level_1', c.long_name);
    else if (t.includes('postal_code')) set('postal_code', c.long_name);
    else if (t.includes('country')) set('country', c.long_name);
  }
  return out;
}

function setFieldValue(id: string, value: string) {
  const el = document.getElementById(id);
  if (!el || !('value' in el)) return;
  (el as HTMLInputElement).value = value;
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
}

/** Writes ev-* venue fields from a Places result (ids match saveEvent). */
export function applyPlaceToVenueForm(
  place: {
    address_components?: { long_name: string; short_name: string; types: string[] }[];
    formatted_address?: string;
    name?: string;
  },
  fieldPrefix = 'ev',
) {
  if (!place?.address_components?.length) return;
  const p = parseAddressComponents(place.address_components);
  const street = [p.street_number, p.route].filter(Boolean).join(' ').trim();
  const addrId = `${fieldPrefix}-addr`;
  setFieldValue(addrId, street || String(place.formatted_address || '').trim());
  setFieldValue(`${fieldPrefix}-addr2`, p.subpremise);
  setFieldValue(`${fieldPrefix}-city`, p.locality || p.postal_town);
  setFieldValue(`${fieldPrefix}-region`, p.administrative_area_level_1);
  setFieldValue(`${fieldPrefix}-postcode`, p.postal_code);
  setFieldValue(`${fieldPrefix}-country`, p.country);

  const venueName = String(place.name || '').trim();
  if (fieldPrefix === 'ho') {
    if (venueName) setFieldValue(`${fieldPrefix}-name`, venueName);
  } else {
    const venueEl = document.getElementById(`${fieldPrefix}-venue`);
    if (venueEl && venueName && !(venueEl as HTMLInputElement).value.trim()) {
      setFieldValue(`${fieldPrefix}-venue`, venueName);
    }
  }
}