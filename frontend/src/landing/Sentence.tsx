/** All 49 categories in one long sentence. Its words fill with ink as the reader comes down to them. */
import { Fragment, useEffect, useRef } from 'react'
import { first, later, services } from './content'
import { whileSeen } from './motion'
import { Picture } from './Picture'

const words = (text: string, look = '') =>
  text.split(' ').map((word, i) => (
    <span className={look} key={i}>
      {word}{' '}
    </span>
  ))

export function Sentence({ still }: { still: boolean }) {
  const section = useRef<HTMLElement>(null)

  useEffect(() => {
    const root = section.current
    if (!root) return
    const parts = [...root.querySelectorAll<HTMLElement>('.lp-long > span')]
    if (still) {
      for (const part of parts) part.classList.add('is-in')
      return
    }
    let width = 0
    let height = 0
    let inked = 0
    /** How far down each word stands. A word further right in a line counts as a little lower. */
    let places: number[] = []
    return whileSeen(root, ({ at }) => {
      if (root.clientWidth !== width || root.clientHeight !== height) {
        width = root.clientWidth
        height = root.clientHeight
        const lineHeight = parts[0]!.offsetHeight
        places = parts.map((part) => part.offsetTop + (part.offsetLeft / width) * lineHeight)
      }
      const reader = (at + 0.7) * window.innerHeight
      while (inked < parts.length && places[inked]! < reader) parts[inked++]!.classList.add('is-in')
      while (inked > 0 && places[inked - 1]! >= reader) parts[--inked]!.classList.remove('is-in')
    })
  }, [still])

  return (
    <section className="lp-wrap lp-sentence" ref={section}>
      <h2 className="lp-sr">The 49 categories planned for Infinity</h2>
      <p className="lp-long">
        {words('Infinity starts with')}
        {first.map((name, i) => (
          <Fragment key={name}>
            {i === first.length - 1 && words('and')}
            <span className={services[i]!.ready ? 'is-now' : ''}>
              <Picture at={i} />
              {name}
              {i < first.length - 1 ? ', ' : '. '}
            </span>
          </Fragment>
        ))}
        {words('Then it grows to', 'is-later')}
        {later.map((name, i) => (
          <Fragment key={name}>
            {i === later.length - 1 && words('and', 'is-later')}
            <span className="is-later">
              {name}
              {i < later.length - 1 ? ', ' : '.'}
            </span>
          </Fragment>
        ))}
      </p>
      <dl className="lp-counts">
        <div className="is-now">
          <dt>in the app today</dt>
          <dd>3</dd>
        </div>
        <div>
          <dt>in the first phase</dt>
          <dd>12</dd>
        </div>
        <div className="is-later">
          <dt>planned in all</dt>
          <dd>49</dd>
        </div>
      </dl>
    </section>
  )
}
