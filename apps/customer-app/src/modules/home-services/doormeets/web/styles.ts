/* eslint-disable */
// @ts-nocheck -- a screen file of Doormeets as it is there; its data comes from ../bridge
import { Dimensions } from 'react-native';
import data from './classes.json';
import letters from './letters.json';

export type Any = Record<string, any>;
type Entry = { o: number } & Record<string, Any>;
const classes = (data as any).classes as Record<string, Entry>;
const themes = (data as any).themes as { light: Record<string, string>; dark: Record<string, string> };

/** What a web element passes down to the text inside it */
export type TextStyle = {
  color: string;
  size: number;
  /** <= 4 is a multiple of the font size, otherwise px */
  leading: number;
  weight: number;
  family: string;
  align?: 'left' | 'center' | 'right';
  tracking?: string | number;
  transform?: string;
  italic?: boolean;
  nowrap?: boolean;
  lines?: number;
  pre?: boolean;
};
const roots = [false, true].map((dark): TextStyle => ({ color: themes[dark ? 'dark' : 'light']['--text-primary'], size: 15, leading: 1.5, weight: 400, family: 'Inter' }));
export const rootText = (dark: boolean): TextStyle => roots[dark ? 1 : 0];

export type Env = { dark: boolean; insetBottom: number };
export type Computed = {
  view: Any;
  text: Partial<TextStyle> & { decoration?: string };
  display?: string;
  position?: string;
  columns?: number;
  span?: number;
  /** margin between children: [vertical, horizontal] */
  childGap?: [number, number];
  divide?: { width: number; color?: string; x?: boolean };
  scrollX?: boolean;
  scrollY?: boolean;
  fit?: string;
  fill?: string;
  stroke?: string;
  strokeWidth?: number;
  placeholder?: string;
  has: (key: string) => boolean;
};

/** Height of the status bar and navigation buttons together, which 100vh does not include */
export const screen = { bars: 0 };

const camel = (k: string) => (k.startsWith('--') ? k : k.replace(/^-/, '').replace(/-([a-z])/g, (_, c) => c.toUpperCase()));
const fontWeights: Record<string, number> = { normal: 400, bold: 700, bolder: 700, lighter: 300 };

const alpha = (color: string, percent: number) => {
  if (/^#[0-9a-f]{6}$/i.test(color)) return color + Math.round(percent * 2.55).toString(16).padStart(2, '0');
  return color;
};
const vars = (v: string, env: Env): string =>
  v.replace(/var\((--[\w-]+)(?:,\s*([^()]*(?:\([^()]*\))?[^()]*))?\)(?:\/([\d.]+))?/g, (_, name, fallback, percent) => {
    if (name === '--bottom-bar-pb') return `${Math.max(10, env.insetBottom)}px`;
    const c = themes[env.dark ? 'dark' : 'light'][name] ?? fallback ?? 'transparent';
    return percent ? alpha(c, Number(percent)) : c;
  });

/** px number, '50%' or 'auto' */
export const length = (value: unknown, env: Env, font = 15): number | string | undefined => {
  if (typeof value === 'number') return value;
  if (typeof value !== 'string') return undefined;
  const v = vars(value.trim(), env);
  if (v === 'auto' || /^-?[\d.]+%$/.test(v)) return v;
  if (/^(fit|max|min)-content$|^none$|^initial$|^unset$/.test(v)) return undefined;
  const { width, height: full } = Dimensions.get('window');
  const height = full - screen.bars;
  const px = v
    .replace(/env\(safe-area-inset-bottom[^)]*\)/g, `${env.insetBottom}`)
    .replace(/env\([^)]*\)/g, '0')
    .replace(/(-?[\d.]+)d?vh/g, (_, n) => String((n * height) / 100))
    .replace(/(-?[\d.]+)d?vw/g, (_, n) => String((n * width) / 100))
    .replace(/(-?[\d.]+)rem/g, (_, n) => String(n * 15))
    .replace(/(-?[\d.]+)em/g, (_, n) => String(n * font))
    .replace(/px/g, '');
  if (/^-?[\d.]+$/.test(px)) return parseFloat(px);
  const max = px.match(/^max\((-?[\d.]+),\s*(-?[\d.]+)\)$/);
  if (max) return Math.max(Number(max[1]), Number(max[2]));
  const min = px.match(/^min\((-?[\d.]+),\s*(-?[\d.]+)\)$/);
  if (min) return Math.min(Number(min[1]), Number(min[2]));
  const clamp = px.match(/^clamp\((-?[\d.]+),\s*(-?[\d.]+),\s*(-?[\d.]+)\)$/);
  if (clamp) return Math.max(Number(clamp[1]), Math.min(Number(clamp[2]), Number(clamp[3])));
  const calc = px.match(/^calc\((-?[\d.]+)(%?)\s*([+-])\s*(-?[\d.]+)\)$/i);
  if (calc) return calc[2] ? `${calc[1]}%` : Number(calc[1]) + (calc[3] === '-' ? -1 : 1) * Number(calc[4]);
  return undefined;
};

