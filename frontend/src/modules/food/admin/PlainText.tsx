import type { ReactNode } from 'react'

/** Bold for the parts between two pairs of stars. */
const inline = (line: string): ReactNode[] =>
  line.split(/\*\*(.+?)\*\*/g).map((part, index) => (index % 2 ? <strong key={index}>{part}</strong> : part))

const heading = 'pt-2 font-bold text-slate-900'
const sizes = ['text-2xl', 'text-xl', 'text-lg']

/** Shows a page as it was written: # headings, - bullet points, **bold**. React escapes it, so it can hold no HTML. */
export function PlainText({ text }: { text: string }) {
  return (
    <div className="space-y-2 leading-relaxed text-slate-700">
      {text.split('\n').map((raw, index) => {
        const line = raw.trim()
        const [, marks, title] = /^(#{1,3})\s+(.*)$/.exec(line) ?? []
        if (marks && title) return <p key={index} role="heading" aria-level={marks.length + 1} className={`${heading} ${sizes[marks.length - 1]}`}>{inline(title)}</p>
        const bullet = /^[-*]\s+(.*)$/.exec(line)?.[1]
        if (bullet) return <p key={index} className="flex gap-2 pl-4"><span aria-hidden>•</span><span>{inline(bullet)}</span></p>
        return line ? <p key={index}>{inline(line)}</p> : <div key={index} className="h-2" />
      })}
    </div>
  )
}
