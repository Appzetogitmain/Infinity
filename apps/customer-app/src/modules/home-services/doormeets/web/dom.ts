/* eslint-disable */
// @ts-nocheck -- a screen file of Doormeets as it is there; its data comes from ../bridge
import { Alert, Dimensions, Linking, PermissionsAndroid, Share } from 'react-native';
import Clipboard from '@react-native-clipboard/clipboard';
import { phonePoint } from '../../../../PlaceSearch';
import RazorpayCheckout from 'react-native-razorpay';
import { API_BASE_URL, MAPS_API_KEY } from '../config';
import { storage } from '../storage';
import { reverseGeocode } from '../api/places';
import { evaluate } from '../utils/pricing';
import { activeHost } from './host';
import { currentPath, go } from './navigate';
import { googleMaps } from './google';
import { screen } from './styles';
import { toast } from './toast';

// The browser objects the website's code uses. They are imported by the generated files only;
// nothing is added to the global scope, so other libraries still see a native app.

type Any = Record<string, any>;

export const localStorage = {
  getItem: (k: string) => storage.getItem(k),
  setItem: (k: string, v: unknown) => storage.setItem(k, String(v)),
  removeItem: (k: string) => storage.removeItem(k),
  clear: () => storage.keys().forEach(k => storage.removeItem(k)),
  key: (i: number) => storage.keys()[i] ?? null,
  get length() { return storage.keys().length; },
};
const session = new Map<string, string>();
export const sessionStorage = {
  getItem: (k: string) => session.get(k) ?? null,
  setItem: (k: string, v: unknown) => { session.set(k, String(v)); },
  removeItem: (k: string) => { session.delete(k); },
  clear: () => session.clear(),
  key: (i: number) => [...session.keys()][i] ?? null,
  get length() { return session.size; },
};

export class Event { type: string; defaultPrevented = false; constructor(type: string) { this.type = type; } preventDefault() {} stopPropagation() {} }
export class CustomEvent extends Event { detail: any; constructor(type: string, init?: Any) { super(type); this.detail = init?.detail; } }

const listeners = new Map<string, Set<any>>();
const scrollHosts = new Map<any, any>();
const events = {
  addEventListener(type: string, fn: any) {
    if (type === 'scroll') {
      const host = activeHost;
      const l = () => fn({ type: 'scroll' });
      host.scrollListeners.add(l);
      scrollHosts.set(fn, () => host.scrollListeners.delete(l));
      return;
    }
    if (!listeners.has(type)) listeners.set(type, new Set());
    listeners.get(type)!.add(fn);
  },
  removeEventListener(type: string, fn: any) {
    if (type === 'scroll') { scrollHosts.get(fn)?.(); scrollHosts.delete(fn); return; }
    listeners.get(type)?.delete(fn);
  },
  dispatchEvent(e: any) { [...(listeners.get(e.type) ?? [])].forEach(fn => (fn.handleEvent ? fn.handleEvent(e) : fn(e))); return true; },
};

const SITE = API_BASE_URL.replace(/\/api$/, '');
const parts = () => { const [p, q = ''] = currentPath().split('?'); return { p, q: q ? `?${q}` : '' }; };
export const location: any = {
  get pathname() { return parts().p; },
  get search() { return parts().q; },
  get hash() { return ''; },
  get href() { return SITE + currentPath(); },
  set href(v: string) { if (/^(tel|mailto|sms|whatsapp|geo):/.test(v)) Linking.openURL(v).catch(() => {}); else go(v, { replace: true }); },
  origin: SITE, hostname: 'infinitysuperapp.com', host: 'infinitysuperapp.com', protocol: 'https:',
  assign: (v: string) => go(v), replace: (v: string) => go(v, { replace: true }), reload() {},
};
export const history: any = { replaceState() {}, pushState() {}, back: () => go(-1), length: 2, state: null };

const element = (): any => ({ style: {}, classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, setAttribute() {}, removeAttribute() {}, appendChild() {}, removeChild() {}, remove() {}, addEventListener() {}, removeEventListener() {}, querySelector: () => null, querySelectorAll: () => [], click() {}, contains: () => true });
const rootElement = { ...element(), getAttribute: (n: string) => (n === 'data-theme' && false ? 'dark' : null), get scrollHeight() { return 0; }, get clientHeight() { return Dimensions.get('window').height; }, get scrollTop() { return activeHost.scrollY; } };
export const document: any = {
  body: element(), documentElement: rootElement, head: element(), hidden: false, visibilityState: 'visible', title: '', cookie: '',
  getElementById: (id: string) => activeHost.ids.get(id) ?? null,
  querySelector: () => null, querySelectorAll: () => [], createElement: element, createTextNode: element,
  addEventListener() {}, removeEventListener() {},
};

