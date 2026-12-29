/* eslint-disable */
// @ts-nocheck -- a screen file of Doormeets as it is there; its data comes from ../bridge
import React, { createContext, startTransition, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Dimensions, Easing, Image, Linking, Modal, PanResponder, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import * as RNSvg from 'react-native-svg';
import Video, { ViewType } from 'react-native-video';
import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { activeHost, FrontContext, HeightContext, HostContext, LayerContext, LayoutContext, Mode, Overlay, TextContext } from './host';
import { Any, childText, classCss, compute, Computed, nativeText, oneText, ownText, wordWidth, pieceText, screen, textId, TextStyle, themeColor } from './styles';
import { ExitMark, PopupLayer } from './popups';
import { useDark } from './theme';
import { translate, useLanguage } from './translate';

// The HTML elements the website uses, drawn with native views. Class names and inline styles are
// resolved by styles.ts from the website's own stylesheet.

const SITE = 'https://infinitysuperapp.com';
const LOCAL: Record<string, number> = {
  '/infinity-logo.png': require('../../../../images/infinity-sign.webp'),
};

const FormContext = createContext<{ submit: () => void } | null>(null);
const LabelContext = createContext<{ press?: () => void } | null>(null);
export const SearchContext = createContext<{ onText: (t: string) => void } | null>(null);

/** Visible width of the side-scrolling row an element is directly in; 0 elsewhere */
const RowWidth = createContext(0);
/** Percentages in such a row are of the visible width, not of everything that can be scrolled to */
const rowPercent = (view: Any, row: number) => {
  if (row) for (const k of ['width', 'minWidth', 'maxWidth', 'flexBasis']) if (typeof view[k] === 'string' && view[k].endsWith('%')) view[k] = (parseFloat(view[k]) * row) / 100;
};
/** Native views have no backdrop blur, so a see-through bar gets the solid colour the blur would nearly give */
const solidBar = (color: string | undefined, dark: boolean) => {
  const page = themeColor('--background', dark);
  if (!color || color === 'transparent') return page;
  const h = color.match(/^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i);
  const c = color.match(/^rgba\(\s*([\d.]+)[ ,]+([\d.]+)[ ,]+([\d.]+)[ ,/]+([\d.]+)\s*\)$/i);
  const b = page.match(/^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i);
  if (!(h || c) || !b) return color;
  const [r1, g1, b1, a] = h ? h.slice(1).map((x, i) => parseInt(x, 16) / (i === 3 ? 255 : 1)) : c!.slice(1).map(Number);
  const base = b.slice(1).map(x => parseInt(x, 16));
  return `rgb(${[r1, g1, b1].map((x, i) => Math.round(x * a + base[i] * (1 - a))).join(',')})`;
};

const INTER = new Set(['p', 'span', 'button', 'input', 'textarea', 'label', 'a']);
const INLINE = new Set(['span', 'a', 'strong', 'b', 'em', 'i', 'small', 'code', 'font', 'br', 'u', 'sub', 'sup']);
const INLINE_LEVEL = new Set([...INLINE, 'button', 'img', 'svg', 'input', 'select', 'label', 'video']);

/** What page code gets from a ref or getElementById: the few DOM members the pages use */
const domRef = (view: any, extra: Any = {}): any => {
  if (!view) return null;
  const rect = () => {
    const r = view.getBoundingClientRect?.() ?? { top: 0, left: 0, width: 0, height: 0, bottom: 0, right: 0 };
    const top = r.top - activeHost.top; // the page starts below the status bar
    return { x: r.left, y: top, left: r.left, right: r.right, top, bottom: top + r.height, width: r.width, height: r.height };
  };
  const base: Any = {
    native: view,
    style: {},
    classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
    getBoundingClientRect: rect,
    get offsetHeight() { return rect().height; },
    get offsetWidth() { return rect().width; },
    get clientWidth() { return rect().width; },
    get clientHeight() { return rect().height; },
    get children() { return [] as any[]; },
    contains: () => true,
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener() {},
    removeEventListener() {},
    focus: () => view.focus?.(),
    blur: () => view.blur?.(),
    click() {},
    scrollIntoView: (o?: any) => activeHost.scroll?.scrollTo({ y: Math.max(0, activeHost.scrollY + rect().top - (o?.block === 'center' ? 200 : 80)), animated: true }),
  };
  // keeps getters such as scrollLeft live
  return Object.defineProperties(base, Object.getOwnPropertyDescriptors(extra));
};
const setRef = (ref: any, value: any) => { if (typeof ref === 'function') ref(value); else if (ref) ref.current = value; };

const pressEvent = (e: any, extra: Any = {}) => ({ nativeEvent: e?.nativeEvent, target: e?.target ?? {}, currentTarget: e?.currentTarget ?? {}, stopPropagation() {}, preventDefault() {}, persist() {}, ...extra });

const flatten = (children: React.ReactNode, out: any[] = []): any[] => {
  React.Children.forEach(children, c => {
    if (c === null || c === undefined || typeof c === 'boolean') return;
    const type = (c as any).type;
    if (type === React.Fragment || type?.__fragment) flatten((c as any).props.children, out);
    // <Component> where Component is the text 'a' or 'button'
    else if (typeof type === 'string' && W[type]) out.push(React.createElement(W[type], { ...(c as any).props, key: (c as any).key ?? undefined }));
    else out.push(c);
  });
  return out;
};
const isText = (c: any) => typeof c === 'string' || typeof c === 'number';
const blank = (c: any) => typeof c === 'string' && !c.trim();
const displayOf = (c: any): string | undefined => c.props?.style?.display ?? (c.props?.className ? classCss(String(c.props.className), false, '').css.display : undefined);

/** text = can be part of a line of text; box = sits on a line but has its own box; block = own line */
const kindOf = (c: any): 'text' | 'box' | 'block' => {
  if (isText(c)) return 'text';
  if (c.type?.__icon) return /(^|\s)(absolute|fixed|block)(\s|$)/.test(String(c.props?.className ?? '')) ? 'block' : 'text';
  const tag = c.type?.__tag as string | undefined;
  if (!tag) return 'block';
  const css = c.props.className ? classCss(String(c.props.className), false, '').css : {};
  const display = c.props.style?.display ?? css.display;
  if (display === 'none' || css.position === 'absolute' || css.position === 'fixed') return 'block';
  // full-width buttons and pictures take a line each
  if (!INLINE.has(tag) && (c.props.style?.width ?? css.width) === '100%') return 'block';
  if (display === 'inline-flex' || display === 'inline-block') return 'box';
  if (display) return 'block';
  if (INLINE.has(tag)) return css.padding || css.paddingInline || css.paddingBlock || css.borderWidth || css.width || css.height || css.marginTop ? 'box' : 'text';
  return INLINE_LEVEL.has(tag) ? 'box' : 'block';
};

const words = (s: string | number, t: TextStyle, language: string) => translate(t.pre ? String(s) : String(s).replace(/\s+/g, ' '), language);

/** Same keys with the same values; `inside` keys are compared one level deeper; functions named in `loose` do not count */
const same = (a: any, b: any, inside: string[] = [], loose: string[] = []): boolean => {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every(k => a[k] === b[k] || (inside.includes(k) && same(a[k], b[k])) || (loose.includes(k) && typeof a[k] === 'function' && typeof b[k] === 'function'));
};

type LineProps = { kids: any[]; t: TextStyle & { decoration?: string }; style?: Any; onPress?: any; viewRef?: any };
/** An unchanged text is not drawn again when the page around it changes */
const Line = React.memo(({ kids, t, style, onPress, viewRef }: LineProps) => {
  const language = useLanguage();
  const lines = t.lines ?? (t.nowrap ? 1 : undefined);
  // spaces at the ends of a line do not exist on the web
  const trimmed = kids.map((c, i) => (typeof c === 'string' && !t.pre ? (i === 0 ? c.replace(/^\s+/, '') : i === kids.length - 1 ? c.replace(/\s+$/, '') : c) : c));
  // the web never splits a word; a native text does when its box is narrower, so ask for the word's width
  const only = trimmed.length === 1 && typeof trimmed[0] === 'string' && !lines ? (trimmed[0].match(/[A-Za-z]{6,16}/g) ?? []).reduce((a, b) => (b.length > a.length ? b : a), '') : '';
  const word = only && language.startsWith('en') ? { minWidth: wordWidth(only, t) } : null;
  return (
    <Text ref={viewRef} onPress={onPress} numberOfLines={lines} style={[nativeText(t), word, style]}>
      <TextContext.Provider value={pieceText(t)}>
        {trimmed.map((c, i) => (isText(c) ? words(c, t, language) : React.cloneElement(c, { key: c.key ?? i })))}
      </TextContext.Provider>
    </Text>
  );
}, (a, b) => same(a, b, ['kids', 'style']));

/** Lays children out the way a web block / flex / grid container would */
const Children = ({ kids: all, mode, t, css }: { kids: any[]; mode: Mode; t: TextStyle; css: Computed }) => {
  const shown = useShown(all.length);
  const kids = shown < all.length ? all.slice(0, shown) : all;
  if (mode !== 'block') {
    return <>{kids.filter(k => !blank(k)).map((k, i) => (isText(k) ? <Line key={`t${i}`} kids={[k]} t={t} style={mode === 'row' ? styles.shrink : undefined} /> : k))}</>;
  }
  const out: React.ReactNode[] = [];
  let run: any[] = [];
  const flush = () => {
    const real = run.filter(k => !blank(k));
    if (!real.length) { run = []; return; }
    const key = `r${out.length}`;
    if (real.every(k => kindOf(k) === 'text')) {
      out.push(real.length === 1 && !isText(real[0]) && !real[0].type?.__icon ? React.cloneElement(real[0], { key: real[0].key ?? key }) : <Line key={key} kids={run} t={t} />);
    } else if (real.length === 1) out.push(React.cloneElement(real[0], { key: real[0].key ?? key }));
    else {
      out.push(
        <View key={key} style={[styles.inlineRow, { justifyContent: t.align === 'center' ? 'center' : t.align === 'right' ? 'flex-end' : 'flex-start', columnGap: t.size * 0.28 }]}>
          <LayoutContext.Provider value="row">{real.map((k, i) => (isText(k) ? <Line key={i} kids={[k]} t={t} style={styles.shrink} /> : React.cloneElement(k, { key: k.key ?? i })))}</LayoutContext.Provider>
        </View>,
      );
    }
    run = [];
  };
  kids.forEach((k, i) => {
    if (kindOf(k) === 'block') { flush(); out.push(k.key ? k : React.cloneElement(k, { key: `b${i}` })); } else run.push(k);
  });
  flush();
  void css;
  return <>{out}</>;
};

const Grid = ({ kids: all, css }: { kids: any[]; css: Computed }) => {
  const shown = useShown(all.length);
  const kids = shown < all.length ? all.slice(0, shown) : all;
  const [width, setWidth] = useState(Dimensions.get('window').width - 32);
  const x = Number(css.view.columnGap ?? css.view.gap ?? 0);
  const y = Number(css.view.rowGap ?? css.view.gap ?? 0);
  const n = css.columns!;
  const one = (width - x * (n - 1)) / n;
  return (
    <View style={[styles.grid, { columnGap: x, rowGap: y }]} onLayout={e => { const w = e.nativeEvent.layout.width; if (Math.abs(w - width) > 0.5) setWidth(w); }}>
      {kids.filter(k => !isText(k)).map((k, i) => {
        const c = k.props?.className ? classCss(String(k.props.className), false, '').css : {};
        const m = String(c.gridColumn ?? '').match(/span (\d+)/);
        const span = Math.min(n, m ? Number(m[1]) : 1);
        return (
          <View key={k.key ?? i} style={{ width: one * span + x * (span - 1) - 0.4, alignSelf: css.view.alignItems }}>
            <HeightContext.Provider value={false}><LayoutContext.Provider value={n > 1 && !css.view.alignItems ? 'grid' : 'column'}>{k}</LayoutContext.Provider></HeightContext.Provider>
          </View>
        );
      })}
    </View>
  );
};

const Spin = ({ children, on: wanted, style }: { children: React.ReactNode; on?: 'spin' | 'pulse'; style?: any }) => {
  // Nothing moves on a page under another one: each step would draw the whole screen again.
  const front = useContext(FrontContext);
  const on = front ? wanted : undefined;
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!on) return;
    const a = on === 'spin'
      ? Animated.loop(Animated.timing(v, { toValue: 1, duration: 1000, easing: Easing.linear, useNativeDriver: true }))
      : Animated.loop(Animated.sequence([Animated.timing(v, { toValue: 1, duration: 1000, useNativeDriver: true }), Animated.timing(v, { toValue: 0, duration: 1000, useNativeDriver: true })]));
    a.start();
    return () => a.stop();
  }, [on, v]);
  const move = on === 'spin' ? { transform: [{ rotate: v.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] }) }] } : { opacity: v.interpolate({ inputRange: [0, 1], outputRange: [1, 0.5] }) };
  return <Animated.View style={[style, move]}>{children}</Animated.View>;
};

