/** The public page of Infinity at "/". It calls no API and needs no login. */
import { ArrowRight, Check, Menu, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { categories, connections, numbers, promises, services, steps } from './content'
import symbol from './symbol.webp'
import { CaptainPhone, CustomerPhone, Loop, VendorPhone } from './Visuals'
import './landing.css'

const links = [
  { href: '#services', label: 'Services' },
  { href: '#how', label: 'How it works' },
  { href: '#apps', label: 'Apps' },
  { href: '#partners', label: 'Partners' },
]

const apps = [
  {
    Phone: CustomerPhone,
    name: 'Infinity Customer',
    who: 'For you and your family',
    points: [
      'One account and one address book',
      'Rides, food and grocery in one place',
      'Follow and rate every order',
    ],
  },
  {
    Phone: VendorPhone,
    name: 'Infinity Vendor',
    who: 'For restaurants, stores and professionals',
    points: [
      'Orders ring until you answer',
      'Ask for a delivery partner again in one tap',
      'Menu, stock and earnings',
    ],
  },
  {
    Phone: CaptainPhone,
    name: 'Infinity Captain',
    who: 'For drivers and delivery partners',
    points: [
      'Go online with one switch',
      'Rides and deliveries in the same app',
      'Your trips and earnings, day by day',
    ],
  },
]

/** Lets each block marked with data-reveal slide in when it first comes into view. */
function useReveal() {
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const seen = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue
          entry.target.classList.add('lp-in')
          seen.unobserve(entry.target)
        }
      },
      { rootMargin: '0px 0px -8% 0px' }
    )
    for (const block of root.current?.querySelectorAll('[data-reveal]') ?? []) seen.observe(block)
    return () => seen.disconnect()
  }, [])
  return root
}

/** Moves the soft light of a card under the pointer. */
function follow(event: React.PointerEvent<HTMLElement>) {
  const card = event.currentTarget
  const box = card.getBoundingClientRect()
  card.style.setProperty('--x', `${event.clientX - box.left}px`)
  card.style.setProperty('--y', `${event.clientY - box.top}px`)
}

function Brand() {
  return (
    <a href="#top" className="lp-brand">
      <img src={symbol} alt="" width={40} height={20} />
      infinity
    </a>
  )
}

function Heading({ eyebrow, title, text }: { eyebrow: string; title: string; text?: string }) {
  return (
    <header className="lp-heading" data-reveal>
      <p className="lp-eyebrow">{eyebrow}</p>
      <h2>{title}</h2>
      {text && <p className="lp-lead">{text}</p>}
    </header>
  )
}

