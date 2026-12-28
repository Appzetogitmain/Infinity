import type { ReactNode } from 'react'

/** The page frame of the Aodo admin: one large card with a gradient heading. */
type PageProps = { eyebrow: string; title: string; action?: ReactNode; children: ReactNode; noHeading?: boolean }

/** `noHeading`: for a dashboard, whose name the top bar already shows. */
export function AdminPage({ eyebrow, title, action, children, noHeading }: PageProps) {
  return (
    <div className="px-4 pt-4 pb-10 lg:px-6">
      <div className="overflow-hidden rounded-3xl border border-neutral-200 bg-white shadow-[0_30px_120px_-60px_rgba(0,0,0,0.28)]">
        {!noHeading && (
          <div className="flex flex-col gap-4 border-b border-neutral-200 bg-linear-to-br from-white via-neutral-50 to-neutral-100 px-6 py-5 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <p className="text-xs tracking-[0.2em] text-neutral-500 uppercase">{eyebrow}</p>
              <h1 className="text-2xl font-semibold text-neutral-900">{title}</h1>
            </div>
            {action}
          </div>
        )}
        <div className="space-y-8 px-6 py-6">{children}</div>
      </div>
    </div>
  )
}

export function Section({ title, note, children }: { title: string; note: string; children: ReactNode }) {
  return (
    <div className="space-y-3">
      <div>
        <h2 className="text-sm font-semibold tracking-wide text-neutral-500 uppercase">{title}</h2>
        <p className="text-xs text-neutral-400">{note}</p>
      </div>
      {children}
    </div>
  )
}

export function EmptyState({ title, note }: { title: string; note: string }) {
  return (
    <div className="rounded-xl border border-dashed border-neutral-300 px-6 py-16 text-center">
      <p className="text-sm font-medium text-neutral-800">{title}</p>
      <p className="mt-1 text-xs text-neutral-500">{note}</p>
    </div>
  )
}
