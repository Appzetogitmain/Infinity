/**
 * Small copies of the real screens of the three apps, all showing the same example order. Their words and
 * colours come from the apps: change them here when a screen there changes. `step` counts like `steps` in content.ts.
 */
import {
  BatteryFull,
  BellRing,
  Bike,
  Check,
  ChefHat,
  ChevronLeft,
  CircleCheck,
  Clock,
  Eye,
  MapPin,
  Package,
  PackageCheck,
  Star,
  Truck,
} from 'lucide-react'
import type { ReactNode } from 'react'
import { Vehicle } from './Vehicle'

const CODE = '4827'
const SHOP = 'The Corner Kitchen'
const items = [
  ['2 × Paneer tikka', '₹360'],
  ['1 × Sweet lassi', '₹60'],
] as const

export function Phone({
  who,
  isOn,
  isDark,
  children,
}: {
  who: string
  isOn: boolean
  isDark?: boolean
  children: ReactNode
}) {
  return (
    <div className={`lp-phone ${isOn ? 'is-on' : ''}`}>
      <p>{who}</p>
      <div className="lp-case">
        <div className={`lp-clock ${isDark ? 'text-white' : ''}`}>
          8:05 <BatteryFull size={17} />
        </div>
        {children}
      </div>
    </div>
  )
}

const Line = ({ left, right, isStrong }: { left: string; right: string; isStrong?: boolean }) => (
  <div
    className={`flex justify-between text-[13px] ${isStrong ? 'text-[15px] font-bold text-[#111827]' : 'text-[#4B5563]'}`}
  >
    <span>{left}</span>
    <span>{right}</span>
  </div>
)

const progress = ['Order placed', 'Accepted', 'Being prepared', 'On the way', 'Delivered']
/** What the customer reads at each step, and how many of the five parts are done. */
const status: [text: string, done: number][] = [
  ['', 0],
  ['Waiting for the restaurant to accept', 1],
  ['Your food is being prepared', 3],
  ['Your food is on the way', 4],
  ['The delivery partner has arrived', 4],
  ['Delivered. Enjoy your meal!', 5],
]

