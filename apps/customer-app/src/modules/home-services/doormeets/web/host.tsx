/* eslint-disable */
// @ts-nocheck -- a screen file of Doormeets as it is there; its data comes from ../bridge
import React, { createContext, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { rootText, screen, TextStyle, themeColor } from './styles';
import { useDark } from './theme';

// One Host per page. It owns the page scroll and everything the web page puts above it
// (position: fixed / sticky, and portals to document.body).
type Item = { id: number; z: number; back: boolean; node: React.ReactNode };
export class HostState {
  items: Item[] = [];
  listeners = new Set<() => void>();
  ids = new Map<string, any>();
  scroll: any = null;
  scrollY = 0;
  top = 0;
  scrollListeners = new Set<() => void>();
  refresh?: () => unknown;
  onRefreshChange = () => {};
  set(id: number, z: number, node: React.ReactNode, back = false) {
    const found = this.items.find(i => i.id === id);
    if (found) { found.z = z; found.node = node; } else this.items.push({ id, z, node, back });
    this.items = [...this.items].sort((a, b) => a.z - b.z || a.id - b.id);
    this.emit();
  }
  remove(id: number) {
    this.items = this.items.filter(i => i.id !== id);
    this.emit();
  }
  emit() { this.listeners.forEach(l => l()); }
}
/** false on a page that lies under another one */
export const FrontContext = createContext(true);
export const HostContext = createContext<HostState>(new HostState());
/** true inside a fixed element or portal, where "fixed" means "absolute in that layer" */
export const LayerContext = createContext(false);
export const TextContext = createContext<TextStyle & { inText?: boolean }>(rootText(false));
export type Mode = 'block' | 'row' | 'column' | 'grid';
export const LayoutContext = createContext<Mode>('block');
/** true when the parent has a height of its own, so flex-1 can fill it */
export const HeightContext = createContext(false);

let nextId = 1;
export const Overlay = ({ z = 0, back, children }: { z?: number; back?: boolean; children: React.ReactNode }) => {
  const host = useContext(HostContext);
  const id = useRef(0);
  if (!id.current) id.current = nextId++;
  useLayoutEffect(() => { host.set(id.current, z, children, back); });
  useLayoutEffect(() => () => host.remove(id.current), [host]);
  return null;
};

/** Fixed decoration with z-index 0 or less belongs behind the page, the rest in front */
const Layers = ({ host, behind }: { host: HostState; behind?: boolean }) => {
  const [, tick] = useState(0);
  useLayoutEffect(() => {
    const l = () => tick(n => n + 1);
    host.listeners.add(l);
    l();
    return () => { host.listeners.delete(l); };
  }, [host]);
  return (
    <LayerContext.Provider value>
      {host.items.filter(i => (i.z <= 0 && i.back) === !!behind).map(i => <React.Fragment key={i.id}>{i.node}</React.Fragment>)}
    </LayerContext.Provider>
  );
};

export let activeHost: HostState = new HostState();
export const setActiveHost = (h: HostState) => { activeHost = h; };

export const Page = ({ children, focused }: { children: React.ReactNode; focused: boolean }) => {
  const dark = useDark();
  const insets = useSafeAreaInsets();
  const host = useRef<HostState>(null);
  if (!host.current) host.current = new HostState();
  const h = host.current;
  const [refresh, setRefresh] = useState(false);
  const [canRefresh, setCanRefresh] = useState(false);
  h.top = insets.top;
  screen.bars = insets.top + insets.bottom;
  h.onRefreshChange = () => setCanRefresh(!!h.refresh);
  if (focused) setActiveHost(h);
  useEffect(() => { if (focused) setActiveHost(h); }, [focused, h]);
  return (
    <FrontContext.Provider value={focused}>
    <HostContext.Provider value={h}>
      <TextContext.Provider value={rootText(dark)}>
        <LayoutContext.Provider value="block">
          {/* like a browser window, the page lies between the status bar and the phone's own buttons */}
          <View style={[styles.flex, { backgroundColor: themeColor('--background', dark), paddingBottom: insets.bottom }]}>
          <KeyboardAvoidingView behavior="padding" style={[styles.flex, { paddingTop: insets.top }]}>
            <View style={styles.flex}>
              <Layers host={h} behind />
              <ScrollView
                ref={r => { h.scroll = r; }}
                style={styles.flex}
                contentContainerStyle={styles.grow}
                keyboardShouldPersistTaps="handled"
                nestedScrollEnabled
                scrollEventThrottle={32}
                onScroll={e => { h.scrollY = e.nativeEvent.contentOffset.y; h.scrollListeners.forEach(l => l()); }}
                refreshControl={canRefresh ? <RefreshControl refreshing={refresh} colors={['#0F766E']} onRefresh={async () => { setRefresh(true); try { await h.refresh?.(); } finally { setRefresh(false); } }} /> : undefined}>
                {children}
              </ScrollView>
              <Layers host={h} />
            </View>
          </KeyboardAvoidingView>
          </View>
        </LayoutContext.Provider>
      </TextContext.Provider>
    </HostContext.Provider>
    </FrontContext.Provider>
  );
};

const styles = StyleSheet.create({ flex: { flex: 1 }, grow: { flexGrow: 1 } });
