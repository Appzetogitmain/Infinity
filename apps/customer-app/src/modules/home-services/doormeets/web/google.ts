/* eslint-disable */
// @ts-nocheck -- a screen file of Doormeets as it is there; its data comes from ../bridge
import { drivingRoute, placeDetails, reverseGeocode, searchPlaces } from '../api/places';

// The parts of google.maps the pages call directly
const rad = (d: number) => (d * Math.PI) / 180;
export class LatLng {
  a: number; o: number;
  constructor(lat: any, lng?: any) { if (typeof lat === 'object') { const q = plain(lat); this.a = q.lat; this.o = q.lng; } else { this.a = Number(lat); this.o = Number(lng); } }
  lat() { return this.a; } lng() { return this.o; }
  toJSON() { return { lat: this.a, lng: this.o }; }
  equals(x: any) { return x && x.lat() === this.a && x.lng() === this.o; }
}
const num = (v: any): number => Number(v);
export const plain = (p: any) => (typeof p?.lat === 'function' ? { lat: Number(p.lat()), lng: Number(p.lng()) } : { lat: num(p?.lat), lng: num(p?.lng) });
class LatLngBounds {
  points: { lat: number; lng: number }[] = [];
  constructor(a?: any, b?: any) { if (a) this.extend(a); if (b) this.extend(b); }
  extend(p: any) { this.points.push(plain(p)); return this; }
  getCenter() { const n = this.points.length || 1; return new LatLng(this.points.reduce((s, p) => s + p.lat, 0) / n, this.points.reduce((s, p) => s + p.lng, 0) / n); }
  isEmpty() { return !this.points.length; }
}
const toResult = (p: any) => ({
  formatted_address: p.address,
  geometry: { location: new LatLng(p.lat, p.lng) },
  place_id: `${p.lat},${p.lng}`,
  address_components: [
    p.city && { long_name: p.city, short_name: p.city, types: ['locality', 'political'] },
    p.city && { long_name: p.city, short_name: p.city, types: ['administrative_area_level_2', 'political'] },
    p.state && { long_name: p.state, short_name: p.state, types: ['administrative_area_level_1', 'political'] },
    p.pincode && { long_name: p.pincode, short_name: p.pincode, types: ['postal_code'] },
    { long_name: 'India', short_name: 'IN', types: ['country', 'political'] },
  ].filter(Boolean),
});
class Geocoder {
  geocode(q: any, cb?: any) {
    const run = async () => {
      try {
        const at = q.location ?? q.latLng;
        const place = at ? await reverseGeocode(plain(at).lat, plain(at).lng) : await searchPlaces(q.address).then(r => (r[0] ? placeDetails(r[0].id) : undefined));
        const results = place?.address ? [toResult(place)] : [];
        cb?.(results, results.length ? 'OK' : 'ZERO_RESULTS');
        return { results };
      } catch {
        cb?.([], 'ERROR');
        return { results: [] };
      }
    };
    return run();
  }
}
export const distance = (a: any, b: any) => {
  const p = plain(a); const q = plain(b);
  const h = Math.sin(rad(q.lat - p.lat) / 2) ** 2 + Math.cos(rad(p.lat)) * Math.cos(rad(q.lat)) * Math.sin(rad(q.lng - p.lng) / 2) ** 2;
  return 12742000 * Math.asin(Math.sqrt(h));
};
const heading = (a: any, b: any) => {
  const p = plain(a); const q = plain(b); const d = rad(q.lng - p.lng);
  return (Math.atan2(Math.sin(d) * Math.cos(rad(q.lat)), Math.cos(rad(p.lat)) * Math.sin(rad(q.lat)) - Math.sin(rad(p.lat)) * Math.cos(rad(q.lat)) * Math.cos(d)) * 180) / Math.PI;
};
class DirectionsService {
  async route(q: any, cb?: any) {
    try {
      const r = await drivingRoute(plain(q.origin), plain(q.destination));
      const path = r.path.map(p => new LatLng(p));
      const bounds = new LatLngBounds();
      path.forEach(p => bounds.extend(p));
      const leg = { distance: { text: r.metersText, value: r.meters }, duration: { text: r.secondsText, value: r.seconds }, steps: [{ path }], start_location: path[0], end_location: path[path.length - 1] };
      const found = { routes: [{ legs: [leg], overview_path: path, bounds }] };
      cb?.(found, 'OK');
      return found;
    } catch {
      return this.straight(q, cb);
    }
  }
  // no answer from Google: a straight line, and the time estimated at 25 km/h
  straight(q: any, cb?: any) {
    const from = new LatLng(plain(q.origin)); const to = new LatLng(plain(q.destination));
    const m = distance(from, to) * 1.3; const min = Math.max(1, Math.round(m / 417));
    const leg = { distance: { text: m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(1)} km`, value: m }, duration: { text: `${min} min${min > 1 ? 's' : ''}`, value: min * 60 }, steps: [{ path: [from, to] }], start_location: from, end_location: to };
    const found = { routes: [{ legs: [leg], overview_path: [from, to], bounds: new LatLngBounds(from, to) }] };
    cb?.(found, 'OK');
    return found;
  }
}
export const googleMaps: any = {
  LatLng, LatLngBounds, Geocoder, DirectionsService, toResult,
  Size: class { constructor(public width: number, public height: number) {} }, Point: class { constructor(public x: number, public y: number) {} },
  TravelMode: { DRIVING: 'DRIVING' }, DirectionsStatus: { OK: 'OK' }, GeocoderStatus: { OK: 'OK' }, SymbolPath: { CIRCLE: 0, FORWARD_CLOSED_ARROW: 1 }, Animation: { DROP: 2, BOUNCE: 1 }, ControlPosition: {}, MapTypeId: { ROADMAP: 'roadmap' },
  geometry: { spherical: { computeDistanceBetween: distance, computeHeading: heading, interpolate: (a: any, b: any, f: number) => { const p = plain(a); const q = plain(b); return new LatLng(p.lat + (q.lat - p.lat) * f, p.lng + (q.lng - p.lng) * f); } } },
  event: { addListener: () => ({ remove() {} }), clearInstanceListeners() {}, trigger() {} },
  places: {},
};