const split = (s: string, at = /\s+/) => {
  const out: string[] = [];
  let depth = 0;
  let cur = '';
  for (const ch of s) {
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (!depth && at.test(ch)) { if (cur) out.push(cur); cur = ''; } else cur += ch;
  }
  if (cur.trim()) out.push(cur);
  return out;
};

const isColor = (v: string) => /^#|^rgb|^hsl|^[a-z]+$/i.test(v);
const LENGTHS = new Set(['width', 'height', 'minWidth', 'minHeight', 'maxWidth', 'maxHeight', 'top', 'right', 'bottom', 'left', 'marginTop', 'marginRight', 'marginBottom', 'marginLeft', 'marginHorizontal', 'marginVertical', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'paddingHorizontal', 'paddingVertical', 'gap', 'rowGap', 'columnGap', 'borderRadius', 'borderTopLeftRadius', 'borderTopRightRadius', 'borderBottomLeftRadius', 'borderBottomRightRadius', 'borderWidth', 'borderTopWidth', 'borderBottomWidth', 'borderLeftWidth', 'borderRightWidth', 'flexBasis']);
const RENAME: Any = { paddingInline: 'paddingHorizontal', paddingBlock: 'paddingVertical', marginInline: 'marginHorizontal', marginBlock: 'marginVertical', insetInlineStart: 'left', insetInlineEnd: 'right', borderInlineStartWidth: 'borderLeftWidth', borderInlineEndWidth: 'borderRightWidth' };

