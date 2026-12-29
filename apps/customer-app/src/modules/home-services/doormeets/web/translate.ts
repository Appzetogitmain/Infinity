import { t } from '../../../../language'

/** The language is the one chosen in Infinity, so the pages do not choose their own. */
export const setLanguage = () => {}
export const useLanguage = () => ''
export const translate = (text: string) => t(text)
