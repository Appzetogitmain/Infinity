/* eslint-disable */
// @ts-nocheck -- a screen file of Doormeets as it is there; its data comes from ../bridge
import React, { createContext, useContext, useSyncExternalStore } from 'react';
import { URLSearchParams } from './dom';
import { W } from './elements';
import { currentParams, go, PageParams, subscribe } from './navigate';

// react-router-dom, on top of the native stack
export const RouteContext = createContext<{ params: PageParams; match: Record<string, string>; key: string } | null>(null);

const locationCache = new WeakMap<object, any>();
const toLocation = (p: PageParams) => {
  const hit = locationCache.get(p);
  if (hit) return hit;
  const [pathname, query] = p.path.split('?');
  const l = { pathname, search: query ? `?${query}` : '', hash: '', state: p.state ?? null, key: p.path };
  locationCache.set(p, l);
  return l;
};
export const useNavigate = () => go;
export const useLocation = () => {
  const route = useContext(RouteContext);
  // a page's own address never changes; only what is outside the pages follows the current one
  const here = useSyncExternalStore(subscribe, () => route?.params ?? currentParams());
  return toLocation(here);
};
export const useParams = () => useContext(RouteContext)?.match ?? {};
export const useSearchParams = (): [URLSearchParams, (next: any) => void] => {
  const l = useLocation();
  return [React.useMemo(() => new URLSearchParams(l.search), [l.search]), next => go(`${l.pathname}?${new URLSearchParams(next).toString()}`, { replace: true, state: l.state })];
};
export const Link = ({ to, state, replace, children, ...rest }: any) => <W.a {...rest} onClick={(e: any) => { rest.onClick?.(e); go(to, { state, replace }); }}>{children}</W.a>;
(Link as any).__tag = 'a';
export const NavLink = Link;
export const Navigate = ({ to, replace, state }: any) => { React.useEffect(() => { go(to, { replace, state }); }, [to, replace, state]); return null; };
export const Outlet = () => null;