// The place of the phone, asked for the way the rest of Infinity does it
const position = (ok: any, fail?: any) => {
  phonePoint().then(p => ok({ coords: { latitude: p.latitude, longitude: p.longitude, accuracy: 20 } }), () => fail?.({ code: 1, message: 'Location permission denied' }));
};
const watch = (ok: any, fail?: any) => { position(ok, fail); return setInterval(() => position(ok), 15000); };
export const navigator: any = {
  userAgent: 'InfinityAndroid', onLine: true, language: 'en-IN', vibrate() {}, platform: 'Android',
  geolocation: { getCurrentPosition: position, watchPosition: watch, clearWatch: (id: any) => clearInterval(id) },
  clipboard: { writeText: async (t: string) => Clipboard.setString(t) },
  share: (d: Any) => Share.share({ message: [d.text ?? d.title, d.url].filter(Boolean).join(' ') }),
  permissions: { query: async () => ({ state: (await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION)) ? 'granted' : 'prompt', addEventListener() {}, removeEventListener() {} }) },
};

export const confirm = (message: string) => new Promise<boolean>(resolve => Alert.alert('Infinity', message, [{ text: 'Cancel', style: 'cancel', onPress: () => resolve(false) }, { text: 'OK', onPress: () => resolve(true) }], { cancelable: true, onDismiss: () => resolve(false) }));
export const alert = (message: string) => Alert.alert('Infinity', String(message));

// The payment key always comes from the server's own answer (see rememberKey), never from the app
let paymentKey = '';
export const rememberKey = (key: unknown) => { if (typeof key === 'string' && key.startsWith('rzp_')) paymentKey = key; };
class Razorpay {
  options: Any;
  failed?: (r: any) => void;
  constructor(options: Any) { this.options = options; }
  on(event: string, fn: any) { if (event === 'payment.failed') this.failed = fn; }
  close() {}
  open() {
    const { handler, modal, ...options } = this.options;
    const key = paymentKey || options.key;
    if (!String(key).startsWith('rzp_')) { toast.error('Online payment is not available right now'); modal?.ondismiss?.(); return; }
    RazorpayCheckout.open({ ...options, key }).then(
      r => handler?.(r),
      e => {
        const description = e?.error?.description ?? e?.description;
        // the native sheet reports closing it and a failed payment the same way
        if (this.failed && description && !/cancel/i.test(String(description)) && description !== 'undefined') this.failed({ error: { description } });
        modal?.ondismiss?.();
      },
    );
  }
}

export const requestIdleCallback = (fn: any) => setTimeout(() => fn({ didTimeout: false, timeRemaining: () => 10 }), 1);
export const cancelIdleCallback = (id: any) => clearTimeout(id);
export const getComputedStyle = () => ({ getPropertyValue: () => '' });
export const google = { maps: googleMaps };

export const window: any = {
  ...events, localStorage, sessionStorage, location, history, document, navigator, google, Razorpay, CustomEvent, Event, alert, confirm, requestIdleCallback, cancelIdleCallback, getComputedStyle,
  get scrollY() { return activeHost.scrollY; }, get pageYOffset() { return activeHost.scrollY; },
  get innerWidth() { return Dimensions.get('window').width; }, get innerHeight() { return Dimensions.get('window').height - screen.bars; },
  scrollTo: (a: any, b?: number) => { const o = typeof a === 'object' ? a : { top: b ?? 0 }; activeHost.scroll?.scrollTo({ y: Math.max(0, o.top ?? 0), animated: o.behavior === 'smooth' }); },
  open: (url: string) => { if (url) Linking.openURL(url.startsWith('/') ? SITE + url : url).catch(() => {}); return null; },
  matchMedia: (q: string) => ({ matches: /dark/.test(q) ? false : /max-width/.test(q), addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }),
  setTimeout, clearTimeout, setInterval, clearInterval, requestAnimationFrame: (f: any) => requestAnimationFrame(f), cancelAnimationFrame: (i: any) => cancelAnimationFrame(i),
};
window.window = window;