/** Turns merged CSS declarations (Tailwind classes, then the style attribute) into native styles */
export const compute = (css: Any, env: Env, parent: TextStyle): Computed => {
  const view: Any = {};
  const text: Computed['text'] = {};
  const out: Computed = { view, text, has: k => k in css };
  const four = (value: unknown, set: (side: string, v: any) => void) => {
    const p = typeof value === 'string' ? split(value) : [value];
    const [t, r = t, b = t, l = r] = p;
    ([['Top', t], ['Right', r], ['Bottom', b], ['Left', l]] as const).forEach(([side, v]) => set(side, length(v, env, text.size ?? parent.size)));
  };
  const size = css.fontSize !== undefined ? length(css.fontSize, env, parent.size) : undefined;
  if (typeof size === 'number') text.size = size;
  const current = css.color !== undefined && css.color !== 'inherit' ? vars(String(css.color), env) : parent.color;
  const colour = (v: unknown) => {
    const c = vars(String(v), env).trim();
    return /^currentcolor$/i.test(c) ? current : c === 'inherit' ? undefined : c;
  };

  for (const [k0, raw] of Object.entries(css)) {
    if (raw === undefined || raw === null || raw === '' || raw === false) continue;
    const k = RENAME[k0] ?? k0;
    if (LENGTHS.has(k)) {
      if (k === 'borderRadius' && typeof raw === 'string' && split(raw).length > 1) {
        const [a, b = a, c = a, d = b] = split(raw).map(x => length(x, env));
        Object.assign(view, { borderTopLeftRadius: a, borderTopRightRadius: b, borderBottomRightRadius: c, borderBottomLeftRadius: d });
        continue;
      }
      if ((k === 'width' || k === 'height') && /fit-content|max-content/.test(String(raw))) { if (k === 'width') view.alignSelf ??= 'flex-start'; continue; }
      const v = length(raw, env, text.size ?? parent.size);
      if (v !== undefined) view[k] = v;
      continue;
    }
    switch (k) {
      case 'color': text.color = current; break;
      case 'fontSize': break;
      case 'fontWeight': text.weight = fontWeights[raw as string] ?? Number(raw); break;
      case 'fontFamily': text.family = /outfit/i.test(String(raw)) ? 'Outfit' : /montserrat/i.test(String(raw)) ? 'Montserrat' : /mono/i.test(String(raw)) ? 'monospace' : /inherit/.test(String(raw)) ? parent.family : 'Inter'; break;
      case 'fontStyle': text.italic = raw === 'italic'; break;
      case 'lineHeight': { const v = typeof raw === 'string' && !/^[\d.]+$/.test(raw) ? length(raw, env, text.size ?? parent.size) : Number(raw); if (typeof v === 'number') text.leading = v; break; }
      case 'letterSpacing': text.tracking = raw as string; break;
      case 'textAlign': text.align = raw === 'start' ? 'left' : raw === 'end' ? 'right' : (raw as any); break;
      case 'textTransform': text.transform = raw as string; break;
      case 'textDecorationLine': case 'textDecoration': text.decoration = String(raw).split(' ')[0]; break;
      case 'whiteSpace': text.nowrap = raw === 'nowrap'; text.pre = /pre/.test(String(raw)); break;
      case 'WebkitLineClamp': text.lines = Number(raw); break;
      case 'display': out.display = raw as string; break;
      case 'position': out.position = raw as string; break;
      case 'padding': four(raw, (s, v) => { view[`padding${s}`] = v; }); break;
      case 'margin': four(raw, (s, v) => { view[`margin${s}`] = v; }); break;
      case 'inset': four(raw, (s, v) => { view[s.toLowerCase()] = v; }); break;
      case 'insetInline': view.left = view.right = length(raw, env); break;
      case 'insetBlock': view.top = view.bottom = length(raw, env); break;
      case 'borderBlockWidth': view.borderTopWidth = view.borderBottomWidth = length(raw, env); break;
      case 'backgroundColor': { const c = colour(raw); if (c) view.backgroundColor = c; break; }
      case 'background': case 'backgroundImage': {
        const v = vars(String(raw), env).trim();
        if (/gradient\(/.test(v)) { if (css['--tw-gradient-from'] === undefined || !/^linear-gradient\(\)/.test(v)) view.experimental_backgroundImage = v; }
        else if (v === 'none') view.backgroundColor = 'transparent';
        else if (isColor(v)) view.backgroundColor = colour(v);
        break;
      }
      case 'borderColor': case 'borderTopColor': case 'borderBottomColor': case 'borderLeftColor': case 'borderRightColor': { const c = colour(raw); if (c) view[k] = c; break; }
      case 'border': case 'borderTop': case 'borderBottom': case 'borderLeft': case 'borderRight': {
        if (raw === 'none' || raw === 0) { view[`${k}Width`] = 0; break; }
        split(vars(String(raw), env)).forEach(p => {
          if (/^[\d.]+(px)?$/.test(p)) view[`${k}Width`] = parseFloat(p);
          else if (/^(solid|dashed|dotted)$/.test(p)) view.borderStyle = p;
          else view[`${k}Color`] = colour(p);
        });
        break;
      }
      case 'borderStyle': view.borderStyle = raw === 'none' ? 'solid' : raw; break;
      case 'opacity': view.opacity = typeof raw === 'string' && raw.endsWith('%') ? parseFloat(raw) / 100 : Number(raw); break;
      case 'zIndex': view.zIndex = Number(raw) || 0; break;
      case 'overflow': if (/auto|scroll/.test(String(raw))) out.scrollY = true; else view.overflow = raw === 'hidden' || raw === 'clip' ? 'hidden' : 'visible'; break;
      case 'overflowX': if (/auto|scroll/.test(String(raw))) out.scrollX = true; break;
      case 'overflowY': if (/auto|scroll/.test(String(raw))) out.scrollY = true; break;
      case 'flex': { const p = split(String(raw)); if (raw === 'none') { view.flexShrink = 0; break; } view.flexGrow = Number(p[0]) || (raw === 'auto' ? 1 : 0); view.flexShrink = p[1] !== undefined ? Number(p[1]) : 1; view.flexBasis = p[2] !== undefined ? length(p[2], env) : raw === 'auto' ? 'auto' : 0; break; }
      case 'flexGrow': case 'flexShrink': view[k] = Number(raw); break;
      case 'flexDirection': case 'flexWrap': case 'alignItems': case 'alignContent': case 'alignSelf': case 'justifyContent': view[k] = raw === 'start' ? 'flex-start' : raw === 'end' ? 'flex-end' : raw; break;
      case 'gridTemplateColumns': { const m = String(raw).match(/repeat\((\d+)/); out.columns = m ? Number(m[1]) : split(String(raw)).length; break; }
      case 'gridColumn': { const m = String(raw).match(/span (\d+)/); if (m) out.span = Number(m[1]); break; }
      case 'aspectRatio': { const [a, b] = String(raw).split('/').map(Number); view.aspectRatio = b ? a / b : a; break; }
      case 'objectFit': out.fit = raw as string; break;
      case 'fill': out.fill = colour(raw); break;
      case 'stroke': out.stroke = colour(raw); break;
      case 'strokeWidth': out.strokeWidth = Number(raw); break;
      case 'pointerEvents': view.pointerEvents = raw === 'none' ? 'none' : 'auto'; break;
      case 'boxShadow': { const v = vars(String(raw), env); if (v !== 'none') view.boxShadow = v; break; }
      case 'filter': break;
      case 'transform': if (!/^none$/.test(String(raw)) && typeof raw === 'string') view.transform = raw.replace(/translate3d\(([^,]+),([^,]+),[^)]+\)/, 'translate($1,$2)').replace(/translateZ\([^)]*\)/, '').trim() || undefined; break;
      case 'visibility': if (raw === 'hidden') view.opacity = 0; break;
      default:
    }
  }

  // Tailwind's composed values
  const t: Any[] = [];
  const tx = css['--tw-translate-x']; const ty = css['--tw-translate-y'];
  if (tx !== undefined) t.push({ translateX: tx }); if (ty !== undefined) t.push({ translateY: ty });
  if (css.rotate !== undefined) t.push({ rotate: String(css.rotate) });
  const sx = css['--tw-scale-x']; if (sx !== undefined || css.scale !== undefined) t.push({ scale: parseFloat(String(sx ?? css.scale)) / (String(sx ?? css.scale).includes('%') ? 100 : 1) });
  if (t.length && !view.transform) view.transform = t;
  const from = css['--tw-gradient-from']; const via = css['--tw-gradient-via']; const to = css['--tw-gradient-to'];
  if (css['--tw-gradient-position'] && (from || to || via)) {
    const c = (v: any) => vars(String(v ?? 'transparent'), env);
    view.experimental_backgroundImage = `linear-gradient(${String(css['--tw-gradient-position']).replace(/ in .*/, '')}, ${[c(from), ...(via ? [`${c(via)} ${css['--tw-gradient-via-position'] ?? '50%'}`] : []), c(to)].join(', ')})`;
  }
  const shadows = [css['--tw-ring-shadow'] && String(css['--tw-ring-shadow']).replace(/CALC\(([\d.]+)px \+ \)/, '$1px').replace(/currentcolor/i, vars(String(css['--tw-ring-color'] ?? current), env)), css['--tw-shadow']]
    .filter(s => s && !/^0 0 #0000$/.test(String(s)) && s !== 'none')
    .map(s => vars(String(s), env).replace(/rgb\((\d+) (\d+) (\d+) \/ ([\d.]+)\)/g, 'rgba($1,$2,$3,$4)'));
  if (shadows.length && !view.boxShadow) view.boxShadow = shadows.join(', ');
  // a border needs a colour: the web uses the text colour
  if (!view.borderColor && Object.keys(view).some(k => /^border.*Width$/.test(k))) view.borderColor = current;
  return out;
};

const camelCache = new Map<string, Any>();
/** All declarations of a class attribute, in stylesheet order, for the given state */
export const classCss = (className: string, dark: boolean, state: string): { css: Any; childGap?: [number, number]; divide?: Computed['divide']; hasActive: boolean; placeholder?: string } => {
  const key = `${dark ? 1 : 0}|${state}|${className}`;
  const hit = camelCache.get(key);
  if (hit) return hit as any;
  const css: Any = {};
  let childGap: [number, number] | undefined;
  let divide: Computed['divide'];
  let hasActive = false;
  let placeholder: string | undefined;
  const found: Entry[] = [];
  className.split(/\s+/).forEach(n => {
    const e = classes[n];
    if (e) found.push(e);
    const clamp = n.match(/^line-clamp-\[?(\d+)/);
    if (clamp) css.WebkitLineClamp = Number(clamp[1]);
    if (n === 'truncate') css.WebkitLineClamp = 1;
  });
  found.sort((a, b) => a.o - b.o);
  const take = (bucket: string) => found.forEach(e => {
    if (e[bucket]) for (const k in e[bucket]) css[camel(k)] = e[bucket][k];
  });
  take('s');
  if (dark) take('d');
  for (const s of state) { take(s === 'F' ? 'first' : s === 'L' ? 'last' : s); if (dark) take(`${s}d`); }
  found.forEach(e => {
    if (e.a || e.ad) hasActive = true;
    if (e.p?.color) placeholder = e.p.color;
    const g = e.gap;
    if (!g) return;
    if ('border-inline-end-width' in g || 'border-inline-start-width' in g) divide = { ...divide, x: true, width: Number(g['border-inline-end-width']) || 1 };
    if ('border-bottom-width' in g || 'border-top-width' in g) divide = { ...divide, width: Number(g['border-bottom-width']) || Number(g['border-top-width']) || 1 };
    if (g['border-color']) divide = { width: 1, ...divide, color: g['border-color'] };
    const y = Number(g['margin-block-end']); const x = Number(g['margin-inline-end']);
    if (y || x) childGap = [y || childGap?.[0] || 0, x || childGap?.[1] || 0];
  });
  const result = { css, childGap, divide, hasActive, placeholder };
  camelCache.set(key, result);
  return result;
};

export const themeColor = (name: string, dark: boolean) => themes[dark ? 'dark' : 'light'][name];

const FILES: Record<string, [number, string][]> = {
  Inter: [[300, 'Light'], [400, 'Regular'], [500, 'Medium'], [600, 'SemiBold'], [700, 'Bold'], [800, 'ExtraBold'], [900, 'Black']],
  Outfit: [[400, 'Regular'], [500, 'Medium'], [600, 'SemiBold'], [700, 'Bold']],
  Montserrat: [[400, 'Regular'], [500, 'Medium'], [600, 'SemiBold'], [700, 'Bold']],
};
type Text = TextStyle & { decoration?: string; inText?: boolean };
/** One object per text style, so equal styles are recognised at once and what is made from them is made once */
const texts = new Map<string, Text>();
export const oneText = (t: Text): Text => {
  const key = JSON.stringify(t);
  const known = texts.get(key);
  if (!known) texts.set(key, t);
  return known ?? t;
};
const once = <R,>(make: (t: Text) => R) => {
  const made = new WeakMap<Text, R>();
  return (t: Text): R => {
    let r = made.get(t);
    if (r === undefined) made.set(t, (r = make(t)));
    return r;
  };
};
let ids = 0;
export const textId = once(() => ++ids);
/** for the text directly in an element */
export const ownText = once(t => oneText({ ...t, inText: undefined }));
/** for the elements in an element */
export const childText = once(t => oneText({ ...t, inText: undefined, lines: undefined }));
/** for the pieces of a line of text */
export const pieceText = once(t => oneText({ ...t, lines: undefined, inText: true }));

export const nativeText = once((t): Any => {
  const files = FILES[t.family];
  const leading = t.leading <= 4 ? t.leading * t.size : t.leading;
  const tracking = typeof t.tracking === 'string' ? parseFloat(t.tracking) * (/em/.test(t.tracking) ? t.size : 1) : t.tracking;
  return {
    color: t.color,
    fontSize: t.size,
    lineHeight: leading,
    ...(files ? { fontFamily: `${t.family}-${(files.find(f => f[0] >= t.weight) ?? files[files.length - 1])[1]}` } : { fontFamily: t.family, fontWeight: String(t.weight) }),
    ...(t.align ? { textAlign: t.align } : {}),
    ...(tracking ? { letterSpacing: tracking } : {}),
    ...(t.transform && t.transform !== 'none' ? { textTransform: t.transform } : {}),
    ...(t.italic ? { fontStyle: 'italic' } : {}),
    ...(t.decoration && t.decoration !== 'none' ? { textDecorationLine: t.decoration } : {}),
    includeFontPadding: false,
  };
});

/** Width of an A-Z word, from the letter widths of the font it is drawn in (letters.json, in 1/1000 of the size) */
export const wordWidth = (word: string, t: TextStyle): number => {
  const look = nativeText(t);
  const widths = (letters as Record<string, number[]>)[look.fontFamily] ?? letters['Inter-SemiBold'];
  const text = t.transform === 'uppercase' ? word.toUpperCase() : word;
  let sum = 0;
  for (const c of text) { const n = c.charCodeAt(0); sum += widths[n >= 97 ? n - 71 : n - 65] ?? 600; }
  return Math.ceil(((sum / 1000) * t.size + text.length * (look.letterSpacing ?? 0)) * 2) / 2 + 0.5;
};