const LAYOUT_ONLY = new Set(['marginTop', 'marginRight', 'marginBottom', 'marginLeft', 'marginHorizontal', 'marginVertical', 'alignSelf', 'flexGrow', 'flexShrink', 'flexBasis', 'width', 'maxWidth', 'minWidth', 'opacity', 'zIndex', 'borderColor', 'overflow', 'transform']);
const CONTENT = new Set(['paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'paddingHorizontal', 'paddingVertical', 'gap', 'rowGap', 'columnGap', 'flexDirection', 'flexWrap', 'alignItems', 'justifyContent']);

type Worked = { css: Computed; t: TextStyle & { decoration?: string; inText?: boolean }; hasActive: boolean; childGap?: [number, number]; divide?: Computed['divide']; placeholder?: string };
/** Every combination of classes, inline style and surrounding text is worked out once; nobody changes the results */
const worked = new Map<string, Worked>();

/** Of a long list, what fits the screen is drawn first and the rest right after, without holding up touches */
const useShown = (length: number) => {
  const [shown, setShown] = useState(length > 8 ? 6 : length);
  useEffect(() => {
    if (shown >= length) return;
    const frame = requestAnimationFrame(() => startTransition(() => setShown(n => Math.max(n, 0) + 8)));
    return () => cancelAnimationFrame(frame);
  }, [shown, length]);
  return length <= 8 ? length : Math.min(length, Math.max(6, shown));
};

export const useCss = (tag: string, props: Any, state = ''): Worked => {
  const parent = useContext(TextContext);
  const dark = useDark();
  const className = typeof props.className === 'string' ? props.className : '';
  const style = props.style;
  const styleKey = style ? JSON.stringify(style) : '';
  const key = `${tag}|${dark ? 1 : 0}${state}${props.__pos ?? ''}|${textId(parent)}|${screen.bars}|${className}|${styleKey}`;
  const known = worked.get(key);
  if (known) return known;
  const make = (): Worked => {
    const c = classCss(className, dark, `${props.__pos ?? ''}${state}`);
    const merged: Any = { ...c.css };
    if (/^h[1-6]$/.test(tag)) { merged.fontFamily = 'Outfit'; merged.fontWeight = 600; merged.letterSpacing = '0.01em'; } else if (INTER.has(tag)) merged.fontFamily = 'Inter';
    if ((tag === 'strong' || tag === 'b') && merged.fontWeight === undefined) merged.fontWeight = 700;
    if (tag === 'button' && merged.textAlign === undefined) merged.textAlign = 'center';
    if (tag === 'th') { merged.fontWeight ??= 700; merged.textAlign ??= 'center'; }
    if (style) for (const k in style) if (style[k] !== undefined && style[k] !== null) {
      if (k === 'background') delete merged.backgroundColor;
      if (k === 'backgroundColor') delete merged.backgroundImage;
      if (/^margin$|^padding$/.test(k)) Object.keys(merged).forEach(m => m.startsWith(k) && delete merged[m]);
      merged[k === 'WebkitTextFillColor' ? 'color' : k] = style[k];
    }
    // text filled with a gradient: native text takes one colour, so its first one
    if (/(^|\s)bg-clip-text(\s|$)/.test(className)) {
      merged.color = merged['--tw-gradient-from'] ?? (String(merged.background ?? merged.backgroundImage ?? '').match(/#[0-9a-f]{3,8}|rgba?\([^)]*\)|var\([^)]*\)/i)?.[0]) ?? parent.color;
      ['--tw-gradient-from', '--tw-gradient-to', '--tw-gradient-via', '--tw-gradient-position', 'background', 'backgroundImage', 'backgroundColor'].forEach(k => delete merged[k]);
    }
    if (merged.WebkitBackgroundClip === 'text') { merged.color = String(merged.backgroundImage ?? merged.background ?? '').match(/#[0-9a-f]{3,8}|rgba?\([^)]*\)/i)?.[0] ?? parent.color; delete merged.background; delete merged.backgroundImage; }
    if (merged.display === 'grid' && !merged.gridTemplateColumns) merged.gridTemplateColumns = 'repeat(1, 1fr)';
    const css = compute(merged, { dark, insetBottom: 0 }, parent);
    const { decoration, ...text } = css.text;
    const t = oneText({ ...parent, ...text, decoration } as TextStyle);
    return { css, t, hasActive: c.hasActive, childGap: c.childGap, divide: c.divide, placeholder: c.placeholder };
  };
  if (worked.size > 6000) worked.clear();
  const made = make();
  worked.set(key, made);
  return made;
};

/** Does this button close what it is in? true: a cross or back arrow, false: a word such as Cancel */
const closes = (props: Any, kids: any[]): boolean | undefined => {
  if (/^(close|dismiss|back|go back)\b/i.test(String(props['aria-label'] ?? props.title ?? ''))) return true;
  if (kids.length !== 1) return undefined;
  const [kid] = kids;
  if (typeof kid === 'string') return /^\s*[✕✖×]\s*$/.test(kid) ? true : /^\s*(cancel|close|not now|maybe later|later|no|no, thanks|got it|dismiss)\s*$/i.test(kid) ? false : undefined;
  return /^[A-Z][a-z]+\d?(X|XCircle|XMark|Close|CloseCircle|Times|ArrowLeft|ArrowBack|OutlineX|OutlineArrowLeft|OutlineClose)$/.test(String(kid.type?.__icon ?? '')) ? true : undefined;
};

const Box = ({ tag, ...props }: Any) => {
  const { onClick, children, id, disabled, dangerouslySetInnerHTML, href, type } = props;
  const [pressed, setPressed] = useState(false);
  const { css, t, hasActive, childGap, divide } = useCss(tag, props, `${pressed ? 'a' : ''}${disabled ? 'x' : ''}`);
  const mode = useContext(LayoutContext);
  const layer = useContext(LayerContext);
  const host = useContext(HostContext);
  const form = useContext(FormContext);
  const label = useRef<{ press?: () => void }>({});
  const [sticky, setSticky] = useState(0);
  const tall = useContext(HeightContext);
  const parentText = useContext(TextContext);
  const className = String(props.className ?? '');
  const dark = useDark();
  const row = useContext(RowWidth);

  if (css.display === 'none' || props.hidden) return null;

  const view: Any = { ...css.view };
  rowPercent(view, row);
  const flex = css.display === 'flex' || css.display === 'inline-flex';
  const grid = css.display === 'grid' && !!css.columns;
  const kids = flatten(dangerouslySetInnerHTML ? String(dangerouslySetInnerHTML.__html).replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '') : children);
  if (/(^|\s)(first|last):/.test(kids.map(k => k.props?.className ?? '').join(' '))) kids.forEach((k, i) => { if (k.type?.__tag) kids[i] = React.cloneElement(k, { key: k.key ?? i, __pos: `${i === 0 ? 'F' : ''}${i === kids.length - 1 ? 'L' : ''}` }); });

  const press = onClick || href || tag === 'label' || (tag === 'button' && form && type !== 'button' && type !== 'reset')
    ? (e: any) => {
        if (disabled) return;
        let stopped = false;
        onClick?.(pressEvent(e, { preventDefault() { stopped = true; } }));
        if (href && !stopped && typeof href === 'string' && /^(https?|tel|mailto|sms|whatsapp):/.test(href)) Linking.openURL(href).catch(() => {});
        if (tag === 'label') label.current.press?.();
        if (tag === 'button' && form && type !== 'button' && type !== 'reset' && !stopped) form.submit();
      }
    : undefined;

  // ---- a piece of a line of text ----
  if (parentText.inText && INLINE.has(tag) && !flex) {
    if (tag === 'br') return <Text>{'\n'}</Text>;
    return (
      <Text onPress={press} style={[nativeText(t), view.backgroundColor && { backgroundColor: view.backgroundColor }]}>
        <TextContext.Provider value={pieceText(t)}>{kids.map((c, i) => (isText(c) ? <Words key={i} s={c} t={t} /> : React.cloneElement(c, { key: c.key ?? i })))}</TextContext.Provider>
      </Text>
    );
  }
  if (tag === 'br') return <View style={{ height: t.size }} />;

  // ---- size and position inside the parent ----
  const inlineLevel = css.display?.startsWith('inline') || (!css.display && INLINE_LEVEL.has(tag));
  if (view.marginHorizontal === 'auto' && view.width === undefined && !inlineLevel && css.position !== 'absolute') view.width = '100%';
  if (mode === 'block' && inlineLevel && !view.alignSelf && view.width !== '100%' && css.position !== 'absolute' && css.position !== 'fixed') view.alignSelf = parentText.align === 'center' ? 'center' : parentText.align === 'right' ? 'flex-end' : 'flex-start';
  // buttons are as wide as their content even when they are display: flex
  if (mode === 'block' && tag === 'button' && !view.alignSelf && view.width === undefined && view.marginHorizontal !== 'auto' && css.position !== 'absolute' && css.position !== 'fixed') view.alignSelf = parentText.align === 'center' ? 'center' : 'flex-start';
  if (mode === 'row' && view.flexShrink === undefined && typeof view.width !== 'number') view.flexShrink = 1;
  // a grid item fills its cell
  if (mode === 'grid' && view.height === undefined && view.aspectRatio === undefined && !view.alignSelf && css.position !== 'absolute' && css.position !== 'fixed') view.flexGrow ??= 1;
  // positioned elements are painted above the others
  if (view.zIndex === undefined && (css.position === 'absolute' || css.position === 'relative')) view.zIndex = 1;
  if (css.position === 'absolute' || css.position === 'fixed') view.position = 'absolute';
  if (childGap) {
    if (childGap[0] && view.rowGap === undefined) view.rowGap = childGap[0];
    if (childGap[1] > 0 && view.columnGap === undefined) view.columnGap = childGap[1];
  }
  if (flex && !view.flexDirection) view.flexDirection = 'row';
  if (tag === 'tr') { view.flexDirection = 'row'; }
  if ((tag === 'td' || tag === 'th') && view.width === undefined) { view.flexGrow = props.colSpan || 1; view.flexShrink = 1; view.flexBasis = 0; }
  if (view.pointerEvents === 'none' && kids.some(k => !isText(k))) view.pointerEvents = 'box-none';
  const own: Mode = grid ? 'grid' : flex || tag === 'tr' ? (String(view.flexDirection).startsWith('column') ? 'column' : 'row') : 'block';
  if (tag === 'button' && !flex && !grid) { view.justifyContent ??= 'center'; }

  const inner = ownText(t);
  const forKids = childText(t);
  const real = kids.filter(k => !blank(k));
  const allText = real.length > 0 && own === 'block' && real.every(k => kindOf(k) === 'text');
  const capture = (r: any) => {
    const d = r && domRef(r, { id });
    if (id) { if (d) host.ids.set(id, d); else host.ids.delete(id); }
    setRef(props.ref, d);
  };
  const needRef = id || props.ref ? capture : undefined;

  // ---- just text ----
  if (allText && !css.position?.match(/absolute|fixed|sticky/) && !Object.keys(view).some(k => !LAYOUT_ONLY.has(k)) && !hasActive) {
    if (view.overflow) delete view.overflow;
    return <Line kids={kids} t={t} style={view} onPress={press} viewRef={needRef} />;
  }

  let content: React.ReactNode = allText
    ? <Line kids={kids} t={inner} />
    : grid
      ? <Grid kids={kids} css={css} />
      : <Children kids={kids} mode={own} t={inner} css={css} />;
  if (divide && real.length > 1) {
    const color = divide.color?.startsWith('var') ? themeColor('--border', dark) : divide.color ?? '#E5E7EB';
    const cells = real.map((k, i) => <View key={k.key ?? i} style={[divide.x && styles.cell, i < real.length - 1 ? (divide.x ? { borderRightWidth: divide.width, borderColor: color } : { borderBottomWidth: divide.width, borderColor: color }) : null]}>{k}</View>);
    content = divide.x ? <View style={styles.cells}>{cells}</View> : <>{cells}</>;
  }
  if (grid) { delete view.gap; delete view.rowGap; delete view.columnGap; }

  const definite = view.height !== undefined || (!!view.flexGrow && tall) || (view.top !== undefined && view.bottom !== undefined) || (mode === 'row' && tall);
  // items of a row only get its height when they are stretched to it
  const passes = definite && (own !== 'row' || view.alignItems === undefined || view.alignItems === 'stretch');
  const wrapped = (
    <RowWidth.Provider value={0}>
    <HeightContext.Provider value={passes}>
    <LayoutContext.Provider value={own}>
      <TextContext.Provider value={forKids}>{tag === 'label' ? <LabelContext.Provider value={label.current}>{content}</LabelContext.Provider> : content}</TextContext.Provider>
    </LayoutContext.Provider>
    </HeightContext.Provider>
    </RowWidth.Provider>
  );

  // ---- fixed / sticky ----
  const pinned = (css.position === 'fixed' && !layer) || (css.position === 'sticky' && view.top !== undefined && !layer && mode !== 'row');
  if (pinned && !(view.top !== undefined && view.bottom !== undefined) && (/(^|\s)backdrop-blur/.test(className) || /blur/.test(String(props.style?.backdropFilter ?? '')))) view.backgroundColor = solidBar(view.backgroundColor, dark);
  if (css.position === 'sticky' && !pinned) { delete view.top; delete view.bottom; }
  if (pinned && css.position === 'sticky') { view.position = 'absolute'; view.left = 0; view.right = 0; delete view.marginHorizontal; delete view.width; }
  if (css.position === 'fixed' && view.left === undefined && view.right === undefined && view.width === undefined) { view.left = 0; }

  const spin = /(^|\s)animate-spin(\s|$)/.test(className) ? 'spin' : /(^|\s)animate-pulse(\s|$)/.test(className) ? 'pulse' : undefined;
  let node: React.ReactElement;
  const exit = layer && press && !disabled && tag !== 'label' ? closes(props, real) : undefined;
  const scrolls = css.scrollX || (css.scrollY && (view.maxHeight !== undefined || view.height !== undefined || view.flexGrow || layer));
  const layout = pinned && css.position === 'sticky' ? { onLayout: (e: any) => { const h = e.nativeEvent.layout.height; if (Math.abs(h - sticky) > 0.5) setSticky(h); } } : {};
  if (scrolls) {
    const outer: Any = {}; const innerStyle: Any = {};
    for (const k in view) (CONTENT.has(k) ? innerStyle : outer)[k] = view[k];
    if (css.scrollX) innerStyle.flexDirection ??= 'row'; else if (!view.flexGrow && !view.height) outer.flexGrow = 0;
    if (css.scrollX) outer.flexGrow ??= 0;
    else if (outer.flexGrow && !tall) Object.assign(outer, { flexGrow: 0, flexShrink: 1, flexBasis: 'auto' });
    delete innerStyle.flexWrap;
    node = <Scroller refFn={props.ref} horizontal={!!css.scrollX} style={outer} contentStyle={innerStyle} onScroll={props.onScroll}>{css.scrollX ? (w: number) => <HeightContext.Provider value={passes}><LayoutContext.Provider value={own}><TextContext.Provider value={forKids}><RowWidth.Provider value={w}>{content}</RowWidth.Provider></TextContext.Provider></LayoutContext.Provider></HeightContext.Provider> : wrapped}</Scroller>;
  } else if (press) {
    node = (
      <Pressable ref={needRef} disabled={disabled} onPress={press} onPressIn={hasActive ? () => setPressed(true) : undefined} onPressOut={hasActive ? () => setPressed(false) : undefined} accessibilityLabel={props['aria-label'] ?? props.title} accessibilityRole={tag === 'button' ? 'button' : undefined} style={view} {...layout}>
        {wrapped}
        {exit !== undefined && <ExitMark press={press} clear={exit} />}
      </Pressable>
    );
  } else if (spin) node = <Spin on={spin} style={view}>{wrapped}</Spin>;
  else node = <View ref={needRef} style={view} {...layout}>{wrapped}</View>;

  if (tag === 'form') node = <FormContext.Provider value={{ submit: () => props.onSubmit?.(pressEvent(null)) }}>{node}</FormContext.Provider>;
  if (css.position === 'fixed') {
    const covers = [view.top, view.bottom, view.left, view.right].every(v => v === 0) && css.view.pointerEvents !== 'none' && view.opacity !== 0 && (view.zIndex === undefined || Number(view.zIndex) > 0);
    node = <PopupLayer z={Number(view.zIndex ?? 0)} covers={covers} press={onClick && !disabled ? press : undefined}>{node}</PopupLayer>;
  }
  if (pinned) return <><Overlay z={Number(view.zIndex ?? 0)} back={view.zIndex !== undefined && Number(view.zIndex) <= 0}>{node}</Overlay>{css.position === 'sticky' && <View style={{ height: sticky }} />}</>;
  return node;
};

const Words = ({ s, t }: { s: string | number; t: TextStyle }) => {
  const language = useLanguage();
  return <>{words(s, t, language)}</>;
};

const Scroller = ({ refFn, horizontal, style, contentStyle, children, onScroll }: any) => {
  const pos = useRef({ x: 0, y: 0, w: 0, h: 0, cw: 0, ch: 0 });
  const [width, setWidth] = useState(Dimensions.get('window').width - 32);
  const c = contentStyle ?? {};
  const pad = Number(c.paddingLeft ?? c.paddingHorizontal ?? 0) + Number(c.paddingRight ?? c.paddingHorizontal ?? 0);
  return (
    <ScrollView
      ref={r => {
        setRef(refFn, r && domRef(r, {
          get scrollLeft() { return pos.current.x; }, set scrollLeft(v: number) { r.scrollTo({ x: v }); },
          get scrollTop() { return pos.current.y; }, set scrollTop(v: number) { r.scrollTo({ y: v }); },
          get scrollWidth() { return pos.current.cw; }, get scrollHeight() { return pos.current.ch; },
          get clientWidth() { return pos.current.w; }, get clientHeight() { return pos.current.h; },
          scrollBy: (o: any) => r.scrollTo({ x: pos.current.x + (o.left ?? 0), y: pos.current.y + (o.top ?? 0), animated: true }),
          scrollTo: (o: any) => r.scrollTo({ x: o.left ?? 0, y: o.top ?? 0, animated: o.behavior === 'smooth' }),
        }));
      }}
      horizontal={horizontal}
      nestedScrollEnabled
      keyboardShouldPersistTaps="handled"
      showsHorizontalScrollIndicator={false}
      showsVerticalScrollIndicator={false}
      style={style}
      contentContainerStyle={contentStyle}
      scrollEventThrottle={32}
      onLayout={e => { pos.current.w = e.nativeEvent.layout.width; pos.current.h = e.nativeEvent.layout.height; if (horizontal && Math.abs(pos.current.w - width) > 0.5) setWidth(pos.current.w); }}
      onContentSizeChange={(w, h) => { pos.current.cw = w; pos.current.ch = h; }}
      onScroll={e => { pos.current.x = e.nativeEvent.contentOffset.x; pos.current.y = e.nativeEvent.contentOffset.y; onScroll?.({ target: { scrollLeft: pos.current.x, scrollTop: pos.current.y, scrollWidth: pos.current.cw, scrollHeight: pos.current.ch, clientWidth: pos.current.w, clientHeight: pos.current.h }, currentTarget: {} }); }}>
      {typeof children === 'function' ? children(width - pad) : children}
    </ScrollView>
  );
};

const Img = React.memo((props: Any) => {
  const { css } = useCss('img', props);
  const mode = useContext(LayoutContext);
  const row = useContext(RowWidth);
  const align = useContext(TextContext).align;
  const [src, setSrc] = useState(props.src);
  const [gone, setGone] = useState(false);
  const [ratio, setRatio] = useState<number>();
  const [natural, setNatural] = useState<number>();
  useEffect(() => { setSrc(props.src); setGone(false); }, [props.src]);
  if (css.display === 'none' || gone || !src) return null;
  const source = typeof src === 'number' ? src : LOCAL[src] ?? { uri: String(src).startsWith('/') ? SITE + src : String(src) };
  const view: Any = { ...css.view };
  rowPercent(view, row);
  if (css.position === 'absolute' || css.position === 'fixed') view.position = 'absolute';
  if (view.width === undefined && props.width) view.width = Number(props.width);
  if (view.height === undefined && props.height) view.height = Number(props.height);
  const sized = !((view.width === undefined || view.height === undefined || view.height === 'auto' || view.width === 'auto') && view.aspectRatio === undefined && !(view.position === 'absolute' && view.top !== undefined && view.bottom !== undefined));
  if (!sized) {
    if (view.height === 'auto') delete view.height;
    if (view.width === 'auto') delete view.width;
    view.aspectRatio = ratio ?? 1;
    // no size given: its own size, up to max-width
    if (view.width === undefined && view.height === undefined && view.position !== 'absolute') { view.width = natural ?? '100%'; view.maxWidth ??= '100%'; }
  }
  if (mode === 'block' && view.width !== '100%' && !view.alignSelf) view.alignSelf = align === 'center' ? 'center' : 'flex-start';
  const fit = css.fit;
  const image = (
    <Image
      // Android keeps a picture at its full size otherwise: dozens of tiles fill the graphics memory and each frame takes a second
      resizeMethod="resize"
      source={source as any}
      resizeMode={fit === 'cover' ? 'cover' : fit === 'contain' ? 'contain' : fit === 'none' ? 'center' : 'stretch'}
      style={view}
      onLoad={e => { const s = (e.nativeEvent as any).source; if (!sized && s?.width && s?.height) { setRatio(s.width / s.height); setNatural(s.width); } props.onLoad?.({ target: {}, currentTarget: {} }); }}
      onError={() => {
        const target: Any = { style: { set display(v: string) { if (v === 'none') setGone(true); } }, onerror: null, set src(v: string) { if (v !== src) setSrc(v); }, get src() { return src; }, parentElement: null, nextSibling: null, nextElementSibling: { style: {} } };
        props.onError?.({ target, currentTarget: target, preventDefault() {} });
      }}
    />
  );
  return props.onClick ? <Pressable onPress={e => props.onClick(pressEvent(e))} style={{ alignSelf: view.alignSelf, width: view.width === '100%' ? '100%' : undefined }}>{image}</Pressable> : image;
}, (a, b) => same(a, b, ['style'], ['onLoad', 'onError']));

// No page here asks for a file: the photo of the customer is changed in the Infinity profile.
const pickFiles = async (_props: Any) => {};

const two = (n: number) => String(n).padStart(2, '0');

const Input = (props: Any) => {
  const { type = 'text', value, defaultValue, onChange, disabled, readOnly, __area } = props;
  const [focused, setFocused] = useState(false);
  const { css, t, placeholder } = useCss(__area ? 'textarea' : 'input', props, `${focused ? 'f' : ''}${disabled ? 'x' : ''}`);
  const dark = useDark();
  const mode = useContext(LayoutContext);
  const form = useContext(FormContext);
  const label = useContext(LabelContext);
  const search = useContext(SearchContext);
  const [own, setOwn] = useState(defaultValue ?? '');
  const native = useRef<any>(null);
  // The field keeps its own text and is only corrected when the page wants something else. Sending every
  // letter back to the field, as the web does, loses letters when typing is faster than the page redraws.
  const wanted = String(value ?? own ?? '');
  const first = useRef(wanted).current;
  const typed = useRef(wanted);
  const latest = useRef(wanted);
  latest.current = wanted;
  const settle = useRef<any>(null);
  const correct = () => { if (latest.current !== typed.current) { typed.current = latest.current; native.current?.setNativeProps({ text: latest.current }); if (!focused) native.current?.setSelection?.(0, 0); } };
  useEffect(() => {
    clearTimeout(settle.current);
    if (wanted !== typed.current) settle.current = setTimeout(correct, Date.now() - typedAt.current < 400 ? 120 : 0);
  }, [wanted]); // eslint-disable-line react-hooks/exhaustive-deps
  const typedAt = useRef(0);
  useEffect(() => () => clearTimeout(settle.current), []);
  const emit = (extra: Any) => onChange?.({ target: { value: '', name: props.name, id: props.id, type, ...extra }, currentTarget: { value: extra.value, name: props.name }, preventDefault() {}, stopPropagation() {} });
  const toggle = () => { if (!disabled) emit({ checked: type === 'radio' ? true : !props.checked, value: props.value ?? 'on' }); };
  const press = type === 'file' ? () => { pickFiles(props); } : type === 'checkbox' || type === 'radio' ? toggle : () => native.current?.focus();
  if (label) label.press = press;
  if (css.display === 'none' && type !== 'file') return null;

  if (type === 'file') return <FileInput refFn={props.ref} press={press} />;
  if (type === 'hidden') return null;
  if (type === 'checkbox' || type === 'radio') {
    if (/sr-only|peer/.test(String(props.className)) && css.view.position === 'absolute') return null;
    const size = Number(css.view.width) || 13;
    return (
      <Pressable onPress={toggle} hitSlop={10} style={{ width: size, height: size, borderRadius: type === 'radio' ? size : 3, borderWidth: props.checked && type === 'radio' ? size / 3.2 : 1.2, borderColor: props.checked ? '#0F766E' : '#767676', backgroundColor: props.checked && type === 'checkbox' ? '#0F766E' : '#FFFFFF', alignItems: 'center', justifyContent: 'center', marginTop: css.view.marginTop, alignSelf: mode === 'block' ? 'flex-start' : undefined }}>
        {props.checked && type === 'checkbox' ? <Text style={{ color: '#FFF', fontSize: size * 0.75, lineHeight: size, includeFontPadding: false }}>✓</Text> : null}
      </Pressable>
    );
  }
  const shown = String(value ?? own ?? '');
  const view: Any = { ...css.view };
  if (css.position === 'absolute') view.position = 'absolute';
  if (mode === 'row' && view.flexShrink === undefined) view.flexShrink = 1;
  if (view.paddingVertical === undefined && view.paddingTop === undefined) view.paddingVertical = 0;
  if (type === 'date' || type === 'time') {
    const open = () => {
      if (disabled) return;
      const d = type === 'date' && shown ? new Date(`${shown}T00:00:00`) : new Date();
      if (type === 'time' && shown) d.setHours(Number(shown.split(':')[0]), Number(shown.split(':')[1]));
      DateTimePickerAndroid.open({ value: d, mode: type as any, minimumDate: props.min ? new Date(`${props.min}T00:00:00`) : undefined, maximumDate: props.max ? new Date(`${props.max}T00:00:00`) : undefined, onChange: (e: any, picked?: Date) => { if (e.type === 'set' && picked) { const v = type === 'date' ? `${picked.getFullYear()}-${two(picked.getMonth() + 1)}-${two(picked.getDate())}` : `${two(picked.getHours())}:${two(picked.getMinutes())}`; setOwn(v); emit({ value: v }); } } } as any);
    };
    return <Pressable onPress={open} style={view}><Text style={nativeText(t)}>{shown || (type === 'date' ? 'dd-mm-yyyy' : '--:--')}</Text></Pressable>;
  }
  // Android drops a text field's padding when its border or background changes, so the box is a view around it
  const pad: Any = {};
  const frame: Any = {};
  for (const k in view) (k.startsWith('padding') ? pad : frame)[k] = view[k];
  const area = __area && view.height === undefined && view.minHeight === undefined ? { minHeight: (props.rows ?? 2) * t.size * 1.5 + 16 } : null;
  const text = nativeText(t);
  delete text.lineHeight;
  const keyboard = type === 'tel' || props.inputMode === 'tel' ? 'phone-pad' : type === 'number' || props.inputMode === 'numeric' ? 'number-pad' : props.inputMode === 'decimal' ? 'decimal-pad' : type === 'email' ? 'email-address' : 'default';
  return (
    <View style={[styles.field, frame, area]}>
    <TextInput
      ref={r => { native.current = r; setRef(props.ref, r && domRef(r, { select() {}, get value() { return shown; } })); }}
      defaultValue={first}
      onChangeText={v => { typed.current = v; typedAt.current = Date.now(); clearTimeout(settle.current); settle.current = setTimeout(correct, 120); setOwn(v); search?.onText(v); emit({ value: v }); }}
      placeholder={props.placeholder}
      placeholderTextColor={placeholder ?? (dark ? '#71717A' : '#9CA3AF')}
      secureTextEntry={type === 'password'}
      keyboardType={keyboard as any}
      autoCapitalize={type === 'email' ? 'none' : (props.autoCapitalize as any)}
      autoComplete={props.autoComplete === 'one-time-code' ? 'sms-otp' : props.autoComplete === 'tel' ? 'tel' : undefined}
      autoFocus={props.autoFocus}
      maxLength={props.maxLength}
      editable={!disabled && !readOnly}
      multiline={!!__area}
      textAlignVertical={__area ? 'top' : 'center'}
      onFocus={() => { setFocused(true); props.onFocus?.({ target: domRef(native.current ?? {}, { value: shown, name: props.name }) }); }}
      onBlur={() => { setFocused(false); props.onBlur?.({ target: { value: shown, name: props.name } }); }}
      onKeyPress={e => props.onKeyDown?.({ key: e.nativeEvent.key, target: { value: shown }, preventDefault() {}, stopPropagation() {} })}
      onSubmitEditing={() => { let stop = false; const e = { key: 'Enter', target: { value: shown }, preventDefault() { stop = true; }, stopPropagation() {} }; props.onKeyDown?.(e); props.onKeyPress?.(e); if (!stop && !__area) form?.submit(); }}
      style={[text, styles.input, pad]}
    />
    </View>
  );
};
const FileInput = ({ refFn, press }: any) => {
  useEffect(() => { setRef(refFn, { click: press, value: '', files: [], style: {} }); });
  return null;
};

const Select = (props: Any) => {
  const { css, t } = useCss('input', props);
  const dark = useDark();
  const [open, setOpen] = useState(false);
  const options = flatten(props.children).map(o => ({ value: o.props.value ?? flatten(o.props.children).join(''), label: flatten(o.props.children).join(''), disabled: o.props.disabled }));
  const current = options.find(o => String(o.value) === String(props.value ?? ''));
  return (
    <>
      <Pressable disabled={props.disabled} style={[styles.select, css.view]} onPress={() => setOpen(true)}>
        <Text numberOfLines={1} style={[nativeText(t), styles.shrink]}>{current?.label ?? options[0]?.label}</Text>
        <Text style={nativeText(t)}>▾</Text>
      </Pressable>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => setOpen(false)}>
          <ScrollView style={[styles.options, { backgroundColor: themeColor('--background', dark) }]}>
            {options.filter(o => !o.disabled).map(o => (
              <Pressable key={String(o.value)} style={styles.option} onPress={() => { setOpen(false); props.onChange?.({ target: { value: o.value, name: props.name }, preventDefault() {}, stopPropagation() {} }); }}>
                <Text style={{ color: themeColor('--text-primary', dark), fontFamily: 'Inter-Medium', fontSize: 14 }}>{o.label}</Text>
              </Pressable>
            ))}
          </ScrollView>
        </Pressable>
      </Modal>
    </>
  );
};

// ---------- inline <svg> ----------
const SvgColor = createContext({ color: '#000', fill: 'none', stroke: 'none' });
const Svg = (props: Any) => {
  const { css, t } = useCss('svg', props);
  if (css.display === 'none') return null;
  const spin = /animate-spin/.test(String(props.className)) ? 'spin' : undefined;
  const width = css.view.width ?? props.width ?? 24; const height = css.view.height ?? props.height ?? 24;
  const paint = (v: any) => (v === undefined ? undefined : /currentcolor/i.test(String(v)) ? t.color : v);
  const fill = css.fill ?? paint(props.fill) ?? '#000'; const stroke = css.stroke ?? paint(props.stroke) ?? 'none';
  const rest: Any = { ...css.view, width: undefined, height: undefined };
  const svg = (
    <RNSvg.Svg width={width as any} height={height as any} viewBox={props.viewBox} fill={fill} stroke={stroke} strokeWidth={css.strokeWidth ?? props.strokeWidth} strokeLinecap={props.strokeLinecap} strokeLinejoin={props.strokeLinejoin} style={spin ? undefined : [css.position === 'absolute' && styles.absolute, rest, rest.flexShrink === undefined && styles.noShrink]}>
      <SvgColor.Provider value={{ color: t.color, fill, stroke }}>{props.children}</SvgColor.Provider>
    </RNSvg.Svg>
  );
  return spin ? <Spin on="spin" style={[rest, { width, height }]}>{svg}</Spin> : svg;
};
const svgPart = (name: string) => {
  const Part = (RNSvg as any)[name];
  return ({ className, children, ...p }: Any) => {
    const { color } = useContext(SvgColor);
    const out: Any = {};
    for (const k in p) out[k] = typeof p[k] === 'string' && /currentcolor/i.test(p[k]) ? color : p[k];
    if (typeof out.style === 'object') { Object.assign(out, out.style); delete out.style; }
    void className;
    return <Part {...out}>{children}</Part>;
  };
};

/** Icons from react-icons: drawn from the same path data */
export const IconView = ({ data, props }: { data: any; props: Any }) => {
  const { css, t } = useCss('svg', props);
  const { size, color: own, fill, strokeWidth, className, onClick } = props;
  // icons are the dearest things to draw: an unchanged one stays the very same element, which React skips
  const parts = useMemo(() => {
    if (!data) return null;
    const width = css.view.width ?? size ?? t.size; const height = css.view.height ?? size ?? t.size;
    const color = own ?? t.color;
    const a = data.attr ?? {};
    const paint = (v: any) => (v === undefined ? undefined : /currentcolor/i.test(String(v)) ? color : v);
    const draw = (n: any, i: number): any => {
      const Part = (RNSvg as any)[n.tag === 'path' ? 'Path' : n.tag.charAt(0).toUpperCase() + n.tag.slice(1)];
      if (!Part) return null;
      const at: Any = {};
      for (const k in n.attr) at[k] = paint(n.attr[k]);
      return <Part key={i} {...at}>{(n.child ?? []).map(draw)}</Part>;
    };
    const rest: Any = { ...css.view, width: undefined, height: undefined };
    const stroked = a.fill === 'none';
    const svg = (
      <RNSvg.Svg width={width as any} height={height as any} viewBox={a.viewBox} fill={css.fill ?? fill ?? paint(a.fill) ?? color} stroke={stroked ? color : a.stroke ? paint(a.stroke) : undefined} strokeWidth={css.strokeWidth ?? strokeWidth ?? a.strokeWidth ?? (stroked ? 2 : 0)} strokeLinecap={a.strokeLinecap} strokeLinejoin={a.strokeLinejoin}>
        {(data.child ?? []).map(draw)}
      </RNSvg.Svg>
    );
    return { svg, box: [css.position === 'absolute' && styles.absolute, rest, styles.noShrink, { width, height }] };
  }, [data, css, t, size, own, fill, strokeWidth]);
  if (!parts || css.display === 'none') return null;
  if (/animate-spin/.test(String(className))) return <Spin on="spin" style={parts.box}>{parts.svg}</Spin>;
  if (onClick) return <Pressable onPress={e => onClick(pressEvent(e))} style={parts.box}>{parts.svg}</Pressable>;
  return <View style={parts.box}>{parts.svg}</View>;
};

/** <motion.div drag="x"> — the slide-to-confirm control */
export const DragX = ({ constraints, snapBack, onDragEnd, children }: any) => {
  const x = useRef(new Animated.Value(0)).current;
  const end = useRef(onDragEnd);
  end.current = onDragEnd;
  const max = constraints?.right ?? 200;
  // constraints of 0 both ways: a swipe, not a slider
  const swipe = constraints?.left === 0 && constraints?.right === 0;
  const pan = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => !swipe,
    onMoveShouldSetPanResponder: (_e, g) => !swipe || Math.abs(g.dx) > 12,
    onPanResponderTerminationRequest: () => false,
    onPanResponderMove: (_e, g) => x.setValue(swipe ? g.dx * 0.4 : Math.min(max, Math.max(0, g.dx))),
    onPanResponderRelease: (e, g) => { end.current?.(e, { offset: { x: swipe ? g.dx : Math.min(max, g.dx), y: 0 } }); if (snapBack || swipe) Animated.spring(x, { toValue: 0, useNativeDriver: true }).start(); },
  })).current;
  return <Animated.View {...pan.panHandlers} style={[swipe ? (children?.props?.style?.position === 'absolute' ? StyleSheet.absoluteFill : null) : styles.start, { transform: [{ translateX: x }] }]}>{children}</Animated.View>;
};

/** <video>: the pages use it for short silent loops and for reels with controls */
const Film = (props: Any) => {
  const { css } = useCss('video', props);
  const [paused, setPaused] = useState(!props.autoPlay);
  const src = props.src ?? flatten(props.children).find(c => c.props?.src)?.props.src;
  useEffect(() => {
    setRef(props.ref, { play: () => { setPaused(false); return Promise.resolve(); }, pause: () => setPaused(true), load() {}, muted: true, currentTime: 0, style: {}, get paused() { return paused; } });
  });
  // Films under another page would go on playing and slow the phone down.
  const front = useContext(FrontContext);
  if (css.display === 'none' || !src || !front) return null;
  const view: Any = { ...css.view };
  if (css.position === 'absolute') view.position = 'absolute';
  if (view.height === undefined && view.aspectRatio === undefined && view.position !== 'absolute') view.aspectRatio = 16 / 9;
  const film = (
    <Video source={{ uri: String(src).startsWith('/') ? SITE + src : String(src) }} style={[view, { overflow: 'hidden' }]} resizeMode={css.fit === 'contain' ? 'contain' : 'cover'} repeat={!!props.loop} muted={props.muted !== undefined ? props.muted !== false : false} paused={paused} controls={!!props.controls} poster={props.poster ? { source: { uri: props.poster } } : undefined} disableFocus viewType={ViewType.TEXTURE} shutterColor="transparent" onError={() => props.onError?.({ target: { style: {} }, currentTarget: { style: {} } })} onEnd={() => props.onEnded?.({ target: {} })} />
  );
  return props.onClick ? <Pressable style={{ width: view.width, height: view.height }} onPress={e => props.onClick(pressEvent(e))}>{film}</Pressable> : film;
};

export const sameIcon = (a: Any, b: Any) => same(a, b, ['style']);
const tagged = <P,>(tag: string, C: React.ComponentType<P>) => { (C as any).__tag = tag; C.displayName = `W.${tag}`; return C as any; };
const box = (tag: string) => tagged(tag, (props: Any) => <Box tag={tag} {...props} />);
const nothing = (tag: string) => tagged(tag, () => null);

const cache: Record<string, any> = {
  img: tagged('img', Img),
  input: tagged('input', Input),
  textarea: tagged('textarea', (p: Any) => <Input {...p} __area />),
  select: tagged('select', Select),
  svg: tagged('svg', Svg),
  style: nothing('style'), iframe: nothing('iframe'), audio: nothing('audio'), col: nothing('col'), colgroup: nothing('colgroup'), option: nothing('option'), source: nothing('source'),
  video: tagged('video', Film),
  path: svgPart('Path'), circle: svgPart('Circle'), line: svgPart('Line'), rect: svgPart('Rect'), polyline: svgPart('Polyline'), polygon: svgPart('Polygon'), g: svgPart('G'), defs: svgPart('Defs'), linearGradient: svgPart('LinearGradient'), stop: svgPart('Stop'), ellipse: svgPart('Ellipse'),
};
export const W: Record<string, any> = new Proxy(cache, { get: (c, tag: string) => (c[tag] ??= box(tag)) });
void DateTimePicker;
void displayOf;

const styles = StyleSheet.create({
  shrink: { flexShrink: 1 },
  start: { alignSelf: 'flex-start' },
  noShrink: { flexShrink: 0 },
  absolute: { position: 'absolute', zIndex: 1 },
  inlineRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  cells: { flexDirection: 'row', flexGrow: 1, flexShrink: 1 },
  cell: { flexGrow: 1, flexShrink: 1, flexBasis: 0 },
  field: { overflow: 'hidden', justifyContent: 'center' },
  input: { flexGrow: 1, minWidth: 0, minHeight: 0 },
  select: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  backdrop: { flex: 1, justifyContent: 'center', padding: 24, backgroundColor: 'rgba(0,0,0,0.5)' },
  options: { flexGrow: 0, maxHeight: '70%', borderRadius: 12 },
  option: { padding: 14 },
});
