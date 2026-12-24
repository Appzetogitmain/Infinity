export const rupees = (paise: number) =>
  `${paise < 0 ? '−' : ''}₹${(Math.abs(paise) / 100).toLocaleString('en-IN', {
    maximumFractionDigits: 2,
    minimumFractionDigits: paise % 100 ? 2 : 0,
  })}`

export const showDate = (iso: string) =>
  new Date(iso).toLocaleString('en-IN', {
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    month: 'short',
  })

/** For things that must be sent once, such as an order. */
export const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`