export function CustomerScreen({ step }: { step: number }) {
  const [text, done] = status[step]!
  const isOver = step === 5
  return (
    <div className="flex h-full flex-col gap-3 bg-[#F8F9FA] px-3.5 pt-10 text-[#111827]">
      <div className="flex items-center gap-2.5 py-1">
        <span className="grid size-8 place-items-center rounded-full bg-white shadow-sm">
          <ChevronLeft size={18} />
        </span>
        <b className="text-[17px]">{step === 0 ? 'My cart' : 'Order 1042'}</b>
      </div>
      {step === 0 ? (
        <>
          <div className="lp-pop grid gap-2.5 rounded-[18px] border border-[#E5E7EB] bg-white p-3.5">
            <b className="text-[14px]">{SHOP}</b>
            {items.map(([name, price]) => (
              <Line key={name} left={name} right={price} />
            ))}
          </div>
          <div className="lp-pop grid gap-2 rounded-[18px] border border-[#E5E7EB] bg-white p-3.5">
            <Line left="Item total" right="₹420" />
            <Line left="Packaging" right="₹10" />
            <Line left="GST" right="₹21" />
            <Line left="Delivery fee" right="₹29" />
            <div className="mt-1 border-t border-dashed border-[#E5E7EB] pt-2.5">
              <Line isStrong left="To pay" right="₹480" />
            </div>
          </div>
          <div className="lp-press grid h-12 place-items-center rounded-full bg-[#DC2626] text-[15px] font-semibold text-white">
            Place order · ₹480
          </div>
        </>
      ) : (
        <>
          <div
            className={`rounded-[22px] p-4 text-white transition-colors duration-500 ${isOver ? 'bg-[#059669]' : 'bg-[#DC2626]'}`}
          >
            <div className="flex items-center gap-2 text-[12px] font-semibold">
              <span className="grid size-8 place-items-center rounded-full bg-white/20">
                {isOver ? <Check size={17} /> : <Clock size={17} />}
              </span>
              Status
            </div>
            <div className="lp-pop mt-2.5 text-[20px] leading-[1.25] font-bold" key={text}>
              {text}
            </div>
            <div className="mt-0.5 text-[13px] text-white/90">{SHOP} · 3 items</div>
            <div className="mt-3.5 flex gap-1">
              {progress.map((name, i) => (
                <i
                  className={`h-1 flex-1 rounded-sm transition-colors duration-500 ${i < done ? 'bg-white' : 'bg-white/30'}`}
                  key={name}
                />
              ))}
            </div>
          </div>
          {(step === 3 || step === 4) && (
            <div className="lp-pop rounded-2xl border border-[#FFE08A] bg-[#FFF9D9] p-3 text-center">
              <div className="text-[12px] text-[#4B5563]">Delivery code</div>
              <div className="pl-2 text-[32px] leading-tight font-bold tracking-[8px]">{CODE}</div>
              <div className="text-[12px] leading-snug text-[#4B5563]">
                Tell it to the delivery partner only when you have your food.
              </div>
            </div>
          )}
          {isOver && (
            <div className="lp-pop grid gap-2 rounded-[18px] border border-[#E5E7EB] bg-white p-4">
              <b className="text-[15px]">Rate your experience</b>
              <span className="text-[12px] text-[#4B5563]">How was your order from {SHOP}?</span>
              <div className="lp-stars flex gap-1.5 text-[#F59E0B]">
                {progress.map((name) => (
                  <Star fill="currentColor" key={name} size={32} strokeWidth={0} />
                ))}
              </div>
            </div>
          )}
          {!isOver && (
            <div className="grid gap-3 rounded-[18px] border border-[#E5E7EB] bg-white p-4">
              {progress.map((name, i) => (
                <div
                  className={`flex items-center gap-2.5 text-[13px] transition-colors duration-500 ${i < done ? 'font-semibold' : 'text-[#9CA3AF]'}`}
                  key={name}
                >
                  <span
                    className={`grid size-5 place-items-center rounded-full text-white transition-colors duration-500 ${i < done ? 'bg-[#059669]' : 'bg-[#E5E7EB]'}`}
                  >
                    <Check size={12} strokeWidth={3} />
                  </span>
                  {name}
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  )
}

const counters = [
  [BellRing, 'New orders'],
  [ChefHat, 'Preparing'],
  [Package, 'Ready'],
  [Truck, 'On the way'],
] as const
/** The colours and words of an order in the kitchen, for each step from the second on. */
const kitchen = {
  1: { chip: 'New', look: 'bg-[#FDECEC] text-[#DC2626]', at: 0, note: '' },
  2: { chip: 'Preparing', look: 'bg-[#FEF3C7] text-[#B45309]', at: 1, note: '' },
  3: {
    chip: 'Out for delivery',
    look: 'bg-[#DBEAFE] text-[#1D4ED8]',
    at: 3,
    note: 'Picked up. On the way to the customer.',
  },
  4: {
    chip: 'Out for delivery',
    look: 'bg-[#DBEAFE] text-[#1D4ED8]',
    at: 3,
    note: 'The delivery partner has reached the customer.',
  },
  5: {
    chip: 'Completed',
    look: 'bg-[#E3F5EC] text-[#0B5D3B]',
    at: -1,
    note: 'Handed over and delivered.',
  },
} as const

export function VendorScreen({ step }: { step: number }) {
  const order = step === 0 ? undefined : kitchen[step as keyof typeof kitchen]
  return (
    <div className="relative h-full bg-[#F8FAFC] text-[#0F172A]">
      <div className="rounded-b-[24px] bg-linear-to-br from-[#062C2B] to-[#0E5A52] px-4 pt-11 pb-4 text-white">
        <b className="text-[17px]">{SHOP}</b>
        <div className="mt-2.5 flex items-center justify-between rounded-2xl bg-white/10 px-3 py-2 text-[13px] font-semibold">
          Accepting orders
          <span className="flex h-6 w-11 justify-end rounded-full bg-[#10B981] p-0.5">
            <i className="size-5 rounded-full bg-white" />
          </span>
        </div>
      </div>
      <div className="grid grid-cols-4 gap-2 p-3.5">
        {counters.map(([Icon, name], i) => (
          <div
            className="grid justify-items-center gap-0.5 rounded-2xl border border-[#E2E8F0] bg-white py-2 text-[#0F8F7D]"
            key={name}
          >
            <Icon size={16} />
            <b className="text-[16px] leading-tight text-[#0F172A]">{order?.at === i ? 1 : 0}</b>
            <span className="text-[9px] font-medium text-[#475569]">{name}</span>
          </div>
        ))}
      </div>
      <div className="px-3.5">
        {order ? (
          <div className="grid gap-2.5 rounded-[18px] border border-[#E2E8F0] bg-white p-3.5">
            <div className="flex items-center justify-between text-[11px] font-semibold text-[#475569]">
              <span
                className={`lp-pop flex items-center gap-1.5 rounded-full px-2.5 py-1 ${order.look}`}
                key={order.chip}
              >
                <i className="size-1.5 rounded-full bg-current" />
                {order.chip}
              </span>
              Today, 8:05 pm
            </div>
            <div className="flex items-end justify-between">
              <div>
                <b className="text-[14px]">#1042</b>
                <div className="text-[11px] font-semibold text-[#475569]">3 items</div>
              </div>
              <b className="text-[16px]">₹420</b>
            </div>
            <div className="border-t border-[#F1F5F9] pt-2.5 text-[11px] text-[#475569]">
              2 × Paneer tikka, 1 × Sweet lassi
            </div>
            {order.note ? (
              <div
                className={`lp-pop flex items-center gap-2 rounded-[14px] px-3 py-2 text-[11px] font-semibold ${order.look}`}
                key={order.note}
              >
                {step === 5 ? <CircleCheck size={15} /> : <Bike size={15} />}
                {order.note}
              </div>
            ) : (
              <div className="flex h-10 items-center justify-center gap-1.5 rounded-full bg-[#0F8F7D] text-[12px] font-semibold text-white">
                {step === 1 ? <ChefHat size={15} /> : <PackageCheck size={15} />}
                {step === 1 ? 'Accept' : 'Mark ready'}
              </div>
            )}
          </div>
        ) : (
          <p className="pt-10 text-center text-[13px] text-[#475569]">
            No orders yet. New orders show up here.
          </p>
        )}
      </div>
      <div
        className={`lp-alert ${step === 1 ? 'is-on' : ''} grid gap-2 rounded-b-[24px] bg-linear-to-br from-[#062C2B] to-[#0E5A52] px-4 pt-11 pb-4 text-white`}
      >
        <div className="flex items-center gap-2.5">
          <span className="grid size-10 place-items-center rounded-full bg-white text-[#062C2B]">
            <BellRing className="lp-ring" size={20} />
          </span>
          <div className="flex-1">
            <b className="text-[16px]">New order #1042</b>
            <div className="text-[11px] font-semibold text-white/85">3 items · waiting 12s</div>
          </div>
          <b className="text-[18px]">₹420</b>
        </div>
        <div className="text-[12px] text-white/90">2 × Paneer tikka, 1 × Sweet lassi</div>
        <div className="mt-0.5 flex gap-2.5 text-[13px] font-semibold">
          <span className="flex h-11 flex-1 items-center justify-center gap-2 rounded-full border border-white/30 bg-white/15">
            <Eye size={16} /> View
          </span>
          <span className="lp-press flex h-11 flex-[1.6] items-center justify-center gap-2 rounded-full bg-white font-bold text-[#062C2B]">
            <ChefHat size={16} /> Accept
          </span>
        </div>
      </div>
    </div>
  )
}

const parts = ['To store', 'At store', 'On the way', 'At the door']

/** A quiet street map with the way from the restaurant to the customer. */
function StreetMap({ step }: { step: number }) {
  return (
    <svg
      className="absolute inset-0 h-[460px] w-full bg-[#F3EFE4]"
      preserveAspectRatio="xMidYMin slice"
      viewBox="0 0 300 460"
    >
      <path
        d="M12 118h62v44H12zM102 116h52v40h-52zM188 98h44v50h-44zM16 194h92v46H16zM128 186h40v58h-40zM184 182h48v60h-48zM18 270h56v70H18zM98 268h70v44H98zM190 262h44v78h-44zM98 334h70v60H98zM18 372h54v70H18zM256 180h50v58h-50zM258 356h50v70h-50z"
        fill="#E7E1CF"
      />
      <path
        d="M182 60c30-14 74-10 124 0v24c-40-8-80-10-118 2zM252 262c20-6 40-4 60 0v74c-20 4-40 4-60 0z"
        fill="#D9E8C9"
      />
      <path
        d="M-10 104 310 82M88 40l-2 430M176 20l2 450M-10 178l320-10M242 40l2 430M-10 254l320-4M-10 354l320-6M178 322l66-2"
        fill="none"
        stroke="#FFFFFF"
        strokeWidth="13"
      />
      <path
        d="M87 98 86 175 177 172 177 91 243 87"
        fill="none"
        pathLength={1}
        stroke="#1B1A15"
        strokeDasharray="1"
        strokeDashoffset={step >= 3 ? 0 : 1}
        strokeLinejoin="round"
        strokeWidth="5"
        style={{ transition: 'stroke-dashoffset 1.2s ease' }}
      />
      <circle cx="87" cy="98" fill="#0B8A54" r="8" stroke="#fff" strokeWidth="3" />
      <circle cx="243" cy="87" fill="#D42447" r="8" stroke="#fff" strokeWidth="3" />
    </svg>
  )
}

export function CaptainScreen({ step }: { step: number }) {
  const [title, text] =
    step === 3
      ? ['Deliver to the customer', 'Block C, Green Park']
      : step === 4
        ? ['Hand over the order', 'Ask the customer for the 4-digit code.']
        : ['Delivered', 'Well done.']
  return (
    <div className="relative h-full overflow-hidden bg-white text-[#1B1A15]">
      <StreetMap step={step} />
      {step < 2 && (
        <div className="lp-pop absolute inset-x-2.5 top-11 flex items-center overflow-hidden rounded-2xl bg-white shadow-md">
          <i className="lp-search" />
          <div className="flex flex-1 items-center gap-2 px-3 py-3 text-[14px] font-semibold">
            <i className="size-2 rounded-full bg-[#0B8A54]" />
            Finding orders
          </div>
          <span className="m-2 w-20">
            <Vehicle type="parcel" />
          </span>
        </div>
      )}
      <div
        className={`lp-sheet ${step === 2 ? 'is-on' : ''} grid content-start gap-3 rounded-t-[26px] bg-white px-3.5 pt-5`}
      >
        <div className="flex items-center gap-2.5">
          <span className="grid size-11 place-items-center rounded-[14px] bg-[#FFF0C4] text-[#E9A800]">
            <Package size={24} />
          </span>
          <div className="flex-1">
            <b className="text-[16px] leading-tight">New Delivery Order</b>
            <div className="text-[12px] text-[#66614F]">Food · Paid online</div>
          </div>
        </div>
        <div className="grid grid-cols-3 items-center divide-x divide-[#E8E2D1] rounded-2xl bg-[#FFC21A17] py-2 text-center text-[13px] font-semibold">
          <span>
            <b className="block text-[22px] leading-none font-extrabold">₹45</b>
            <small className="text-[11px] font-normal text-[#66614F]">you earn</small>
          </span>
          <span>3.2 km</span>
          <span>3 items</span>
        </div>
        {(['Pickup', 'Drop'] as const).map((kind) => (
          <div className="flex gap-2.5 leading-tight" key={kind}>
            <MapPin className={kind === 'Pickup' ? 'text-[#0B8A54]' : 'text-[#D42447]'} size={22} />
            <div>
              <div
                className={`text-[12px] font-semibold ${kind === 'Pickup' ? 'text-[#0B8A54]' : 'text-[#D42447]'}`}
              >
                {kind}
              </div>
              <b className="text-[14px]">{kind === 'Pickup' ? SHOP : 'Customer'}</b>
            </div>
          </div>
        ))}
        <div className="flex gap-2.5 text-[15px] font-bold">
          <span className="grid h-12 flex-1 place-items-center rounded-2xl bg-[#D4244712] text-[#D42447]">
            Reject
          </span>
          <span className="lp-press grid h-12 flex-[1.8] place-items-center rounded-2xl bg-[#FFC21A]">
            Accept Order
          </span>
        </div>
      </div>
      <div
        className={`lp-sheet is-low ${step > 2 ? 'is-on' : ''} grid content-start gap-3 rounded-t-[26px] bg-[#F7F5EF] px-3.5 pt-5`}
      >
        <div className="lp-pop" key={title}>
          <b className="text-[20px] leading-tight">{title}</b>
          <div className="text-[13px] text-[#66614F]">{text}</div>
        </div>
        {step < 5 && (
          <div className="flex gap-1.5">
            {parts.map((part, i) => (
              <div className="flex-1" key={part}>
                <i
                  className={`block h-1 rounded-sm transition-colors duration-500 ${i < step ? 'bg-[#FFC21A]' : 'bg-[#E8E2D1]'}`}
                />
                <span className={`text-[10px] ${i === step - 1 ? 'font-bold' : 'text-[#66614F]'}`}>
                  {part}
                </span>
              </div>
            ))}
          </div>
        )}
        {step === 4 ? (
          <div className="grid gap-3 rounded-2xl bg-white p-3.5">
            <span className="text-[12px] text-[#66614F]">Delivery code</span>
            <div className="lp-code flex justify-between">
              {[...CODE].map((digit) => (
                <b
                  className="grid h-11 w-12 place-items-center rounded-xl border border-[#E8E2D1] bg-[#FAF8F2] text-[20px]"
                  key={digit}
                >
                  <i className="not-italic">{digit}</i>
                </b>
              ))}
            </div>
            <span className="lp-press grid h-12 place-items-center rounded-2xl bg-[#FFC21A] text-[15px] font-bold">
              Delivered
            </span>
          </div>
        ) : (
          <div className="grid gap-3 rounded-2xl bg-white p-3.5">
            <div className="flex items-center justify-between">
              <div>
                <span className="text-[12px] text-[#66614F]">
                  {step === 5 ? 'You earned' : 'You earn'}
                </span>
                <b className="block text-[26px] leading-none">₹45</b>
              </div>
              <div className="rounded-[14px] bg-[#FFF0C4] px-3 py-2 text-right">
                <span className="text-[11px] text-[#66614F]">Paid online</span>
                <b className="block text-[14px] leading-tight">₹480</b>
              </div>
            </div>
            <span className="grid h-12 place-items-center rounded-2xl bg-[#FFC21A] text-[15px] font-bold">
              {step === 5 ? 'Done' : 'I have reached the customer'}
            </span>
          </div>
        )}
      </div>
    </div>
  )
}
