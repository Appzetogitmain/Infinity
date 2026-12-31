import type { Response } from 'express'
import { z } from 'zod'
import { bookedForKinds, genders, type Patient } from '@contracts/healthcare'
import { intakeSchema, prescriptionInputSchema, prescriptionSchema, type IntakeDto, type IntakeInput, type PatientFileDto, type PrescriptionDto, type PrescriptionInput } from '@contracts/healthcare/medical'
import { db } from '@/config/database'
import { addDays, dateOf } from '@/core/booking/hours'
import { open, seal } from '@/core/settings/secret-box'
import type { HealthPrescription, Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { find, ofCustomer, ofPlace, type AppointmentRow } from './appointments.view'
import { prescriptionPage } from './prescription.page'
import { openLink, sealLink, secret } from './records.service'
import { clinicReadsIntake, prescriptionBlocked } from './rules'
import { tellNews } from './tell'

/**
 * What a patient tells the doctor, and the prescription. Both are encrypted. Only the customer and the clinic of the
 * appointment read them, admins cannot, and every look and change of the clinic is in the log.
 */

type Action = 'intake.save' | 'intake.delete' | 'prescription.save' | 'prescription.open' | 'file.read'
const log = (tx: Prisma.TransactionClient, appointmentId: string, actorId: string, action: Action) => tx.healthMedicalLog.create({ data: { appointmentId, actorId, action } })
const canTell = ['awaiting_payment', 'requested', 'confirmed', 'arrived']

/* ---------- The customer ---------- */

/** People this customer booked for before, the latest first, so nobody types them again. */
export async function earlierPatients(customerId: string): Promise<Patient[]> {
  const rows = await db.healthAppointment.findMany({ where: { order: { customerId } }, orderBy: { createdAt: 'desc' }, take: 50 })
  const people = new Map<string, Patient>()
  for (const row of rows) {
    const key = row.patientName.toLowerCase()
    if (people.has(key)) continue
    people.set(key, {
      name: row.patientName, age: row.patientAge, phone: row.patientPhone,
      gender: genders.find((one) => one === row.patientGender) ?? null, bookedFor: bookedForKinds.find((one) => one === row.bookedFor) ?? null,
    })
  }
  return [...people.values()].slice(0, 8)
}

const readIntake = (details: string): IntakeDto => intakeSchema.parse(JSON.parse(open(details, secret())))

export async function ownIntake(customerId: string, orderId: string): Promise<IntakeDto | null> {
  await find(ofCustomer(customerId), orderId)
  const row = await db.healthIntake.findUnique({ where: { appointmentId: orderId } })
  return row && readIntake(row.details)
}
export async function saveIntake(customerId: string, orderId: string, input: IntakeInput): Promise<IntakeDto> {
  const { order } = await find(ofCustomer(customerId), orderId)
  if (!canTell.includes(order.status)) throw ApiError.conflict('This appointment is over.', 'NOT_ALLOWED')
  const intake = intakeSchema.parse(input)
  const data = { details: seal(JSON.stringify(intake), secret()), consentAt: new Date() }
  await db.$transaction(async (tx) => {
    await tx.healthIntake.upsert({ where: { appointmentId: orderId }, create: { appointmentId: orderId, ...data }, update: data })
    await log(tx, orderId, customerId, 'intake.save')
  })
  return intake
}
export async function deleteIntake(customerId: string, orderId: string) {
  await find(ofCustomer(customerId), orderId)
  await db.$transaction(async (tx) => {
    const { count } = await tx.healthIntake.deleteMany({ where: { appointmentId: orderId } })
    if (count) await log(tx, orderId, customerId, 'intake.delete')
  })
}

/* ---------- The prescription ---------- */

const contentSchema = prescriptionInputSchema.omit({ approved: true }).extend({ doctor: prescriptionSchema.shape.doctor, place: prescriptionSchema.shape.place })
function toPrescription(row: HealthPrescription, visit: AppointmentRow): PrescriptionDto {
  const content = contentSchema.parse(JSON.parse(open(row.details, secret())))
  return {
    ...content,
    number: visit.number,
    visitAt: visit.startAt.toISOString(),
    followUpOn: content.followUpDays === null ? null : addDays(dateOf(visit.startAt), content.followUpDays),
    patient: { name: visit.patientName, age: visit.patientAge, gender: genders.find((one) => one === visit.patientGender) ?? null },
    writtenAt: row.createdAt.toISOString(),
    changedAt: row.updatedAt.toISOString(),
  }
}
async function prescriptionOf(visit: AppointmentRow) {
  const row = await db.healthPrescription.findUnique({ where: { appointmentId: visit.orderId } })
  return row && toPrescription(row, visit)
}
export const ownPrescription = async (customerId: string, orderId: string) => prescriptionOf(await find(ofCustomer(customerId), orderId))

const linkSchema = z.object({ prescription: z.uuid(), expires: z.number() })
/** For the browser of the phone, which cannot sign in. */
export async function linkToPrescription(customerId: string, orderId: string) {
  await find(ofCustomer(customerId), orderId)
  if (!(await db.healthPrescription.count({ where: { appointmentId: orderId } }))) throw ApiError.notFound('Prescription')
  await log(db, orderId, customerId, 'prescription.open')
  return { path: `/healthcare/prescriptions/${sealLink({ prescription: orderId })}` }
}
export async function sendPrescription(res: Response, token: string) {
  const link = openLink(token, linkSchema)
  const one = link && (await prescriptionOf(await find({}, link.prescription)))
  if (!one) throw ApiError.notFound('Prescription')
  res.setHeader('Cache-Control', 'private, no-store')
  res.setHeader('Referrer-Policy', 'no-referrer')
  res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'")
  res.type('html').send(prescriptionPage(one))
}

/* ---------- The clinic ---------- */

export async function patientFile(ownerId: string, placeId: string, orderId: string): Promise<PatientFileDto> {
  const visit = await find(ofPlace(placeId), orderId)
  const [intake, written, past] = await Promise.all([
    clinicReadsIntake(visit.order.status, visit.endAt) ? db.healthIntake.findUnique({ where: { appointmentId: orderId } }) : null,
    db.healthPrescription.findUnique({ where: { appointmentId: orderId } }),
    db.healthAppointment.findMany({
      // One customer books for a family, so the name must be the same too.
      where: {
        placeId, orderId: { not: orderId }, startAt: { lt: visit.startAt }, patientName: { equals: visit.patientName, mode: 'insensitive' },
        order: { customerId: visit.order.customerId, status: 'completed' },
      },
      include: { order: true, place: true, doctor: true, offer: true, review: { select: { id: true } }, intake: { select: { appointmentId: true } }, prescription: true },
      orderBy: { startAt: 'desc' },
      take: 20,
    }),
  ])
  await log(db, orderId, ownerId, 'file.read')
  return {
    intake: intake && readIntake(intake.details),
    prescription: written && toPrescription(written, visit),
    blocked: prescriptionBlocked({ status: visit.order.status, hasDoctor: visit.doctorId !== null, endAt: visit.endAt, writtenAt: written?.createdAt }),
    past: past.map((one) => ({
      id: one.orderId, title: one.doctor?.name ?? one.offer?.name ?? '', startAt: one.startAt.toISOString(), prescription: one.prescription && toPrescription(one.prescription, one),
    })),
  }
}

export async function savePrescription(ownerId: string, placeId: string, orderId: string, input: PrescriptionInput): Promise<PatientFileDto> {
  const visit = await find(ofPlace(placeId), orderId)
  const before = await db.healthPrescription.findUnique({ where: { appointmentId: orderId } })
  const blocked = prescriptionBlocked({ status: visit.order.status, hasDoctor: visit.doctorId !== null, endAt: visit.endAt, writtenAt: before?.createdAt })
  if (blocked || !visit.doctor) throw ApiError.conflict(blocked ?? 'Only a doctor writes a prescription.', 'NOT_ALLOWED')
  const { doctor, place } = visit
  const content = contentSchema.parse({ ...input, doctor, place })
  const details = seal(JSON.stringify(content), secret())
  await db.$transaction(async (tx) => {
    await tx.healthPrescription.upsert({ where: { appointmentId: orderId }, create: { appointmentId: orderId, details }, update: { details } })
    await log(tx, orderId, ownerId, 'prescription.save')
  })
  void tellNews(orderId)
  return patientFile(ownerId, placeId, orderId)
}
