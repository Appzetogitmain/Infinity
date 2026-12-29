/* eslint-disable */
// @ts-nocheck -- a screen file of Doormeets as it is there; its data comes from ../bridge
import React, { createContext, useContext, useEffect, useRef } from 'react';
import { HostContext, HostState } from './host';

// The phone's back button closes an open popup the way its own cross, arrow or dark background does.
type Press = (e: any) => void;
type Exit = { seq: number; clear: boolean; press: () => Press | undefined };
type Layer = { host: HostState; z: number; seq: number; at: number; covers: boolean; press?: Press; exits: Exit[] };

let count = 0;
const layers = new Set<Layer>();
const Inside = createContext<Layer | null>(null);

/** Around every fixed element; `covers` = it fills the screen, so it is a popup or the background of one */
export const PopupLayer = ({ z, covers, press, children }: { z: number; covers: boolean; press?: Press; children: React.ReactNode }) => {
  const host = useContext(HostContext);
  const outer = useContext(Inside);
  const own = useRef<Layer>(null);
  own.current ??= { host, z, seq: ++count, at: Date.now(), covers, exits: [] };
  Object.assign(own.current, { host, z: outer ? outer.z + Math.max(0, z) / 1e7 : z, press });
  if (covers && !own.current.covers) Object.assign(own.current, { seq: ++count, at: Date.now() });
  own.current.covers = covers;
  useEffect(() => { const l = own.current!; layers.add(l); return () => { layers.delete(l); }; }, []);
  return <Inside.Provider value={own.current}>{children}</Inside.Provider>;
};

/** In every button that looks like it closes something; `clear` = a cross or arrow rather than the word Cancel */
export const ExitMark = ({ press, clear }: { press: Press; clear: boolean }) => {
  const layer = useContext(Inside);
  const latest = useRef<Press | undefined>(press);
  latest.current = press;
  useEffect(() => {
    if (!layer) return;
    const exit: Exit = { seq: ++count, clear, press: () => latest.current };
    layer.exits.push(exit);
    return () => { layer.exits = layer.exits.filter(e => e !== exit); };
  }, [layer, clear]);
  return null;
};

export const closePopup = (host: HostState): boolean => {
  const all = [...layers].filter(l => l.host === host).sort((a, b) => a.z - b.z || a.seq - b.seq);
  let first = all.length - 1;
  while (first >= 0 && !all[first].covers) first--;
  if (first < 0) return false;
  const top = all[first];
  // the dark background is often an element of its own, opened together with the popup
  const before = all.slice(0, first).filter(l => l.covers && Math.abs(l.at - top.at) < 150).reverse();
  const popup = [...all.slice(first).reverse(), ...before];
  const exit = (clear: boolean) => { for (const l of popup) { const e = l.exits.find(x => x.clear === clear); if (e) return e.press(); } return undefined; };
  const press = exit(true) ?? popup.find(l => l.press)?.press ?? exit(false);
  if (!press) return false;
  const target = {};
  press({ target, currentTarget: target });
  return true;
};
