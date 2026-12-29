/* eslint-disable */
// @ts-nocheck -- a screen file of Doormeets as it is there; its data comes from ../bridge
import React from 'react';
import { DragX, W } from './elements';

// framer-motion: elements appear in their final state (entrance animations are skipped)
const still = (animate: any) => {
  if (!animate || typeof animate !== 'object' || Array.isArray(animate)) return undefined;
  const style: any = {};
  const transform: string[] = [];
  for (const k in animate) {
    const v = animate[k];
    if (Array.isArray(v) || k === 'transition') continue;
    if (k === 'x' || k === 'y') { if (v && v !== '0%') transform.push(`translate${k.toUpperCase()}(${typeof v === 'number' ? `${v}px` : v})`); }
    else if (k === 'scale') { if (v !== 1) transform.push(`scale(${v})`); }
    else if (k === 'rotate') { if (v) transform.push(`rotate(${v}deg)`); }
    else if (['opacity', 'height', 'width', 'backgroundColor', 'color', 'borderColor'].includes(k)) style[k] = v;
  }
  if (transform.length) style.transform = transform.join(' ');
  return style;
};
const DROP = ['initial', 'animate', 'exit', 'transition', 'variants', 'whileHover', 'whileTap', 'whileInView', 'viewport', 'layout', 'layoutId', 'drag', 'dragConstraints', 'dragElastic', 'dragSnapToOrigin', 'dragMomentum', 'onDragEnd', 'onDragStart', 'onDrag', 'onAnimationComplete', 'custom', 'onHoverStart', 'onHoverEnd'];
const cache: Record<string, any> = {};
const make = (tag: string) => {
  const M = (props: any) => {
    const rest: any = {};
    for (const k in props) if (!DROP.includes(k)) rest[k] = props[k];
    const s = still(props.animate);
    const style = { ...s, ...props.style };
    // motion values used as styles
    for (const k in style) if (style[k]?.get) style[k] = style[k].get();
    if (style.x !== undefined || style.y !== undefined) { delete style.x; delete style.y; }
    const el = React.createElement(W[tag], { ...rest, style });
    return props.drag === 'x' ? <DragX constraints={props.dragConstraints} snapBack={props.dragSnapToOrigin} onDragEnd={props.onDragEnd}>{el}</DragX> : el;
  };
  (M as any).__tag = tag;
  return M;
};
export const motion: any = new Proxy(cache, { get: (c, tag: string) => (c[tag] ??= make(tag)) });

export const AnimatePresence = ({ children }: any) => <>{children}</>;
(AnimatePresence as any).__fragment = true;
export const useMotionValue = (v: any) => React.useRef({ get: () => v, set(n: any) { v = n; }, on: () => () => {} }).current;
export const useTransform = (_v: any, _i: any, out: any[]) => React.useRef({ get: () => out?.[0], set() {}, on: () => () => {} }).current;
