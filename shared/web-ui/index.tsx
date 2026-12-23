import { useId, type ComponentProps, type ReactNode } from 'react'
import { colors } from '../tokens'

/** Call once before rendering. Makes the shared colours available to Tailwind. */
export function applyTheme() {
  for (const [name, value] of Object.entries(colors)) {
    document.documentElement.style.setProperty(`--infinity-${name}`, value)
  }
}

const buttonStyles = {
  primary: 'bg-primary text-on-primary hover:bg-primary-pressed',
  secondary: 'border border-border bg-surface text-text hover:bg-background',
}

export function Button({
  variant = 'primary',
  type = 'button',
  ...props
}: Omit<ComponentProps<'button'>, 'className'> & { variant?: keyof typeof buttonStyles }) {
  return (
    <button
      type={type}
      className={`min-h-11 rounded-lg px-4 font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:opacity-50 ${buttonStyles[variant]}`}
      {...props}
    />
  )
}

export function Input({
  label,
  error,
  ...props
}: Omit<ComponentProps<'input'>, 'className' | 'id'> & { label: string; error?: string }) {
  const id = useId()
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-sm font-medium text-text">
        {label}
      </label>
      <input
        id={id}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? `${id}-error` : undefined}
        className="min-h-11 rounded-lg border border-border bg-surface px-3 text-text focus-visible:outline-2 focus-visible:outline-primary"
        {...props}
      />
      {error && (
        <p id={`${id}-error`} className="text-sm text-danger">
          {error}
        </p>
      )}
    </div>
  )
}

export function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-4 rounded-xl border border-border bg-surface p-6">
      <h2 className="text-xl font-semibold text-text">{title}</h2>
      {children}
    </section>
  )
}

const textStyles = { body: 'text-text', muted: 'text-text-muted', danger: 'text-danger', success: 'text-success' }

export function Text({ tone = 'body', children }: { tone?: keyof typeof textStyles; children: ReactNode }) {
  return <p className={textStyles[tone]}>{children}</p>
}

/** A square button that holds only an icon. The label is read out by screen readers. */
export function IconButton({
  label,
  tone = 'default',
  ...props
}: Omit<ComponentProps<'button'>, 'className' | 'aria-label'> & {
  label: string
  tone?: 'default' | 'inverse'
}) {
  const style =
    tone === 'inverse' ? 'text-on-primary hover:bg-on-primary/10' : 'text-text hover:bg-background'
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={`inline-flex size-11 shrink-0 items-center justify-center rounded-lg focus-visible:outline-2 focus-visible:outline-primary ${style}`}
      {...props}
    />
  )
}

export function Switch({
  label,
  checked,
  onChange,
  disabled,
}: {
  label: string
  checked: boolean
  onChange: (checked: boolean) => void
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`inline-flex h-7 w-12 shrink-0 items-center rounded-full p-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:opacity-50 ${checked ? 'justify-end bg-primary' : 'justify-start bg-border'}`}
    >
      <span className="size-5 rounded-full bg-surface" />
    </button>
  )
}
