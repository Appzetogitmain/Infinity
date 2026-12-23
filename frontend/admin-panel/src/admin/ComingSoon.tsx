import { AdminPage, EmptyState } from './ui'

export function AdminComingSoon({ eyebrow, title }: { eyebrow: string; title: string }) {
  return (
    <AdminPage eyebrow={eyebrow} title={title}>
      <EmptyState title="Coming soon" note="This page will open once its backend is built." />
    </AdminPage>
  )
}
