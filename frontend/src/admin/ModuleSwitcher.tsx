import {
  Boxes, Building2, Car, Check, ChevronRight, Dumbbell, HeartPulse, House, PawPrint, Shirt, ShoppingBasket, Sparkles,
  UtensilsCrossed, Warehouse, Wrench, type LucideIcon,
} from 'lucide-react'
import { useEffect, useId, useRef, useState, type PointerEvent } from 'react'
import { moduleNames } from './menu'

type Look = { icon: LucideIcon; box: string; line: string; row: string; ink: string }

/** Icon and colour of each module. `box` is the closed box, `line` the box in Global, where no module is chosen, `row` its hover in the list, `ink` its icon there. */
const looks: Record<string, Look> = {
  mobility: { icon: Car, box: 'border-yellow-400 bg-yellow-400 text-black hover:bg-yellow-300', line: 'border-yellow-400/50 text-yellow-400 hover:bg-yellow-400/15', row: 'hover:bg-yellow-400 hover:text-black focus-visible:bg-yellow-400 focus-visible:text-black', ink: 'text-yellow-400' },
  food: { icon: UtensilsCrossed, box: 'border-orange-600 bg-orange-600 text-white hover:bg-orange-500', line: 'border-orange-600/50 text-orange-400 hover:bg-orange-600/15', row: 'hover:bg-orange-600 focus-visible:bg-orange-600', ink: 'text-orange-500' },
  grocery: { icon: ShoppingBasket, box: 'border-green-600 bg-green-600 text-white hover:bg-green-500', line: 'border-green-600/50 text-green-400 hover:bg-green-600/15', row: 'hover:bg-green-600 focus-visible:bg-green-600', ink: 'text-green-500' },
  'home-services': { icon: House, box: 'border-blue-600 bg-blue-600 text-white hover:bg-blue-500', line: 'border-blue-600/50 text-blue-400 hover:bg-blue-600/15', row: 'hover:bg-blue-600 focus-visible:bg-blue-600', ink: 'text-blue-400' },
  repairs: { icon: Wrench, box: 'border-slate-600 bg-slate-600 text-white hover:bg-slate-500', line: 'border-slate-500/60 text-slate-300 hover:bg-slate-600/25', row: 'hover:bg-slate-600 focus-visible:bg-slate-600', ink: 'text-slate-400' },
  healthcare: { icon: HeartPulse, box: 'border-teal-600 bg-teal-600 text-white hover:bg-teal-500', line: 'border-teal-600/50 text-teal-400 hover:bg-teal-600/15', row: 'hover:bg-teal-600 focus-visible:bg-teal-600', ink: 'text-teal-400' },
  fitness: { icon: Dumbbell, box: 'border-violet-600 bg-violet-600 text-white hover:bg-violet-500', line: 'border-violet-600/50 text-violet-400 hover:bg-violet-600/15', row: 'hover:bg-violet-600 focus-visible:bg-violet-600', ink: 'text-violet-400' },
  'pet-care': { icon: PawPrint, box: 'border-amber-700 bg-amber-700 text-white hover:bg-amber-600', line: 'border-amber-700/70 text-amber-500 hover:bg-amber-700/15', row: 'hover:bg-amber-700 focus-visible:bg-amber-700', ink: 'text-amber-500' },
  warehousing: { icon: Warehouse, box: 'border-cyan-700 bg-cyan-700 text-white hover:bg-cyan-600', line: 'border-cyan-700/70 text-cyan-400 hover:bg-cyan-700/15', row: 'hover:bg-cyan-700 focus-visible:bg-cyan-700', ink: 'text-cyan-400' },
  b2b: { icon: Building2, box: 'border-indigo-600 bg-indigo-600 text-white hover:bg-indigo-500', line: 'border-indigo-600/50 text-indigo-400 hover:bg-indigo-600/15', row: 'hover:bg-indigo-600 focus-visible:bg-indigo-600', ink: 'text-indigo-400' },
  beauty: { icon: Sparkles, box: 'border-pink-600 bg-pink-600 text-white hover:bg-pink-500', line: 'border-pink-600/50 text-pink-400 hover:bg-pink-600/15', row: 'hover:bg-pink-600 focus-visible:bg-pink-600', ink: 'text-pink-400' },
  laundry: { icon: Shirt, box: 'border-sky-600 bg-sky-600 text-white hover:bg-sky-500', line: 'border-sky-600/50 text-sky-400 hover:bg-sky-600/15', row: 'hover:bg-sky-600 focus-visible:bg-sky-600', ink: 'text-sky-400' },
}
const plain: Look = { icon: Boxes, box: 'border-neutral-600 bg-neutral-600 text-white hover:bg-neutral-500', line: 'border-neutral-600 text-neutral-300 hover:bg-neutral-600/25', row: 'hover:bg-neutral-600', ink: 'text-neutral-300' }

export const lookOf = (id: string) => looks[id] ?? plain

