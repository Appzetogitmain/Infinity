/* eslint-disable */
// @ts-nocheck -- a screen file of Doormeets as it is there; its data comes from ../bridge
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import MapView, { Marker as NativeMarker, Polyline, PROVIDER_GOOGLE } from 'react-native-maps';
import { placeDetails, searchPlaces } from '../api/places';
import { SearchContext } from './elements';
import { googleMaps, LatLng, plain } from './google';
import { compute, rootText } from './styles';
import { useDark } from './theme';

// @react-google-maps/api, on the native Google map
export const useJsApiLoader = () => ({ isLoaded: true, loadError: undefined });
export const useLoadScript = useJsApiLoader;
const delta = (zoom: number) => 360 / 2 ** zoom;
const at = (p: any) => { const q = plain(p); return { latitude: q.lat, longitude: q.lng }; };

export const GoogleMap = ({ mapContainerStyle, center, defaultCenter, zoom, defaultZoom, onClick, onLoad, onDragStart, children, options }: any) => {
  const dark = useDark();
  const ref = useRef<any>(null);
  const state = useRef({ center: plain(center ?? defaultCenter ?? { lat: 21.46, lng: 80.196 }), zoom: zoom ?? defaultZoom ?? 14, heading: 0 });
  const map = useMemo(() => {
    const move = () => ref.current?.animateToRegion({ ...at(state.current.center), latitudeDelta: delta(state.current.zoom), longitudeDelta: delta(state.current.zoom) }, 350);
    return {
      panTo: (p: any) => { state.current.center = plain(p); move(); }, setCenter: (p: any) => { state.current.center = plain(p); move(); }, setZoom: (z: number) => { state.current.zoom = z; move(); },
      getZoom: () => state.current.zoom, getCenter: () => new LatLng(state.current.center), getHeading: () => state.current.heading, setHeading: (h: number) => { state.current.heading = h; }, getTilt: () => 0, setTilt() {}, moveCamera: (c: any) => { if (c.center) state.current.center = plain(c.center); if (c.zoom) state.current.zoom = c.zoom; move(); },
      fitBounds: (b: any, padding: any) => { const p = typeof padding === 'number' ? { top: padding, right: padding, bottom: padding, left: padding } : { top: 60, right: 60, bottom: 60, left: 60, ...padding }; if (b.points?.length) ref.current?.fitToCoordinates(b.points.map(at), { edgePadding: p, animated: true }); },
      setOptions() {}, addListener: () => ({ remove() {} }), getDiv: () => ({}), getBounds: () => null,
    };
  }, []);
  const lat = center ? plain(center).lat : undefined; const lng = center ? plain(center).lng : undefined;
  useEffect(() => { if (lat !== undefined && lng !== undefined && (lat !== state.current.center.lat || lng !== state.current.center.lng)) map.panTo({ lat, lng }); }, [lat, lng, map]);
  const style = compute(mapContainerStyle ?? {}, { dark, insetBottom: 0 }, rootText(dark)).view;
  return (
    <MapView
      ref={ref}
      provider={PROVIDER_GOOGLE}
      style={[styles.map, style]}
      initialRegion={{ ...at(state.current.center), latitudeDelta: delta(state.current.zoom), longitudeDelta: delta(state.current.zoom) }}
      onMapReady={() => onLoad?.(map)}
      onPanDrag={() => onDragStart?.()}
      onPress={e => onClick?.({ latLng: new LatLng(e.nativeEvent.coordinate.latitude, e.nativeEvent.coordinate.longitude) })}
      userInterfaceStyle="light" // the website's map is always light
      toolbarEnabled={false}
      scrollEnabled={options?.draggable !== false}>
      {children}
    </MapView>
  );
};
export const Marker = ({ position, draggable, onDragEnd, title, icon, onClick }: any) => {
  if (!position) return null;
  const url = typeof icon === 'string' ? icon : icon?.url;
  return <NativeMarker coordinate={at(position)} draggable={draggable} title={title} onPress={onClick} image={url && /^https?:/.test(url) ? { uri: url } : undefined} pinColor={url && !/^https?:/.test(url) ? '#0F766E' : undefined} onDragEnd={e => onDragEnd?.({ latLng: new LatLng(e.nativeEvent.coordinate.latitude, e.nativeEvent.coordinate.longitude) })} />;
};
export const MarkerF = Marker;
export const PolylineF = ({ path, options }: any) => (path?.length > 1 ? <Polyline coordinates={path.map(at)} strokeColor={options?.strokeColor} strokeWidth={(options?.strokeWeight ?? 4) * 0.7} /> : null);
export const DirectionsRenderer = () => null;
// The pages shift the drawing over its point with translate(-50%, -90%). A native marker is a picture of its
// box, so what is shifted out of the box would be cut off: the shift becomes the marker's anchor instead.
const unshift = (child: any): { anchor: { x: number; y: number }; child: any } => {
  if (!React.isValidElement(child)) return { anchor: { x: 0.5, y: 0.5 }, child };
  const props: any = child.props;
  const { transform, ...style } = { ...props.style, position: undefined };
  const classes = String(props.className ?? '').split(/\s+/);
  const moved = String(transform ?? '').match(/translate\(\s*-([\d.]+)%\s*,\s*-([\d.]+)%/);
  const by = (axis: string) => { const m = classes.map(c => c.match(new RegExp(`^-translate-${axis}-(?:1/(2)|\\[([\\d.]+)%\\]|(full))$`))).find(Boolean); return !m ? 0 : m[1] ? 0.5 : m[3] ? 1 : Number(m[2]) / 100; };
  const anchor = moved ? { x: Number(moved[1]) / 100, y: Number(moved[2]) / 100 } : { x: by('x'), y: by('y') };
  return { anchor, child: React.cloneElement(child as any, { style, className: classes.filter(c => !/^-translate-|^(absolute|relative|top-0|left-0)$/.test(c)).join(' ') }) };
};
const ROOM = 24; // drawings may reach outside their box: shadows, the circle around the rider
export const OverlayView: any = ({ position, children }: any) => {
  const [size, setSize] = useState({ w: 0, h: 0 });
  if (!position) return null;
  const { anchor, child } = unshift(React.Children.toArray(children)[0]);
  const inside = (part: number, whole: number) => (whole ? (ROOM + part * whole) / (whole + 2 * ROOM) : part);
  return (
    <NativeMarker coordinate={at(position)} anchor={{ x: inside(anchor.x, size.w), y: inside(anchor.y, size.h) }} tracksViewChanges>
      <View collapsable={false} style={styles.room}>
        <View collapsable={false} style={styles.overlay} onLayout={e => { const { width: w, height: h } = e.nativeEvent.layout; if (w !== size.w || h !== size.h) setSize({ w, h }); }}>{child}</View>
      </View>
    </NativeMarker>
  );
};
OverlayView.OVERLAY_MOUSE_TARGET = 'overlayMouseTarget';
OverlayView.FLOAT_PANE = 'floatPane';
OverlayView.MARKER_LAYER = 'markerLayer';

/** Address box: suggestions appear under the field, as Google's dropdown does on the web */
export const Autocomplete = ({ onLoad, onPlaceChanged, children }: any) => {
  const dark = useDark();
  const [results, setResults] = useState<{ id: string; text: string }[]>([]);
  const place = useRef<any>({});
  const near = useRef<any>(undefined);
  const latest = useRef(0);
  const loaded = useRef(false);
  useEffect(() => {
    if (loaded.current) return;
    loaded.current = true;
    onLoad?.({ getPlace: () => place.current, setBounds: (b: any) => { near.current = plain(b.getCenter()); }, setOptions() {}, addListener: () => ({ remove() {} }) });
  }, [onLoad]);
  const onText = async (text: string) => {
    const run = ++latest.current;
    if (text.trim().length < 3) return setResults([]);
    const found = await searchPlaces(text.trim(), near.current).catch(() => []);
    if (run === latest.current) setResults(found);
  };
  const changed = useRef(onPlaceChanged);
  changed.current = onPlaceChanged;
  const choose = async (id: string) => {
    latest.current++;
    setResults([]);
    try {
      const p = await placeDetails(id);
      place.current = { ...googleMaps.toResult(p), name: p.address };
      changed.current?.();
    } catch {
      // the field keeps the typed text
    }
  };
  const value = useMemo(() => ({ onText: (t: string) => { onText(t); } }), []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <SearchContext.Provider value={value}>
      {children}
      {results.length > 0 && (
        <View style={[styles.list, dark && styles.listDark]}>
          {results.map(r => <Pressable key={r.id} style={styles.item} onPress={() => choose(r.id)}><Text style={[styles.itemText, dark && styles.itemDark]}>📍 {r.text}</Text></Pressable>)}
        </View>
      )}
    </SearchContext.Provider>
  );
};
const styles = StyleSheet.create({
  map: { width: '100%', height: '100%' },
  room: { padding: ROOM },
  overlay: { alignItems: 'center', justifyContent: 'center' },
  list: { backgroundColor: '#FFFFFF', borderRadius: 6, marginTop: 4, elevation: 6 },
  listDark: { backgroundColor: '#18181B' },
  item: { paddingHorizontal: 12, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: '#D1D5DB' },
  itemText: { fontFamily: 'Inter-Regular', fontSize: 12, color: '#374151' },
  itemDark: { color: '#E5E7EB' },
});
