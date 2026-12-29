/* eslint-disable */
// @ts-nocheck -- a screen file of Doormeets as it is there; its data comes from ../bridge
import { setLanguage } from '../translate';

// the page waits for this, so it has to be a promise
export const translatePage = async (lang: string) => { setLanguage(lang); };
export const startObserving = (getLang?: () => string) => { if (getLang) setLanguage(getLang()); };
export const stopObserving = () => {};
export const resetTranslationState = () => {};
