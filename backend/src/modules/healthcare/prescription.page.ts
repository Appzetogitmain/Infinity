import { genderNames } from '@contracts/healthcare'
import { howToTake, type PrescriptionDto } from '@contracts/healthcare/medical'

const signs: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }
/** Everything on the page was typed by somebody, so nothing goes in without this. */
export const escape = (text: string) => text.replace(/[&<>"']/g, (sign) => signs[sign]!).replace(/\n/g, '<br>')
const day = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'long', year: 'numeric' })

/** A page that a phone or computer prints or saves as a PDF. No scripts, and nothing is loaded from elsewhere. */
export function prescriptionPage(one: PrescriptionDto) {
  const part = (title: string, body: string) => (body ? `<h2>${title}</h2>${body}` : '')
  const words = (text: string) => (text ? `<p>${escape(text)}</p>` : '')
  const rows = one.medicines
    .map((medicine, i) => `<tr><td>${i + 1}</td><td><b>${escape(medicine.name)}</b><br>${escape(medicine.dose)}</td><td>${escape(howToTake(medicine))}${medicine.note ? `<br>${escape(medicine.note)}` : ''}</td></tr>`)
    .join('')
  const patient = [one.patient.name, `${one.patient.age} years`, one.patient.gender ? genderNames[one.patient.gender] : ''].filter(Boolean).join(', ')
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">
<title>Prescription ${escape(one.number)}</title>
<style>
body{font:15px/1.5 system-ui,sans-serif;color:#0d1b36;max-width:760px;margin:0 auto;padding:24px}
header{display:flex;flex-wrap:wrap;justify-content:space-between;gap:16px;border-bottom:3px solid #1660e8;padding-bottom:14px}
h1{font-size:20px;margin:0}h2{font-size:14px;color:#0b47b8;margin:22px 0 4px}p{margin:0}small{color:#4b5a73}
table{width:100%;border-collapse:collapse}td{border-bottom:1px solid #dce6f7;padding:8px 6px;vertical-align:top}
footer{margin-top:36px;border-top:1px solid #dce6f7;padding-top:12px}tr{break-inside:avoid}
</style></head><body>
<header><div><h1>${escape(one.doctor.name)}</h1><p>${escape(one.doctor.qualification)}</p><small>${escape(one.doctor.council)}, registration ${escape(one.doctor.registrationNumber)}</small></div>
<div><b>${escape(one.place.name)}</b><p>${escape(one.place.addressLine)}</p><small>${escape(one.place.phone)}</small></div></header>
<p style="margin-top:14px"><b>${escape(patient)}</b></p><small>Visit on ${day.format(new Date(one.visitAt))}, #${escape(one.number)}</small>
${part('Diagnosis', words(one.diagnosis))}
${part('Medicines', rows && `<table>${rows}</table>`)}
${part('Tests', one.tests.length ? `<ul>${one.tests.map((test) => `<li>${escape(test)}</li>`).join('')}</ul>` : '')}
${part('Advice', words(one.advice))}
${part('Come again', one.followUpOn ? `<p>${day.format(new Date(`${one.followUpOn}T00:00:00+05:30`))}</p>` : '')}
<footer><small>Written on ${day.format(new Date(one.writtenAt))}. The clinic confirmed that ${escape(one.doctor.name)} checked and approved it. It has no handwritten or digital signature.</small></footer>
</body></html>`
}
