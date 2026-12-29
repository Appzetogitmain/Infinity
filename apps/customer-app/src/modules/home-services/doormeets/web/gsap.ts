/* eslint-disable */
// @ts-nocheck -- a screen file of Doormeets as it is there; its data comes from ../bridge
// Decorative animations only; the end state is what the page already shows
const done = (_t?: any, o?: any, o2?: any) => { const c = (o2 ?? o)?.onComplete; if (c) setTimeout(c, 0); return api; };
const api: any = { to: done, from: done, fromTo: (_t: any, _a: any, b: any) => done(_t, b), set: () => api, timeline: () => api, killTweensOf() {}, registerPlugin() {}, context: (f: any) => { f?.(); return { revert() {} }; }, kill() {}, add: () => api, play: () => api, pause: () => api, delayedCall: (s: number, f: any) => setTimeout(f, s * 1000) };
export const gsap = api;
export const ScrollTrigger: any = { create: () => ({ kill() {} }), refresh() {}, getAll: () => [], batch() {}, config() {}, update() {} };
export default api;
