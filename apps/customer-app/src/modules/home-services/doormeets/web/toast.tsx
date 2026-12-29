/* eslint-disable */
// @ts-nocheck -- a screen file of Doormeets as it is there; its data comes from ../bridge
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { TextContext } from './host';
import { rootText } from './styles';
import { translate, useLanguage } from './translate';

// react-hot-toast with the options set in the website's App.jsx
type Item = { id: string; type: 'blank' | 'success' | 'error' | 'loading'; message: any; icon?: any; until: number };
let items: Item[] = [];
let notify = () => {};
let n = 0;
const add = (type: Item['type'], message: any, o: any = {}) => {
  const id = String(o.id ?? `t${++n}`);
  const duration = o.duration ?? { blank: 2000, success: 1000, error: 2000, loading: Infinity }[type];
  const item = { id, type, message, icon: o.icon, until: Date.now() + Math.max(duration, type === 'success' ? 1500 : 0) };
  items = items.some(i => i.id === id) ? items.map(i => (i.id === id ? item : i)) : [...items, item].slice(-4);
  notify();
  return id;
};
type Toast = ((m: any, o?: any) => string) & { success: (m: any, o?: any) => string; error: (m: any, o?: any) => string; loading: (m: any, o?: any) => string; dismiss: (id?: string) => void; remove: (id?: string) => void; promise: (p: Promise<any>, m: any) => Promise<any>; custom: (m: any, o?: any) => string };
export const toast = ((m: any, o?: any) => add('blank', m, o)) as Toast;
toast.success = (m, o) => add('success', m, o);
toast.error = (m, o) => add('error', m, o);
toast.loading = (m, o) => add('loading', m, o);
toast.custom = (m, o) => add('blank', m, o);
toast.dismiss = id => { items = id ? items.filter(i => i.id !== id) : []; notify(); };
toast.remove = toast.dismiss;
toast.promise = (p, m) => { const id = toast.loading(m.loading); p.then(r => toast.success(typeof m.success === 'function' ? m.success(r) : m.success, { id }), e => toast.error(typeof m.error === 'function' ? m.error(e) : m.error, { id })); return p; };
export default toast;
export const Toaster = () => null;

export const ToastHost = () => {
  const [, tick] = useState(0);
  const insets = useSafeAreaInsets();
  const language = useLanguage();
  useEffect(() => {
    notify = () => tick(x => x + 1);
    const timer = setInterval(() => { if (items.some(i => i.until < Date.now())) { items = items.filter(i => i.until >= Date.now()); notify(); } }, 250);
    return () => { notify = () => {}; clearInterval(timer); };
  }, []);
  if (!items.length) return null;
  return (
    <View pointerEvents="none" style={[styles.wrap, { top: insets.top + 16 }]}>
      <TextContext.Provider value={{ ...rootText(true), color: '#FFFFFF' }}>
        {items.map(i => (
          <View key={i.id} style={styles.toast}>
            {i.icon ? (typeof i.icon === 'string' ? <Text style={styles.icon}>{i.icon}</Text> : i.icon)
              : i.type === 'loading' ? <ActivityIndicator size="small" color="#BBBBBB" />
              : i.type !== 'blank' ? <View style={[styles.dot, { backgroundColor: i.type === 'success' ? '#61D345' : '#FF4B4B' }]}><Text style={styles.mark}>{i.type === 'success' ? '✓' : '✕'}</Text></View> : null}
            {typeof i.message === 'string' || typeof i.message === 'number' ? <Text style={styles.text}>{translate(String(i.message), language)}</Text> : <View style={styles.shrink}>{i.message}</View>}
          </View>
        ))}
      </TextContext.Provider>
    </View>
  );
};
const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 16, right: 16, alignItems: 'center', gap: 8, zIndex: 999999, elevation: 30 },
  toast: { flexDirection: 'row', alignItems: 'center', gap: 10, maxWidth: 350, backgroundColor: '#333333', borderRadius: 10, paddingVertical: 12, paddingHorizontal: 20, elevation: 6 },
  text: { flexShrink: 1, fontFamily: 'Inter-Regular', fontSize: 15, lineHeight: 20, color: '#FFFFFF' },
  shrink: { flexShrink: 1 },
  icon: { fontSize: 16 },
  dot: { width: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  mark: { color: '#FFFFFF', fontSize: 11, lineHeight: 14, fontWeight: 'bold' },
});
