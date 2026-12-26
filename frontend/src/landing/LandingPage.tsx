/** The public page of Infinity at "/". It needs no login. It asks the API only for its sound (`sound.ts`). */
import { Menu, Volume2, VolumeX, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Connections } from './Connections'
import { anant, partners, promises } from './content'
import { Ending } from './Ending'
import captainIcon from './images/icon-captain.webp'
import vendorIcon from './images/icon-vendor.webp'
import { whileSeen } from './motion'
import { OrderStory } from './OrderStory'
import { useAutoScroll } from './autoScroll'
import { useLandingSound } from './sound'
import { NAME, NAME_BOX } from './ribbon/logo'
import { Stage } from './Stage'
import symbol from './symbol.webp'
import './landing.css'

const links = [
  { href: '#services', label: 'Services' },
  { href: '#how', label: 'How it works' },
  { href: '#partners', label: 'Partners' },
]
const icons = { vendor: vendorIcon, captain: captainIcon }

function TopBar() {
  const [isOpen, setIsOpen] = useState(false)
  // At the very top the symbol fills the page, so the bar shows only the name.
  const [isTop, setIsTop] = useState(true)
  const top = useRef<HTMLElement>(null)
  useEffect(() => {
    const seen = new IntersectionObserver(([entry]) => setIsTop(entry!.isIntersecting))
    seen.observe(top.current!)
    return () => seen.disconnect()
  }, [])
  return (
    <>
      <i className="lp-top" id="top" ref={top} />
      <header className={`lp-bar ${isTop ? 'is-top' : ''} ${isOpen ? 'is-open' : ''}`}>
        <a
          aria-label="Infinity, to the top of the page"
          className="lp-brand"
          href="#top"
          onClick={() => setIsOpen(false)}
        >
          <img alt="" height={23} src={symbol} width={46} />
          <svg aria-hidden="true" fill="currentColor" viewBox={NAME_BOX}>
            <path d={NAME} />
          </svg>
        </a>
        <nav aria-label="Main">
          {links.map(({ href, label }) => (
            <a href={href} key={href} onClick={() => setIsOpen(false)}>
              {label}
            </a>
          ))}
        </nav>
        <button
          aria-expanded={isOpen}
          aria-label={isOpen ? 'Close the menu' : 'Open the menu'}
          onClick={() => setIsOpen(!isOpen)}
          type="button"
        >
          {isOpen ? <X size={26} /> : <Menu size={26} />}
        </button>
      </header>
    </>
  )
}

/** How many services there are now, next and in all. */
function Counts() {
  return (
    <section className="lp-wrap lp-counts">
      <h2 className="lp-sr">The services of Infinity in numbers</h2>
      <dl>
        <div className="is-now">
          <dt>services today</dt>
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

/** "Endless" in nine scripts, in rows that move against each other while the reader scrolls. */
function AllIndia() {
  const section = useRef<HTMLElement>(null)
  useEffect(() => {
    const root = section.current
    if (!root) return
    return whileSeen(root, ({ at }) => root.style.setProperty('--at', at.toFixed(4)), 6)
  }, [])
  return (
    <section className="lp-india" ref={section}>
      <header className="lp-wrap" data-reveal>
        <h2>All India, one city at a time</h2>
        <p>Infinity in nine Indian scripts. It means the same everywhere: without an end.</p>
      </header>
      {[0, 3, 6].map((start) => (
        <div className="lp-row" key={start}>
          {/* Twice, so that the row never ends inside the page. */}
          {[0, 1].map((copy) => (
            <ul aria-hidden={copy === 1} key={copy}>
              {anant.slice(start, start + 3).map(({ word, font, language, code }) => (
                <li key={code}>
                  <span lang={code} style={{ fontFamily: `'Anant ${font}', sans-serif` }}>
                    {word}
                  </span>
                  <small>{language}</small>
                </li>
              ))}
            </ul>
          ))}
        </div>
      ))}
    </section>
  )
}

/** Lets each block marked with data-reveal rise when it first comes into view. */
function useReveal() {
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const blocks = root.current?.querySelectorAll('[data-reveal]') ?? []
    const seen = new IntersectionObserver(
      (entries) => {
        for (const { isIntersecting, target } of entries) {
          if (!isIntersecting) continue
          target.classList.add('is-in')
          seen.unobserve(target)
        }
      },
      { rootMargin: '0px 0px -12% 0px' }
    )
    for (const block of blocks) seen.observe(block)
    return () => seen.disconnect()
  }, [])
  return root
}

export function LandingPage() {
  const root = useReveal()
  const sound = useLandingSound()
  useAutoScroll()

  useEffect(() => {
    const before = document.title
    document.title = 'Infinity: All services. All India. One platform.'
    return () => {
      document.title = before
    }
  }, [])

  return (
    <div className="lp" ref={root}>
      <TopBar />
      {sound.hasSound && (
        <button
          aria-label={sound.isPlaying ? 'Stop the sound' : 'Play the sound'}
          className="lp-sound"
          data-sound
          onClick={sound.toggle}
          type="button"
        >
          {sound.isPlaying ? <Volume2 size={24} /> : <VolumeX size={24} />}
        </button>
      )}
      <main>
        <Stage />
        <Counts />
        <OrderStory />
        <Connections />
        <AllIndia />

        <section className="lp-wrap lp-promises">
          <h2 data-reveal>What you can count on</h2>
          <ul>
            {promises.map(({ title, text }) => (
              <li data-reveal key={title}>
                <h3>{title}</h3>
                <p>{text}</p>
              </li>
            ))}
          </ul>
        </section>

        <section className="lp-wrap lp-partners" id="partners">
          <header data-reveal>
            <h2>Grow with Infinity</h2>
            <p>
              One platform brings you customers, orders and clear records of what you earned. Both
              apps are coming soon to Android and iOS.
            </p>
          </header>
          {partners.map(({ icon, app, title, text, points }) => (
            <article data-reveal key={app}>
              <img alt="" height={88} loading="lazy" src={icons[icon]} width={88} />
              <h3>{title}</h3>
              <p>{text}</p>
              <ul>
                {points.map((point) => (
                  <li key={point}>{point}</li>
                ))}
              </ul>
            </article>
          ))}
        </section>
      </main>
      <Ending links={links} />
    </div>
  )
}
