import { createElement } from 'react';
import { ConfirmSheetBody, HoldConfirmSheetBody, PromptSheetBody } from './common.jsx';
import {
  ShowEventSheet, ShowAddTravelSheet, ShowTravelSheet, ShowTravelLegSheet, ShowHotelSheet, ShowFlightsListSheet, ShowContactsListSheet, ShowFlightSheet,
  ShowFlightPassengersSheet,
  ShowTrainPassengersSheet,
  ShowContactDriverSheet, ShowTransportListSheet, ShowContactLiaisonSheet, ShowContactReachSheet,
  ShowReminderSheet, ShowFlightInfoSheet, ShowTransportSheet, ShowVenueSheet,
  ShowArtistLiaisonSheet, ShowDayDetailsSheet, ShowContactSheet,
  ShowChecklistSheet, ShowNotesSheet, ShowTimelineSheet, ShowTimelineStepSheet,
  ShowTimelineAddSheet, ShowEmergencySheet, ShowDealSheet, ShowExpenseSheet,
  ShowDaySheet,
} from './show/ShowSheets.jsx';
import {
  ItineraryStartSheet, ItineraryNewShowSheet, ItineraryExistingShowSheet,
  ItinerarySendingSheet, ItineraryReviewSheet, ItineraryExistingReviewSheet, ItineraryDiscardSheet,
  ItineraryDetailsSheet,
} from './itinerary/ItinerarySheets.jsx';
import {
  SettingsAccountTypeSheet, SettingsHomeAirportSheet, SettingsProfileNameSheet, SettingsCurrencySheet, SettingsCurrencyAddSheet,
  SettingsHeaderFrameSheet, SettingsPackingSheet, AuthInviteSheet, AuthAccountSheet,
} from './settings/SettingsSheets.jsx';
import { OrgPeopleSheet } from './settings/OrgPeopleSheet.jsx';
import { SyncConflictSheet } from './settings/SyncConflictSheet.jsx';
import { ChooseOrgSheet } from './settings/ChooseOrgSheet.jsx';
import { OrgHomeSheet } from './settings/OrgHomeSheet.jsx';
import { OrgViewSheet } from './settings/OrgViewSheet.jsx';
import {
  IdeaShowPickerSheet, IdeaTripPickerSheet, IdeaAttachSheet, IdeaEditSheet,
  NoteAddChoiceSheet, NoteMoveFolderSheet, TripTimelineOptionsSheet,
  TripEditSheet,
  CalendarItemSheet, CalendarBlockSheet, CalendarUploadSheet, CalendarMonthPickSheet, BoardingPassSheet,
  EventMenuSheet, TripMenuSheet, InvoicePickShowSheet, InvoiceAddLineSheet,
  InvoiceMetaSheet, BillingDetailsSheet, ContactViewSheet, ContactEditSheet,
} from './misc/MiscSheets.jsx';
import TripContactsSheet from './trip/TripContactsSheet.jsx';
import HomeWidgetsSheet from './home/HomeWidgetsSheet.jsx';
import { VenueArtistSheet, VenueBookingSheet, VenueProfileSheet, VenueRoomSpecSheet, VenueSideSheet } from '../venue/VenueSheets.jsx';
import {
  VenueClosedNightSheet, VenueFileSheet, VenueGuestLimitSheet, VenueHouseInfoSheet, VenueItemSheet, VenueRiderReplySheet,
} from '../venue/VenueShowSheets.jsx';

