import { useEffect, useRef } from 'react';
import { applyPlaceToVenueForm, getGoogleMapsApiKey, loadGoogleMapsPlaces } from './google-places.js';

type Props = {
  inputId: string;
  fieldPrefix?: string;
  defaultValue?: string;
  placeholder?: string;
  label?: string;
  onUpdated?: () => void;
};

export function VenueAddressAutocomplete({
  inputId,
  fieldPrefix = 'ev',
  defaultValue = '',
  placeholder = 'Search address on Google…',
  label = 'Address',
  onUpdated,
}: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const hasKey = !!getGoogleMapsApiKey();

  useEffect(() => {
    const input = inputRef.current;
    if (!input || !hasKey) return;

    let autocomplete: { addListener: (ev: string, fn: () => void) => void; getPlace: () => unknown } | null = null;
    let mapsApi: { event?: { clearInstanceListeners: (x: unknown) => void }; places?: { Autocomplete: new (el: HTMLInputElement, opts: object) => typeof autocomplete } } | null = null;
    let cancelled = false;

    loadGoogleMapsPlaces()
      .then((maps) => {
        if (cancelled || !inputRef.current || !maps?.places?.Autocomplete) return;
        mapsApi = maps;
        autocomplete = new maps.places.Autocomplete(input, {
          fields: ['address_components', 'formatted_address', 'name', 'geometry'],
          types: ['establishment', 'geocode'],
        });
        const ac = autocomplete;
        if (!ac) return;
        ac.addListener('place_changed', () => {
          const place = ac.getPlace() as Parameters<typeof applyPlaceToVenueForm>[0];
          applyPlaceToVenueForm(place, fieldPrefix);
          onUpdated?.();
        });
      })
      .catch(() => {});

    return () => {
      cancelled = true;
      if (autocomplete && mapsApi?.event?.clearInstanceListeners) {
        mapsApi.event.clearInstanceListeners(autocomplete);
      }
    };
  }, [fieldPrefix, hasKey, onUpdated]);

  return (
    <div className="field">
      <label htmlFor={inputId}>{label}</label>
      <input
        ref={inputRef}
        id={inputId}
        className="input"
        type="text"
        defaultValue={defaultValue}
        placeholder={placeholder}
        autoComplete="off"
        onInput={() => onUpdated?.()}
      />
      <div className="hint" style={{ textAlign: 'left', padding: '6px 2px 0', color: 'var(--text-3)' }}>
        {fieldPrefix === 'ho'
          ? (hasKey
            ? 'Search on Google, or type in the address fields below manually.'
            : 'Add GOOGLE_MAPS_API_KEY in js/config.js to search Google, or enter the address manually below.')
          : (hasKey
            ? 'Start typing and pick a result so the street, city and country stay correct.'
            : 'Add GOOGLE_MAPS_API_KEY in js/config.js to search Google for the address.')}
      </div>
    </div>
  );
}