export function LandingPage() {
  const root = useReveal()
  const [isOpen, setIsOpen] = useState(false)

  useEffect(() => {
    const before = document.title
    document.title = 'Infinity — All services. All India. One platform.'
    return () => {
      document.title = before
    }
  }, [])

  return (
    <div className="lp" id="top" ref={root}>
      <nav className="lp-nav">
        <div className="lp-wrap lp-nav-row">
          <Brand />
          <div className={`lp-links ${isOpen ? 'open' : ''}`}>
            {links.map((link) => (
              <a key={link.href} href={link.href} onClick={() => setIsOpen(false)}>
                {link.label}
              </a>
            ))}
          </div>
          <a href="#partners" className="lp-button lp-button-small">
            Partner with us
          </a>
          <button
            type="button"
            className="lp-burger"
            aria-label={isOpen ? 'Close the menu' : 'Open the menu'}
            aria-expanded={isOpen}
            onClick={() => setIsOpen(!isOpen)}
          >
            {isOpen ? <X size={22} /> : <Menu size={22} />}
          </button>
        </div>
      </nav>

      <main>
        <section className="lp-hero">
          <div className="lp-sky" aria-hidden="true" />
          <div className="lp-floor" aria-hidden="true" />
          <div className="lp-wrap lp-hero-row">
            <div className="lp-hero-text">
              <p className="lp-pill">All services • All India • One platform</p>
              <h1>
                Every service.
                <br />
                <span className="lp-shine">One Infinity.</span>
              </h1>
              <p className="lp-lead">
                Book a ride, order dinner, fill your kitchen, call a professional. One app and one
                account for everyday and business services across India.
              </p>
              <div className="lp-actions">
                <a href="#services" className="lp-button">
                  Explore services <ArrowRight size={18} />
                </a>
                <a href="#apps" className="lp-button lp-button-ghost">
                  See the apps
                </a>
              </div>
              <p className="lp-small">Coming soon to Android and iOS</p>
            </div>
            <Loop />
          </div>
        </section>

        <section className="lp-wrap lp-numbers" data-reveal aria-label="Infinity in numbers">
          {numbers.map((item) => (
            <div key={item.label}>
              <strong>{item.value}</strong>
              <span>{item.label}</span>
            </div>
          ))}
        </section>

        <section className="lp-section lp-wrap" id="services">
          <Heading
            eyebrow="Services"
            title="Twelve services, one app"
            text="The first phase brings twelve service modules together. Rides, food and grocery come first."
          />
          <ul className="lp-grid">
            {services.map(({ icon: Icon, name, text, ready }, i) => (
              <li
                key={name}
                className={`lp-card ${ready ? 'ready' : ''}`}
                data-reveal
                style={{ transitionDelay: `${(i % 4) * 70}ms` }}
                onPointerMove={follow}
              >
                <span className="lp-icon">
                  <Icon size={22} />
                </span>
                <span className="lp-tag">{ready ? 'In the app' : 'Coming soon'}</span>
                <h3>{name}</h3>
                <p>{text}</p>
              </li>
            ))}
          </ul>
        </section>

        <section className="lp-section lp-road" aria-label="The 49 planned categories">
          <Heading eyebrow="The road ahead" title="Built to grow to 49 categories" />
          {[categories.slice(0, 25), categories.slice(25)].map((row, i) => (
            <div className="lp-marquee" key={i}>
              <ul className={i ? 'back' : ''}>
                {/* Twice, so the row has no gap when it starts again. */}
                {[...row, ...row].map((name, at) => (
                  <li key={at} aria-hidden={at >= row.length}>
                    {name}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </section>

        <section className="lp-section lp-wrap" id="how">
          <Heading eyebrow="How it works" title="One flow for every service" />
          <ol className="lp-steps">
            {steps.map((step, i) => (
              <li key={step.title} data-reveal style={{ transitionDelay: `${i * 90}ms` }}>
                <span>{i + 1}</span>
                <h3>{step.title}</h3>
                <p>{step.text}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className="lp-section lp-wrap">
          <Heading
            eyebrow="Connected"
            title="Services that work together"
            text="Shared accounts, addresses and support let one service lead naturally to the next. This is where Infinity is heading."
          />
          <div className="lp-pairs">
            {connections.map((item) => (
              <article key={item.tag} className="lp-card" data-reveal onPointerMove={follow}>
                <h3 className="lp-shine">{item.tag}</h3>
                <p>{item.text}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="lp-section lp-wrap" id="apps">
          <Heading eyebrow="The apps" title="Made for everyone in the loop" />
          <div className="lp-apps">
            {apps.map(({ Phone, name, who, points }, i) => (
              <article key={name} data-reveal style={{ transitionDelay: `${i * 100}ms` }}>
                <Phone />
                <h3>{name}</h3>
                <p>{who}</p>
                <ul>
                  {points.map((point) => (
                    <li key={point}>
                      <Check size={16} /> {point}
                    </li>
                  ))}
                </ul>
              </article>
            ))}
          </div>
        </section>

        <section className="lp-section lp-wrap">
          <Heading eyebrow="Trust" title="Safe by design" />
          <ul className="lp-promises">
            {promises.map(({ icon: Icon, title, text }) => (
              <li key={title} data-reveal>
                <Icon size={24} />
                <h3>{title}</h3>
                <p>{text}</p>
              </li>
            ))}
          </ul>
        </section>

        <section className="lp-section lp-wrap" id="partners">
          <div className="lp-cta" data-reveal>
            <p className="lp-eyebrow">Partners</p>
            <h2>Grow with Infinity</h2>
            <p className="lp-lead">
              One platform brings you customers, orders and clear records of what you earned.
            </p>
            <div className="lp-cta-row">
              <article>
                <h3>Run a business?</h3>
                <p>
                  Restaurants, stores and service professionals register in the{' '}
                  <b>Infinity Vendor</b> app.
                </p>
              </article>
              <article>
                <h3>Drive or deliver?</h3>
                <p>
                  Sign up in the <b>Infinity Captain</b> app, send your details and start once you
                  are approved.
                </p>
              </article>
            </div>
            <p className="lp-small">Both apps are coming soon to Android and iOS.</p>
          </div>
        </section>
      </main>

      <footer className="lp-footer">
        <div className="lp-wrap lp-footer-row">
          <Brand />
          <p>All services • All India • One platform</p>
          <div>
            {links.map((link) => (
              <a key={link.href} href={link.href}>
                {link.label}
              </a>
            ))}
          </div>
          <p className="lp-small">© {new Date().getFullYear()} Infinity</p>
        </div>
      </footer>
    </div>
  )
}
