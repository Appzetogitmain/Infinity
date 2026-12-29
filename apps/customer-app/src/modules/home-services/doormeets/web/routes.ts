/* eslint-disable */
// @ts-nocheck -- a screen file of Doormeets as it is there; its data comes from ../bridge
import React, { lazy } from 'react';

// A page is read when it is first opened, so opening the app does not wait for them all. With require() the pages are
// part of the app itself; import() would load each from the development server at its first tap.
// Same table as the website's modules/user/routes/index.jsx
const P = {
  Home: lazy(async () => require('../web-app/modules/user/pages/Home')),
  Categories: lazy(async () => require('../web-app/modules/user/pages/PremiumCategoriesPage')),
  Category: lazy(async () => require('../web-app/modules/user/pages/PremiumCategoryPage')),
  Brand: lazy(async () => require('../web-app/modules/user/pages/PremiumBrandPage')),
  Service: lazy(async () => require('../web-app/modules/user/pages/PremiumServiceDetailPage')),
  Interior: lazy(async () => require('../web-app/modules/user/pages/InteriorStorefront')),
  InteriorSub: lazy(async () => require('../web-app/modules/user/pages/InteriorSubCategories')),
  InteriorAll: lazy(async () => require('../web-app/modules/user/pages/AllInteriorCategories')),
  InteriorMaster: lazy(async () => require('../web-app/modules/user/pages/InteriorCatalog/MasterProductPage')),
  InteriorProduct: lazy(async () => require('../web-app/modules/user/pages/InteriorCatalog/ProductPage')),
  InteriorElement: lazy(async () => require('../web-app/modules/user/pages/InteriorCatalog/ElementPage')),
  SelectLocation: lazy(async () => require('../web-app/modules/user/pages/SelectLocation')),
  AboutExpert: lazy(async () => require('../web-app/modules/user/pages/AboutCleaningExpert')),
  Cancellation: lazy(async () => require('../web-app/modules/user/pages/CancellationPolicy')),
  Privacy: lazy(async () => require('../web-app/modules/user/pages/PrivacyPolicy')),
  Terms: lazy(async () => require('../web-app/modules/user/pages/TermsAndConditions')),
  Support: lazy(async () => require('../web-app/components/common/PublicSupport')),
  Rewards: lazy(async () => require('../web-app/modules/user/pages/Rewards')),
  Account: lazy(async () => require('../web-app/modules/user/pages/Account')),
  Cart: lazy(async () => require('../web-app/modules/user/pages/Checkout')),
  MyBookings: lazy(async () => require('../web-app/modules/user/pages/MyBookings')),
  Booking: lazy(async () => require('../web-app/modules/user/pages/BookingDetails')),
  Track: lazy(async () => require('../web-app/modules/user/pages/BookingTrack')),
  Reschedule: lazy(async () => require('../web-app/modules/user/pages/RescheduleBooking')),
  Confirmation: lazy(async () => require('../web-app/modules/user/pages/BookingConfirmation')),
  Addresses: lazy(async () => require('../web-app/modules/user/pages/ManageAddresses')),
  Plans: lazy(async () => require('../Plans')),
  Wallet: lazy(async () => require('../../HomeWallet')),
  MyRating: lazy(async () => require('../web-app/modules/user/pages/MyRating')),
  Notifications: lazy(async () => require('../../Notices')),
  Help: lazy(async () => require('../web-app/modules/user/pages/HelpSupport')),
  Tickets: lazy(async () => require('../web-app/modules/user/pages/SupportTickets')),
};
export type PageName = keyof typeof P;
/** `isOwn`: a page in the look of Infinity, which brings its own top and scroll. */
type Route = { path: string; page?: PageName; to?: string; login?: boolean; isOwn?: boolean; props?: object };
export const routes: Route[] = [
  { path: '/user/home', page: 'Home' },
  { path: '/user/categories', page: 'Categories' },
  { path: '/user/category/:slug', page: 'Category' },
  { path: '/user/brand/:slug', page: 'Brand' },
  { path: '/user/service/:slug', page: 'Service' },
  { path: '/user/interior', page: 'Interior' },
  { path: '/user/interior-services', page: 'Interior' },
  { path: '/user/interior-categories', page: 'InteriorAll' },
  { path: '/user/interior/master/:slug', page: 'InteriorMaster' },
  { path: '/user/interior/product/:id', page: 'InteriorProduct' },
  { path: '/user/interior/element/:id', page: 'InteriorElement' },
  { path: '/user/interior/:slug', page: 'InteriorSub' },
  { path: '/user/select-location', page: 'SelectLocation' },
  { path: '/user/contact', to: '/user/help-support' },
  { path: '/user/about', page: 'AboutExpert' },
  { path: '/user/about-cleaning-expert', page: 'AboutExpert' },
  { path: '/user/cancellation-policy', page: 'Cancellation' },
  { path: '/user/privacy-policy', page: 'Privacy' },
  { path: '/user/terms-and-conditions', page: 'Terms' },
  { path: '/user/support', page: 'Support', props: { app: 'user' } },
  { path: '/user/rewards', page: 'Rewards', login: true },
  { path: '/user/account', page: 'Account', login: true },
  { path: '/user/cart', page: 'Cart', login: true },
  { path: '/user/checkout', to: '/user/cart' },
  { path: '/user/my-bookings', page: 'MyBookings', login: true },
  { path: '/user/bookings', to: '/user/my-bookings' },
  { path: '/user/booking/:id', page: 'Booking', login: true },
  { path: '/user/booking/:id/track', page: 'Track', login: true },
  { path: '/user/reschedule-booking/:id', page: 'Reschedule', login: true },
  { path: '/user/booking-confirmation/:id', page: 'Confirmation', login: true },
  { path: '/user/settings', to: '/user/account' },
  { path: '/user/manage-addresses', page: 'Addresses', login: true },
  { path: '/user/wallet', page: 'Wallet', login: true, isOwn: true },
  { path: '/user/my-plan', page: 'Plans', login: true },
  { path: '/user/my-plan/:id', to: '/user/my-plan' },
  { path: '/user/my-rating', page: 'MyRating', login: true },
  { path: '/user/notifications', page: 'Notifications', login: true, isOwn: true },
  { path: '/user/help-support', page: 'Help', login: true },
  { path: '/user/support-tickets', page: 'Tickets', login: true },
];
export const loadPage = (name: PageName): React.ComponentType<any> => P[name];

export const matchRoute = (path: string): { route: Route; params: Record<string, string> } => {
  const parts = path.split('?')[0].replace(/\/+$/, '').split('/');
  for (const route of routes) {
    const want = route.path.split('/');
    if (want.length !== parts.length) continue;
    const params: Record<string, string> = {};
    if (want.every((w, i) => (w.startsWith(':') ? ((params[w.slice(1)] = decodeURIComponent(parts[i])), true) : w === parts[i]))) return { route, params };
  }
  return { route: routes[0], params: {} };
};
