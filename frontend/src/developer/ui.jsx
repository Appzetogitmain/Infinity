/* Small stand-ins for the dialog, menu and switch the Aodo pages use. */
import { createContext, useContext, useEffect, useState } from "react"

export function Dialog({ open, onOpenChange, children }) {
  useEffect(() => {
    if (!open) return undefined
    const onKey = (e) => e.key === "Escape" && onOpenChange(false)
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [open, onOpenChange])
  if (!open) return null
  return (
    <div className="fixed inset-0 z-[90] flex items-start justify-center bg-black/50 px-4 pt-24" onClick={() => onOpenChange(false)}>
      {children}
    </div>
  )
}
export const DialogContent = ({ className = "", children }) => (
  <div role="dialog" className={`w-full space-y-3 rounded-xl shadow-xl ${className}`} onClick={(e) => e.stopPropagation()}>{children}</div>
)
export const DialogTitle = ({ className = "", children }) => <h2 className={`font-semibold ${className}`}>{children}</h2>

const Menu = createContext(null)
export function DropdownMenu({ children }) {
  const [open, setOpen] = useState(false)
  return (
    <Menu.Provider value={{ open, setOpen }}>
      <div className="relative">{children}</div>
    </Menu.Provider>
  )
}
export function DropdownMenuTrigger({ children }) {
  const { open, setOpen } = useContext(Menu)
  return <div onClick={() => setOpen(!open)}>{children}</div>
}
export function DropdownMenuContent({ children }) {
  const { open, setOpen } = useContext(Menu)
  if (!open) return null
  return (
    <>
      <div className="fixed inset-0 z-[70]" onClick={() => setOpen(false)} />
      <div className="absolute right-0 z-[80] mt-2 w-48 rounded-lg border border-neutral-200 bg-white p-1 shadow-lg">{children}</div>
    </>
  )
}
export const DropdownMenuItem = ({ onClick, className = "", children }) => (
  <button type="button" onClick={onClick} className={`flex w-full items-center rounded-md px-3 py-2 text-sm hover:bg-neutral-100 ${className}`}>{children}</button>
)

export const Switch = ({ checked, onCheckedChange, disabled, ...rest }) => (
  <button
    type="button" role="switch" aria-checked={checked} disabled={disabled} onClick={() => onCheckedChange(!checked)}
    className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors disabled:opacity-50 ${checked ? "bg-neutral-900" : "bg-neutral-300"}`}
    {...rest}
  >
    <span className={`inline-block h-5 w-5 rounded-full bg-white shadow transition-transform ${checked ? "translate-x-[22px]" : "translate-x-0.5"}`} />
  </button>
)
