import { z } from 'zod'
import { genders } from './index'

/**
 * What a patient tells the doctor, and the prescription of the doctor. Medical data: encrypted, and only while the
 * server has HEALTHCARE_RECORDS_ENABLED switched on. Only the customer and the clinic of the appointment read it.
 */
const text = (max: number) => z.string().trim().max(max)

/* ---------- From the patient ---------- */

export const intakeInputSchema = z.object({
  problem: text(2000).min(3, 'Write what the problem is.'),
  /** Such as "3 days". */
  since: text(60).default(''),
  allergies: text(300).default(''),
  /** Such as diabetes, blood pressure or a pregnancy. */
  conditions: text(500).default(''),
  /** Taken now. */
  medicines: text(500).default(''),
  /** The customer agrees that we keep it and show it to this clinic. Without this nothing is saved. */
  consent: z.literal('yes', 'Please agree first that the clinic can read this.'),
})
export type IntakeInput = z.infer<typeof intakeInputSchema>
export const intakeSchema = intakeInputSchema.omit({ consent: true })
export type IntakeDto = z.infer<typeof intakeSchema>
export const intakeLabels = [
  ['problem', 'Problem'], ['since', 'Since'], ['allergies', 'Allergies'], ['conditions', 'Other conditions'], ['medicines', 'Medicines taken now'],
] as const satisfies readonly (readonly [keyof IntakeDto, string])[]

/* ---------- From the doctor ---------- */

export const medicineTimes = ['morning', 'noon', 'evening', 'night'] as const
export type MedicineTime = (typeof medicineTimes)[number]
export const medicineTimeNames: Record<MedicineTime, string> = { morning: 'Morning', noon: 'Noon', evening: 'Evening', night: 'Night' }
export const foods = ['after', 'before', 'any'] as const
export type Food = (typeof foods)[number]
export const foodNames: Record<Food, string> = { after: 'After food', before: 'Before food', any: 'Any time' }

export const medicineSchema = z.object({
  name: text(120).min(2, 'Enter the name of the medicine.'),
  /** Such as "500 mg, 1 tablet". */
  dose: text(60).min(1, 'Enter the dose.'),
  /** Empty: only when needed. */
  times: z.array(z.enum(medicineTimes)).max(medicineTimes.length),
  food: z.enum(foods),
  days: z.number().int().min(1, 'Enter 1 to 365 days.').max(365, 'Enter 1 to 365 days.'),
  note: text(200).default(''),
})
export type Medicine = z.infer<typeof medicineSchema>
/** "Morning, Night. After food. 5 days" */
export const howToTake = ({ times, food, days }: Pick<Medicine, 'times' | 'food' | 'days'>) =>
  [
    medicineTimes.filter((time) => times.includes(time)).map((time) => medicineTimeNames[time]).join(', ') || 'Only when needed',
    ...(food === 'any' ? [] : [foodNames[food]]),
    `${days} ${days === 1 ? 'day' : 'days'}`,
  ].join('. ')

export const prescriptionInputSchema = z.object({
  diagnosis: text(500).min(2, 'Enter the diagnosis.'),
  medicines: z.array(medicineSchema).max(30).default([]),
  tests: z.array(text(120).min(1)).max(20).default([]),
  advice: text(2000).default(''),
  /** Come again this many days after the visit. */
  followUpDays: z.number().int().min(1, 'Enter 1 to 365 days.').max(365, 'Enter 1 to 365 days.').nullable().default(null),
  /** The login belongs to the clinic, so somebody has to say that the doctor stands behind it. */
  approved: z.literal('yes', 'The doctor must check and approve the prescription.'),
})
export type PrescriptionInput = z.infer<typeof prescriptionInputSchema>
export const prescriptionSchema = prescriptionInputSchema.omit({ approved: true }).extend({
  number: z.string(),
  visitAt: z.iso.datetime(),
  followUpOn: z.iso.date().nullable(),
  patient: z.object({ name: z.string(), age: z.number().int(), gender: z.enum(genders).nullable() }),
  /** As they were when it was written. */
  doctor: z.object({ name: z.string(), qualification: z.string(), council: z.string(), registrationNumber: z.string() }),
  place: z.object({ name: z.string(), addressLine: z.string(), phone: z.string() }),
  writtenAt: z.iso.datetime(),
  changedAt: z.iso.datetime(),
})
export type PrescriptionDto = z.infer<typeof prescriptionSchema>

/** All that the clinic sees on the page of a patient. */
export const patientFileSchema = z.object({
  intake: intakeSchema.nullable(),
  prescription: prescriptionSchema.nullable(),
  /** Null: it can be written now. Otherwise why not. */
  blocked: z.string().nullable(),
  /** Earlier finished visits of the same patient at this clinic, the latest first. */
  past: z.array(z.object({ id: z.uuid(), title: z.string(), startAt: z.iso.datetime(), prescription: prescriptionSchema.nullable() })),
})
export type PatientFileDto = z.infer<typeof patientFileSchema>
