/** Drawings of the landing page: the living infinity loop and the three phones. All made in code. */
import {
  Bell,
  Car,
  House,
  Search,
  Shirt,
  ShoppingBasket,
  Stethoscope,
  UtensilsCrossed,
} from 'lucide-react'
import type { ReactNode } from 'react'

const loop =
  'M300 200 C 372 100, 540 92, 540 200 C 540 308, 372 300, 300 200 C 228 100, 60 92, 60 200 C 60 308, 228 300, 300 200 Z'

const nodes = [
  { icon: Car, label: 'Rides', at: 'lp-n1' },
  { icon: UtensilsCrossed, label: 'Food', at: 'lp-n2' },
  { icon: ShoppingBasket, label: 'Grocery', at: 'lp-n3' },
  { icon: House, label: 'Home', at: 'lp-n4' },
  { icon: Stethoscope, label: 'Health', at: 'lp-n5' },
  { icon: Shirt, label: 'Laundry', at: 'lp-n6' },
]

export function Loop() {
  return (
    <div className="lp-loop" aria-hidden="true">
      <div className="lp-rings">
        <span />
        <span />
        <span />
      </div>
      <svg viewBox="0 0 600 400" className="lp-loop-svg">
        <defs>
          <linearGradient id="lp-stroke" x1="0" x2="1" y1="0" y2="0">
            <stop offset="0" className="lp-stop-violet" />
            <stop offset="0.55" className="lp-stop-blue" />
            <stop offset="1" className="lp-stop-cyan" />
          </linearGradient>
        </defs>
        <path d={loop} className="lp-path-glow" />
        <path d={loop} className="lp-path" />
        <path d={loop} pathLength={1000} className="lp-comet" />
        <path d={loop} pathLength={1000} className="lp-comet lp-comet-late" />
      </svg>
      {nodes.map(({ icon: Icon, label, at }) => (
        <span key={label} className={`lp-node ${at}`}>
          <Icon size={16} />
          {label}
        </span>
      ))}
    </div>
  )
}

function Phone({ children, name }: { children: ReactNode; name: string }) {
  return (
    <div className="lp-phone" role="img" aria-label={`Preview of the ${name} app`}>
      <div className="lp-screen" aria-hidden="true">
        <span className="lp-notch" />
        {children}
      </div>
    </div>
  )
}

export function CustomerPhone() {
  const tiles = [Car, UtensilsCrossed, ShoppingBasket, House, Stethoscope, Shirt]
  return (
    <Phone name="Infinity Customer">
      <p className="lp-ui-title">Good evening</p>
      <div className="lp-ui-search">
        <Search size={12} /> Search any service
      </div>
      <div className="lp-ui-tiles">
        {tiles.map((Icon, i) => (
          <span key={i}>
            <Icon size={18} />
          </span>
        ))}
      </div>
      <div className="lp-ui-card">
        <b>Your order is on the way</b>
        <div className="lp-ui-bars">
          <i className="on" />
          <i className="on" />
          <i className="on" />
          <i />
        </div>
      </div>
      <div className="lp-ui-card">
        <b>
          <Car size={13} /> Where to?
        </b>
        <small>Bike, auto or cab</small>
        <div className="lp-ui-actions">
          <em className="solid wide">Book a ride</em>
        </div>
      </div>
      <div className="lp-ui-tabs">
        {[House, Search, ShoppingBasket, Bell].map((Icon, i) => (
          <Icon key={i} size={16} className={i ? '' : 'on'} />
        ))}
      </div>
    </Phone>
  )
}

export function VendorPhone() {
  return (
    <Phone name="Infinity Vendor">
      <p className="lp-ui-title">Your counter</p>
      <div className="lp-ui-card lp-ui-ring">
        <b>
          <Bell size={13} /> New order
        </b>
        <small>3 items · Cash on delivery</small>
        <div className="lp-ui-actions">
          <em>Reject</em>
          <em className="solid">Accept</em>
        </div>
      </div>
      <div className="lp-ui-card">
        <b>Preparing</b>
        <small>Delivery partner asked</small>
        <div className="lp-ui-actions">
          <em>Resend request</em>
        </div>
      </div>
      <div className="lp-ui-chart">
        {[38, 55, 46, 70, 62, 88, 76].map((h, i) => (
          <i key={i} style={{ height: `${h}%` }} />
        ))}
      </div>
    </Phone>
  )
}

export function CaptainPhone() {
  return (
    <Phone name="Infinity Captain">
      <div className="lp-ui-row">
        <p className="lp-ui-title">Online</p>
        <span className="lp-ui-switch" />
      </div>
      <div className="lp-ui-toggle">
        <span>Rides</span>
        <span className="on">Delivery</span>
      </div>
      <div className="lp-ui-map">
        <svg viewBox="0 0 160 120" preserveAspectRatio="none">
          <path d="M18 98 C 40 92, 34 60, 70 62 S 108 40, 140 22" />
        </svg>
        <span className="lp-ui-pin a" />
        <span className="lp-ui-pin b" />
      </div>
      <div className="lp-ui-card">
        <b>Collect the order</b>
        <small>Check the items before you leave</small>
        <div className="lp-ui-actions">
          <em className="solid wide">I picked it up</em>
        </div>
      </div>
    </Phone>
  )
}
