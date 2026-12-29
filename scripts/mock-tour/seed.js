/* Invented tour for testing Live tour. Loaded by scripts/mock-tour/server.mjs only,
   just before js/state.js. Dates are built around today, so the tour is always live.
   Phone numbers are from Ofcom's reserved drama range and reach nobody. */
(function(){
  const KEY = 'operate.mock';
  /* [days from the Barcelona show, clock time]; null runs on the real clock. */
  const SCENES = {
    live: null, before: [-4, '11:00'], travel: [0, '08:50'], afternoon: [0, '16:30'],
    preshow: [0, '22:20'], onstage: [1, '00:10'], dayoff: [1, '13:00'],
    delay: [2, '11:20'], home: [4, '09:00']
  };
  const RealDate = Date;
  const p2 = n => String(n).padStart(2, '0');
  const ymd = d => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;

  let saved = {};
  try{ saved = JSON.parse(localStorage.getItem(KEY)) || {}; }catch(e){}
  const scene = Object.hasOwn(SCENES, saved.scene) ? saved.scene : 'live';
  const realToday = ymd(new RealDate());
  const fresh = saved.anchor !== realToday || !localStorage.getItem(DB_KEY);
  const anchor = realToday;
  const [ay, am, ad] = anchor.split('-').map(Number);
  const day = n => ymd(new RealDate(ay, am - 1, ad + n));
  const at = (n, time) => { const [h, m] = time.split(':').map(Number); return new RealDate(ay, am - 1, ad + n, h, m).getTime(); };

  let offset = saved.offset || 0;
  if(fresh) offset = SCENES[scene] ? at(...SCENES[scene]) - RealDate.now() : 0;
  if(offset){
    window.Date = class extends RealDate {
      constructor(...args){ if(args.length) super(...args); else super(RealDate.now() + offset); }
      static now(){ return RealDate.now() + offset; }
    };
  }
  if(!fresh) return;

  const now = RealDate.now() + offset;
  const past = (n, time) => at(n, time) <= now;
  let ids = 0;
  /* Same ids every time, so links and open pages survive a reset. */
  const id = () => `00000000-0000-4000-8000-${(++ids).toString(16).padStart(12, '0')}`;
  const phone = n => `+44 7700 900${String(n).padStart(3, '0')}`;

  const pass = (name, code, route, seat) => ({
    id: id(), name: `${name} boarding pass`, kind: 'image',
    data: 'data:image/svg+xml;base64,' + btoa(`<svg xmlns="http://www.w3.org/2000/svg" width="600" height="900" font-family="sans-serif"><rect width="600" height="900" fill="#fff"/><text x="40" y="90" font-size="34" fill="#c00">MOCK, NOT VALID</text><text x="40" y="190" font-size="56">${route}</text><text x="40" y="270" font-size="34">${code}  Seat ${seat}</text><text x="40" y="330" font-size="34">${name}</text></svg>`)
  });
  const flight = (n, dep, arr, from, to, code, extra) => {
    const { passes, ...rest } = extra || {};
    const people = [['Mock Artist', '4A'], ['Sam Tourley', '4B']];
    return Object.assign({
      id: id(), from, to, code, dep: `${day(n)} ${dep}`, arr: `${day(n)} ${arr}`,
      terminal: '', gate: '', fstatus: past(n, arr) ? 'Landed' : 'Scheduled', delay: '', passes: [],
      passengers: people.map(([name, seat]) => ({ id: id(), name, seat, passes: passes ? [pass(name, code, `${from} to ${to}`, seat)] : [] })),
      done: past(n, arr)
    }, rest);
  };
  const car = (n, time, from, to, name, num, vehicle) => ({
    id: id(), date: day(n), time, from, to, name, phone: phone(num), whatsapp: phone(num), vehicle,
    done: at(n, time) + 30 * 60000 <= now
  });
  const taxi = (n, time, from, to) => ({ id: id(), date: day(n), time, from, to, noGround: true, name: '', phone: '', done: at(n, time) + 30 * 60000 <= now });
  const hotel = (n, nights, name, address, postcode, city, country, num) => ({
    name, address, postcode, city, country, checkin: day(n), checkout: day(n + nights),
    phone: phone(num), conf: `MOCK-${num}`, bookingRef: `MOCK-${num}`, notes: '', done: past(n, '15:00')
  });
  const todo = (label, done) => ({ id: id(), label, done: !!done });
  const show = (n, o) => {
    /* Set ends after midnight whenever the end clock is earlier than the start. */
    const endDay = n + (o.endTime < o.setTime ? 1 : 0);
    return Object.assign({
      id: id(), kind: 'show', date: day(n), artist: 'Mock Artist', tripId: null, status: 'confirmed', color: 'green',
      flights: [], drivers: [], contacts: [], checklist: [], timeline: [], attachments: [], notes: '', content: '',
      setDone: past(endDay, o.endTime),
      finance: { fee: 0, currency: 'EUR', dealType: 'Guarantee', expenses: [], perDiem: 0, commission: 0, paid: false }
    }, o);
  };
  const liaison = (name, num) => ({ id: id(), name, phone: phone(num), whatsapp: phone(num) });

  const events = [
    show(-2, {
      eventName: 'Canal Sessions', venue: 'Mock Pakhuis', city: 'Amsterdam', country: 'NL', venueAddr: 'NDSM-Plein 1', venuePostcode: '1033 WB',
      arrival: '21:30', setTime: '22:00', endTime: '23:30', promoter: liaison('Femke Mockstra', 101),
      flights: [flight(-2, '10:15', '12:35', 'LHR', 'AMS', 'ZZ101', { terminal: '5', gate: 'A12' })],
      drivers: [car(-2, '13:00', 'Airport', 'Hotel', 'Joost Voorbeeld', 102, 'Black V-Class'), car(-2, '21:00', 'Hotel', 'Venue', 'Joost Voorbeeld', 102, 'Black V-Class')],
      hotel: hotel(-2, 1, 'Mock Hotel Noord', 'Buiksloterweg 5', '1031 CC', 'Amsterdam', 'NL', 103)
    }),
    show(-1, {
      eventName: 'Kraftraum', venue: 'Halle Beispiel', city: 'Berlin', country: 'DE', venueAddr: 'Revaler Str. 99', venuePostcode: '10245',
      arrival: '20:15', setTime: '21:00', endTime: '22:30', promoter: liaison('Jonas Muster', 111),
      flights: [flight(-1, '11:05', '12:25', 'AMS', 'BER', 'ZZ204', { gate: 'C7' })],
      drivers: [car(-1, '12:50', 'Airport', 'Hotel', 'Lena Probe', 112, 'Grey Vito'), car(-1, '19:45', 'Hotel', 'Venue', 'Lena Probe', 112, 'Grey Vito')],
      hotel: hotel(-1, 1, 'Mock Hotel Spree', 'Stralauer Allee 3', '10245', 'Berlin', 'DE', 113)
    }),
    show(0, {
      eventName: 'Nit Oberta', venue: 'Sala Ficticia', city: 'Barcelona', country: 'ES', venueAddr: 'Carrer dels Almogàvers 122', venuePostcode: '08018',
      arrival: '22:45', setTime: '23:30', endTime: '01:00', promoter: liaison('Marta Ejemplo', 121),
      flights: [flight(0, '09:45', '12:20', 'BER', 'BCN', 'ZZ318', { terminal: '1', gate: 'B22', fstatus: past(0, '12:20') ? 'Landed' : past(0, '09:15') ? 'Boarding' : 'On time', passes: true })],
      drivers: [
        car(0, '07:30', 'Hotel', 'Airport', 'Lena Probe', 112, 'Grey Vito'),
        car(0, '12:50', 'Airport', 'Hotel', 'Pau Prova', 122, 'Black Mercedes V-Class'),
        car(0, '17:00', 'Hotel', 'Venue', 'Pau Prova', 122, 'Black Mercedes V-Class'),
        car(0, '18:45', 'Venue', 'Hotel', 'Pau Prova', 122, 'Black Mercedes V-Class'),
        car(0, '22:30', 'Hotel', 'Venue', 'Pau Prova', 122, 'Black Mercedes V-Class'),
        car(1, '01:30', 'Venue', 'Hotel', 'Nuria Mostra', 123, 'White Vito')
      ],
      hotel: hotel(0, 2, 'Mock Hotel Marina', 'Carrer de la Marina 19', '08005', 'Barcelona', 'ES', 124),
      contacts: [{ id: id(), name: 'Oriol Falso', role: 'Production', phone: phone(125), whatsapp: phone(125) }],
      checklist: [todo('Send tech rider', true), todo('Confirm guest list with Marta'), todo('Film crowd clip for reel')],
      timeline: [{ id: id(), time: '20:00', date: day(0), title: 'Dinner with promoter', sub: 'Table for four', done: past(0, '21:30') }],
      advance: {
        stage: 'Main room', soundcheck: '17:30', curfew: '03:00', access: 'Load in from the side street', parking: '', wifi: 'Mock-Backstage',
        dressingRoom: 'First floor, second door', guestlist: '6 places', catering: 'Hot meal from 20:00', navAddr: '', remarks: '',
        schedule: [['21:00', 'Doors'], ['22:00', 'Support'], ['23:30', 'Mock Artist']].map(([time, label]) => ({ id: id(), time, label, title: label, done: past(0, time) }))
      },
      finance: { fee: 4500, currency: 'EUR', dealType: 'Guarantee', expenses: [], perDiem: 50, commission: 15, paid: false }
    }),
    show(2, {
      eventName: 'Terraza Sunset', venue: 'Cala Inventada', city: 'Ibiza', country: 'ES', venueAddr: 'Carrer de les Alzines 5', venuePostcode: '07800',
      arrival: '18:30', setTime: '19:30', endTime: '21:30', promoter: liaison('Alba Supuesta', 131),
      flights: [flight(2, '12:10', '13:15', 'BCN', 'IBZ', 'ZZ427', { terminal: '2', gate: '', fstatus: past(2, '13:15') ? 'Landed' : 'Delayed', delay: past(2, '13:15') ? '' : '+45 min' })],
      drivers: [taxi(2, '14:20', 'Airport', 'Hotel'), taxi(2, '18:00', 'Hotel', 'Venue')],
      hotel: hotel(2, 1, 'Mock Hotel Dalt Vila With A Deliberately Long Name', 'Carrer de Pere Tur 3', '07800', 'Ibiza', 'ES', 132),
      checklist: [todo('Book a car for the airport')]
    }),
    show(3, {
      eventName: '', venue: 'Armazém Fictício', city: 'Lisbon', country: 'PT', venueAddr: 'Rua Rodrigues de Faria 103', venuePostcode: '1300-501',
      status: 'hold', arrival: '22:15', setTime: '23:00', endTime: '00:30', promoter: liaison('Rui Exemplo', 141),
      flights: [
        flight(3, '10:30', '11:45', 'IBZ', 'LIS', 'ZZ533', { gate: '4' }),
        flight(4, '11:25', '14:10', 'LIS', 'LHR', 'ZZ540', { terminal: '1', passes: true })
      ],
      drivers: [car(3, '12:15', 'Airport', 'Hotel', 'Inês Teste', 142, 'Black Tesla'), car(3, '21:50', 'Hotel', 'Venue', 'Inês Teste', 142, 'Black Tesla'), car(4, '09:15', 'Hotel', 'Airport', 'Inês Teste', 142, 'Black Tesla')],
      hotel: hotel(3, 1, 'Mock Hotel Tejo', 'Rua da Junqueira 30', '1300-343', 'Lisbon', 'PT', 143)
    }),
    /* A later tour with hardly anything filled in. */
    show(16, {
      eventName: 'Nuit Fictive', venue: 'Le Hangar Test', city: 'Paris', country: 'FR', setTime: '22:00', endTime: '23:30', color: 'blue',
      flights: [flight(16, '09:20', '11:40', 'LHR', 'CDG', 'ZZ611')]
    })
  ];
  events.forEach(e => {
    e.contacts.forEach(c => { c.whatsapp = c.whatsapp || c.phone; });
    if(e.hotel) e.hotel.whatsapp = '';
  });

  const s = emptyOperateState();
  s._bootVersion = 2;
  s.settings.artistName = 'Mock Artist';
  s.settings.homeAirport = 'LHR';
  s.artists = [{ id: id(), name: 'Mock Artist', default: true }];
  s.events = events;
  s.packing = s.settings.packingTemplate.map((label, i) => ({ id: id(), label, done: i < 5 }));
  localStorage.setItem(DB_KEY, JSON.stringify(s));
  localStorage.setItem(KEY, JSON.stringify({ scene, anchor, offset }));
})();
