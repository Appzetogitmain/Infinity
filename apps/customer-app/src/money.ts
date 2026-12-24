/** Whole rupees from typed or pasted text, such as "₹1,500.50". Paise are dropped. */
export function toRupees(text: string) {
  return text
    .replace(/\.\d{0,2}\D*$/, '')
    .replace(/\D/g, '')
    .replace(/^0+/, '')
    .slice(0, 6)
}

/** 150000 becomes 1,50,000. Also groups an amount that is still being typed. */
export function showRupees(rupees: string) {
  return rupees.replace(/(\d)(?=(\d\d)+\d$)/g, '$1,')
}