export const SHEET_KINDS = Object.freeze({
  'sync.conflict': SyncConflictSheet,
  'auth.chooseOrg': ChooseOrgSheet,
  'common.confirm': ConfirmSheetBody,
  'common.holdConfirm': HoldConfirmSheetBody,
  'common.prompt': PromptSheetBody,

  'show.event': ShowEventSheet,
  'show.addTravel': ShowAddTravelSheet,
  'show.travel': ShowTravelSheet,
  'show.travelLeg': ShowTravelLegSheet,
  'show.hotel': ShowHotelSheet,
  'show.flightsList': ShowFlightsListSheet,
  'show.contactsList': ShowContactsListSheet,
  'show.flight': ShowFlightSheet,
  'show.flightPassengers': ShowFlightPassengersSheet,
  'show.trainPassengers': ShowTrainPassengersSheet,
  'show.contactDriver': ShowContactDriverSheet,
  'show.driver': ShowTransportSheet,
  'show.transportList': ShowTransportListSheet,
  'show.transport': ShowTransportSheet,
  'show.liaison': ShowContactLiaisonSheet,
  'show.contactReach': ShowContactReachSheet,
  'show.reminder': ShowReminderSheet,
  'show.flightInfo': ShowFlightInfoSheet,
  'show.venue': ShowVenueSheet,
  'show.artistLiaison': ShowArtistLiaisonSheet,
  'show.dayDetails': ShowDayDetailsSheet,
  'show.contact': ShowContactSheet,
  'show.checklist': ShowChecklistSheet,
  'show.notes': ShowNotesSheet,
  'show.timeline': ShowTimelineSheet,
  'show.timelineStep': ShowTimelineStepSheet,
  'show.timelineAdd': ShowTimelineAddSheet,
  'show.emergency': ShowEmergencySheet,
  'show.deal': ShowDealSheet,
  'show.expense': ShowExpenseSheet,
  'show.daySheet': ShowDaySheet,

  'itinerary.start': ItineraryStartSheet,
  'itinerary.newShow': ItineraryNewShowSheet,
  'itinerary.existingShow': ItineraryExistingShowSheet,
  'itinerary.sending': ItinerarySendingSheet,
  'itinerary.review': ItineraryReviewSheet,
  'itinerary.existingReview': ItineraryExistingReviewSheet,
  'itinerary.discard': ItineraryDiscardSheet,
  'itinerary.details': ItineraryDetailsSheet,

  'settings.accountType': SettingsAccountTypeSheet,
  'settings.homeAirport': SettingsHomeAirportSheet,
  'settings.profileName': SettingsProfileNameSheet,
  'settings.headerFrame': SettingsHeaderFrameSheet,
  'settings.currency': SettingsCurrencySheet,
  'settings.currencyAdd': SettingsCurrencyAddSheet,
  'settings.packing': SettingsPackingSheet,
  'auth.invite': AuthInviteSheet,
  'auth.people': OrgPeopleSheet,
  'auth.organisation': OrgHomeSheet,
  'auth.orgView': OrgViewSheet,
  'auth.account': AuthAccountSheet,

  'idea.showPicker': IdeaShowPickerSheet,
  'idea.tripPicker': IdeaTripPickerSheet,
  'idea.attach': IdeaAttachSheet,
  'idea.edit': IdeaEditSheet,
  'note.addChoice': NoteAddChoiceSheet,
  'note.moveFolder': NoteMoveFolderSheet,
  'trip.timelineOptions': TripTimelineOptionsSheet,
  'trip.edit': TripEditSheet,
  'trip.contacts': TripContactsSheet,
  'calendar.item': CalendarItemSheet,
  'calendar.block': CalendarBlockSheet,
  'calendar.upload': CalendarUploadSheet,
  'calendar.monthPick': CalendarMonthPickSheet,
  'boardingPass.details': BoardingPassSheet,

  'menu.event': EventMenuSheet,
  'menu.trip': TripMenuSheet,
  'invoice.pickShow': InvoicePickShowSheet,
  'invoice.addLine': InvoiceAddLineSheet,
  'invoice.meta': InvoiceMetaSheet,
  'invoice.billing': BillingDetailsSheet,
  'contact.view': ContactViewSheet,
  'contact.edit': ContactEditSheet,

  'home.widgets': HomeWidgetsSheet,

  'venue.booking': VenueBookingSheet,
  'venue.artist': VenueArtistSheet,
  'venue.profile': VenueProfileSheet,
  'venue.side': VenueSideSheet,
  'venue.roomSpec': VenueRoomSpecSheet,
  'venue.houseInfo': VenueHouseInfoSheet,
  'venue.item': VenueItemSheet,
  'venue.riderReply': VenueRiderReplySheet,
  'venue.guestLimit': VenueGuestLimitSheet,
  'venue.file': VenueFileSheet,
  'venue.closedNight': VenueClosedNightSheet,
});

export function resolveSheetBody(kind: any, props: any = {}){
  const Component = SHEET_KINDS[kind];
  return Component ? createElement(Component, props) : null;
}
