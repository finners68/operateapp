import { useSyncExternalStore } from 'react';
import { Navigate, useParams } from 'react-router-dom';
import { getSide, subscribeSide } from '../venue/side.js';
import VenueHomePage from '../venue/VenueHomePage.jsx';
import VenueShowsPage from '../venue/VenueShowsPage.jsx';
import VenueCalendarPage from '../venue/VenueCalendarPage.jsx';
import VenueBookingPage from '../venue/VenueBookingPage.jsx';
import { VenueArtistPage, VenueArtistsPage } from '../venue/VenueArtistsPage.jsx';
import VenueInfoPage from '../venue/VenueInfoPage.jsx';
import VenueSearchPage from '../venue/VenueSearchPage.jsx';
import HomePage from '../home/HomePage.jsx';
import CalendarPage from '../calendar/CalendarPage.jsx';
import ShowsListPage from '../shows-list/ShowsListPage.jsx';
import TripModePage from '../trip/TripModePage.jsx';
import TripDetailPage from '../trip/TripDetailPage.jsx';
import ContentTabPage from '../content/ContentTabPage.jsx';
import IdeaDetailPage from '../content/IdeaDetailPage.jsx';
import NoteDetailPage from '../content/NoteDetailPage.jsx';
import NoteFolderPage from '../content/NoteFolderPage.jsx';
import ShowPage from '../show/ShowPage.jsx';
import SettingsPage from '../settings/SettingsPage.jsx';
import SearchPage from '../search/SearchPage.jsx';
import FinancePage from '../finance/FinancePage.jsx';
import InvoicesPage from '../finance/InvoicesPage.jsx';
import InvoiceDetailPage from '../finance/InvoiceDetailPage.jsx';
import ContactsPage from '../contacts/ContactsPage.jsx';
import PastShowsPage from '../calendar/PastShowsPage.jsx';
import StatsPage from '../stats/StatsPage.jsx';
import ItineraryPage from '../itinerary/ItineraryPage.jsx';
import WrappedPage from '../wrapped/WrappedPage.jsx';

/** Renders the artist-side or venue-side page for a path. */
function BySide({ artist, venue }: { artist: any; venue: any }){
  const side = useSyncExternalStore(subscribeSide, getSide, () => 'artist');
  return side === 'venue' ? venue : artist;
}
const toHome = <Navigate to="/" replace />;

function ShowRoute(){
  const { id } = useParams();
  return <ShowPage showId={id} />;
}
function TripRoute(){
  const { id } = useParams();
  return <TripDetailPage tripId={id} />;
}
function IdeaRoute(){
  const { id } = useParams();
  return <IdeaDetailPage ideaId={id} />;
}
function NoteRoute(){
  const { id } = useParams();
  return <NoteDetailPage noteId={id} />;
}
function NoteFolderRoute(){
  const { id } = useParams();
  return <NoteFolderPage folderId={id} />;
}
function InvoiceRoute(){
  const { id } = useParams();
  return <InvoiceDetailPage invoiceId={id} />;
}

export const appRoutes = [
  { path: '/', element: <BySide artist={<HomePage />} venue={<VenueHomePage />} /> },
  { path: '/calendar', element: <BySide artist={<CalendarPage />} venue={<VenueCalendarPage />} /> },
  { path: '/shows', element: <BySide artist={<ShowsListPage />} venue={<VenueShowsPage />} /> },
  { path: '/shows/:id', element: <BySide artist={<ShowRoute />} venue={toHome} /> },
  { path: '/bookings/:id', element: <BySide artist={toHome} venue={<VenueBookingPage />} /> },
  { path: '/artists', element: <BySide artist={toHome} venue={<VenueArtistsPage />} /> },
  { path: '/artists/:id', element: <BySide artist={toHome} venue={<VenueArtistPage />} /> },
  { path: '/venue', element: <BySide artist={toHome} venue={<VenueInfoPage />} /> },
  /* Artist-only pages go to Home on the venue side. */
  { path: '/trips', element: <BySide artist={<TripModePage />} venue={toHome} /> },
  { path: '/trips/:id', element: <BySide artist={<TripRoute />} venue={toHome} /> },
  { path: '/ideas', element: <BySide artist={<ContentTabPage />} venue={toHome} /> },
  { path: '/ideas/:id', element: <BySide artist={<IdeaRoute />} venue={toHome} /> },
  { path: '/notes/folder/:id', element: <BySide artist={<NoteFolderRoute />} venue={toHome} /> },
  { path: '/notes/:id', element: <BySide artist={<NoteRoute />} venue={toHome} /> },
  { path: '/settings', element: <SettingsPage /> },
  { path: '/search', element: <BySide artist={<SearchPage />} venue={<VenueSearchPage />} /> },
  { path: '/finance', element: <BySide artist={<FinancePage />} venue={toHome} /> },
  { path: '/invoices', element: <BySide artist={<InvoicesPage />} venue={toHome} /> },
  { path: '/invoices/:id', element: <BySide artist={<InvoiceRoute />} venue={toHome} /> },
  { path: '/contacts', element: <BySide artist={<ContactsPage />} venue={toHome} /> },
  { path: '/past-shows', element: <BySide artist={<PastShowsPage />} venue={toHome} /> },
  { path: '/stats', element: <BySide artist={<StatsPage />} venue={toHome} /> },
  { path: '/itinerary', element: <BySide artist={<ItineraryPage />} venue={toHome} /> },
  { path: '/wrapped', element: <BySide artist={<WrappedPage />} venue={toHome} /> },
  { path: '*', element: <BySide artist={<HomePage />} venue={<VenueHomePage />} /> },
];
