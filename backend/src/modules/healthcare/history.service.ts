import type { AppointmentMode, HealthcareState } from '@contracts/healthcare'
import type { HistoryDto, ListHistory } from '@contracts/healthcare/history'
import { db } from '@/config/database'
import { addDays, startOfDate } from '@/core/booking/hours'
import type { Prisma } from '@/generated/prisma/client'
import { earningsOf } from './rules'

const PAGE = 30
const missed = ['cancelled', 'declined', 'expired', 'no_show']

/** The ended appointments of one clinic, the latest first, with what each one brought. */
export async function placeHistory(placeId: string, { from, to, view, page }: ListHistory): Promise<HistoryDto> {
  const within: Prisma.HealthAppointmentWhereInput = {
    placeId,
    startAt: { ...(from ? { gte: new Date(startOfDate(from)) } : {}), ...(to ? { lt: new Date(startOfDate(addDays(to, 1))) } : {}) },
  }
  const completed = { ...within, order: { status: 'completed' } }
  const others = { ...within, order: { status: { in: missed } } }
  const all = { ...within, order: { status: { in: ['completed', ...missed] } } }
  const sums = { paidPaise: true, collectedPaise: true, refundPaise: true, commissionPaise: true, couponPaise: true } as const
  const [done, rest, rows] = await Promise.all([
    db.healthAppointment.aggregate({ where: completed, _count: true, _sum: sums }),
    db.healthAppointment.aggregate({ where: others, _count: true, _sum: sums }),
    db.healthAppointment.findMany({
      where: { all, completed, missed: others }[view],
      include: { order: { select: { status: true } }, doctor: { select: { name: true } }, offer: { select: { name: true } } },
      // Two can start at the same time, so the id keeps the pages apart.
      orderBy: [{ startAt: 'desc' }, { orderId: 'desc' }],
      skip: (page - 1) * PAGE,
      take: PAGE + 1,
    }),
  ])
  const numbers = ({ paidPaise, collectedPaise, refundPaise, commissionPaise, couponPaise }: typeof done._sum) => ({
    paidPaise: paidPaise ?? 0, collectedPaise: collectedPaise ?? 0, refundPaise: refundPaise ?? 0, commissionPaise: commissionPaise ?? 0, couponPaise: couponPaise ?? 0,
  })
  const [a, b] = [earningsOf(numbers(done._sum), true), earningsOf(numbers(rest._sum), false)]
  return {
    totals: {
      completed: done._count,
      missed: rest._count,
      feesPaise: a.feesPaise + b.feesPaise,
      commissionPaise: a.commissionPaise + b.commissionPaise,
      earnedPaise: a.earnedPaise + b.earnedPaise,
      collectedPaise: a.collectedPaise + b.collectedPaise,
      balancePaise: a.balancePaise + b.balancePaise,
    },
    items: rows.slice(0, PAGE).map((row) => ({
      id: row.orderId,
      number: row.number,
      status: row.order.status as HealthcareState,
      mode: row.mode as AppointmentMode,
      title: row.doctor?.name ?? row.offer?.name ?? '',
      patient: { name: row.patientName, age: row.patientAge },
      startAt: row.startAt.toISOString(),
      reason: row.reason,
      collectedBy: row.collectedBy,
      ...earningsOf(row, row.order.status === 'completed'),
    })),
    hasMore: rows.length > PAGE,
  }
}