/** Width of the list, and its space from the box. */
const WIDTH = 240
const GAP = 16

type Props = {
  modules: { id: string; name: string }[]
  /** The module that is open. None in Global. */
  activeId?: string
  /** What the box shows: the open module, or in Global the one to go back to. */
  shown: { id: string; name: string }
  onOpen: (id: string) => void
}

/**
 * The list opens when the mouse is over the box, or on a click. In a module a click anywhere on the box opens it.
 * In Global a click on the name goes back to the module, and the arrow opens the list.
 */
export function ModuleSwitcher({ modules, activeId, shown, onOpen }: Props) {
  // Where the list opens: beside the box, over the page.
  const [at, setAt] = useState({ top: 0, left: 0 })
  const [isOpen, setOpen] = useState(false)
  const boxRef = useRef<HTMLDivElement>(null)
  const listRef = useRef<HTMLUListElement>(null)
  const listId = useId()
  // The mouse has to cross the gap between the box and the list, so the list closes a moment after it leaves.
  const closing = useRef<number>(undefined)
  useEffect(() => () => window.clearTimeout(closing.current), [])
  const hover = (event: PointerEvent, isOver: boolean) => {
    if (event.pointerType !== 'mouse') return // a finger taps instead
    window.clearTimeout(closing.current)
    if (!isOver) {
      closing.current = window.setTimeout(() => listRef.current?.togglePopover(false), 250)
    } else if (!isOpen) {
      place()
      listRef.current?.togglePopover(true)
    }
  }
  const place = () => {
    const box = boxRef.current!.getBoundingClientRect()
    // On a phone there is no room beside the sidebar, so the list stays inside the screen.
    setAt({ top: box.top, left: Math.min(box.right + GAP, window.innerWidth - WIDTH - 8) })
  }
  const { icon: Icon, box, line } = lookOf(shown.id)
  const name = (module: { id: string; name: string }) => moduleNames[module.id] ?? module.name
  const choose = (id: string) => {
    listRef.current?.hidePopover()
    onOpen(id)
  }
  const toggle = { type: 'button', 'aria-label': 'Switch admin module', 'aria-expanded': isOpen, popoverTarget: listId, popoverTargetAction: 'show', onClick: place } as const
  const label = (
    <>
      <Icon size={16} className="shrink-0" />
      <span className="truncate">{name(shown)}</span>
    </>
  )
  const arrow = <ChevronRight size={16} className={`shrink-0 transition-transform duration-200 ${isOpen ? 'translate-x-0.5' : ''}`} />

  return (
    <div ref={boxRef} className="mb-2" onPointerEnter={(e) => hover(e, true)} onPointerLeave={(e) => hover(e, false)}>
      {/* Filled only for the open module. In Global that place belongs to the Global button. */}
      <div className={`flex h-9 overflow-hidden rounded-lg border text-sm font-bold ${activeId ? `shadow-sm ${box}` : line}`}>
        {activeId ? (
          <button {...toggle} className="flex min-w-0 flex-1 items-center gap-2 px-2.5 text-left">
            {label}
            <span className="ml-auto">{arrow}</span>
          </button>
        ) : (
          <>
            <button type="button" onClick={() => choose(shown.id)} className="flex min-w-0 flex-1 items-center gap-2 px-2.5 text-left">
              {label}
            </button>
            <button {...toggle} className="flex w-10 items-center justify-center border-l border-white/15">
              {arrow}
            </button>
          </>
        )}
      </div>
      {/* A popover is drawn over the whole page, so the sidebar does not cut it off. A click outside closes it. */}
      <ul
        ref={listRef}
        id={listId}
        popover="auto"
        onToggle={(e) => setOpen(e.newState === 'open')}
        style={{ top: at.top, left: at.left, width: WIDTH, maxHeight: `calc(100dvh - ${at.top + 12}px)` }}
        className="fixed inset-auto m-0 space-y-0.5 overflow-y-auto rounded-xl border border-neutral-700 bg-[#111111] p-1.5 text-white shadow-2xl transition-[opacity,translate,scale] duration-200 ease-out motion-reduce:transition-none starting:-translate-x-3 starting:scale-95 starting:opacity-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {modules.map((module) => {
          const { icon: RowIcon, box: chosen, row, ink } = lookOf(module.id)
          const isActive = module.id === activeId
          return (
            <li key={module.id}>
              <button
                type="button"
                aria-current={isActive ? 'true' : undefined}
                onClick={() => choose(module.id)}
                className={`group flex h-9 w-full items-center gap-2.5 rounded-md px-2 text-sm font-bold ${isActive ? chosen : `text-white ${row}`}`}
              >
                <RowIcon size={16} className={`shrink-0 ${isActive ? '' : `${ink} group-hover:text-current group-focus-visible:text-current`}`} />
                <span className="truncate">{name(module)}</span>
                {isActive && <Check size={16} className="ml-auto shrink-0" />}
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