class Observer { observe() {} unobserve() {} disconnect() {} takeRecords() { return []; } }
export const ResizeObserver = Observer;
export const MutationObserver = Observer;
export const IntersectionObserver = class extends Observer {
  cb: any;
  constructor(cb: any) { super(); this.cb = cb; }
  observe(target?: any) { setTimeout(() => this.cb([{ isIntersecting: true, intersectionRatio: 1, target }], this), 0); }
};
// loading pictures ahead: natively there is nothing to wait for
export const Image = class { url = ''; onload: any; onerror: any; get src() { return this.url; } set src(v: string) { this.url = v; setTimeout(() => this.onload?.(), 0); } };
export const Audio = class { play() { return Promise.resolve(); } pause() {} load() {} };
export const FileReader = class { result: any; onload: any; onloadend: any; readAsDataURL(f: any) {
  if (!f?.uri) { // something downloaded, not a picked photo
    const real = new globalThis.FileReader();
    real.onloadend = () => { this.result = real.result; this.onload?.({ target: this }); this.onloadend?.({ target: this }); };
    real.readAsDataURL(f);
    return;
  }
  this.result = f.uri; setTimeout(() => { this.onload?.({ target: this }); this.onloadend?.({ target: this }); }, 0); } };
export const URL: any = class { constructor(u: string) { return new (globalThis as any).URL(u); } static createObjectURL(f: any) { return f?.uri ?? ''; } static revokeObjectURL() {} };
export const HTMLElement = class {};
export const Node = { TEXT_NODE: 3, ELEMENT_NODE: 1 };
export const File = class { uri: any; name: string; type: string; constructor(p: any[], name: string, o: Any = {}) { this.uri = p?.[0]?.uri; this.name = name; this.type = o.type; } };
export const Blob = class { uri: any; constructor(p: any[]) { this.uri = p?.[0]?.uri; } };
export const DataTransfer = class {};

/** Admin price formulas are evaluated with new Function(...) on the web; only arithmetic is allowed here */
export const Function: any = function (this: any, ...args: string[]) {
  const body = args[args.length - 1].replace(/^\s*return\s*/, '').replace(/;?\s*$/, '');
  return () => evaluate(body);
};

export class URLSearchParams {
  list: [string, string][] = [];
  constructor(init?: any) {
    if (!init) return;
    if (typeof init === 'string') init.replace(/^\?/, '').split('&').filter(Boolean).forEach(p => { const [k, v = ''] = p.split('='); this.list.push([decodeURIComponent(k), decodeURIComponent(v.replace(/\+/g, ' '))]); });
    else if (Array.isArray(init)) init.forEach(([k, v]) => this.append(k, v));
    else if (init instanceof URLSearchParams) this.list = [...init.list];
    else Object.entries(init).forEach(([k, v]) => this.append(k, v));
  }
  append(k: string, v: unknown) { this.list.push([k, String(v)]); }
  set(k: string, v: unknown) { this.delete(k); this.append(k, v); }
  get(k: string) { return this.list.find(x => x[0] === k)?.[1] ?? null; }
  getAll(k: string) { return this.list.filter(x => x[0] === k).map(x => x[1]); }
  has(k: string) { return this.list.some(x => x[0] === k); }
  delete(k: string) { this.list = this.list.filter(x => x[0] !== k); }
  forEach(f: (v: string, k: string) => void) { this.list.forEach(([k, v]) => f(v, k)); }
  entries() { return this.list[Symbol.iterator](); }
  [Symbol.iterator]() { return this.list[Symbol.iterator](); }
  toString() { return this.list.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&'); }
}
window.URLSearchParams = URLSearchParams;

/** Google's address lookup is answered by the phone's own geocoder */
export const fetch = async (url: any, options?: any): Promise<any> => {
  const m = String(url).match(/maps\.googleapis\.com\/maps\/api\/geocode\/json\?latlng=(-?[\d.]+),(-?[\d.]+)/);
  // an address without a site is one on the website
  if (!m) return globalThis.fetch(typeof url === 'string' && url.startsWith('/') ? SITE + url : url, options);
  const result = geocodeResult(await reverseGeocode(Number(m[1]), Number(m[2])));
  return { ok: true, status: 200, json: async () => (result ? { status: 'OK', results: [result] } : { status: 'ZERO_RESULTS', results: [] }) };
};
const geocodeResult = (p: any) => (p.address ? googleMaps.toResult(p) : null);

const values: Any = {
  VITE_API_BASE_URL: API_BASE_URL, VITE_GOOGLE_MAPS_API_KEY: MAPS_API_KEY, VITE_ENABLE_MAP_SIMULATION: 'false', MODE: 'production', PROD: true, DEV: false, BASE_URL: '/',
  // pages only check that a key exists; Razorpay above uses the server's
  get VITE_RAZORPAY_KEY_ID() { return paymentKey || 'from-server'; },
};
export const env = values;
