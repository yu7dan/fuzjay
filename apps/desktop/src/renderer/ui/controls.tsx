import type { ReactNode } from 'react'

type ButtonKind = 'default' | 'pri' | 'q' | 'danger'

export function Button(props: {
  kind?: ButtonKind
  small?: boolean
  large?: boolean
  disabled?: boolean
  title?: string
  onClick?: () => void
  children: ReactNode
}): React.JSX.Element {
  const { kind = 'default', small = false, large = false, disabled = false, title, onClick, children } = props
  const cls = ['btn', kind === 'default' ? '' : kind, small ? 'sm' : '', large ? 'lg' : ''].join(' ')
  return (
    <button type="button" className={cls} disabled={disabled} title={title} onClick={onClick}>
      {children}
    </button>
  )
}

export function Switch({ on, onChange, label }: { on: boolean; onChange: (on: boolean) => void; label: string }): React.JSX.Element {
  return <button type="button" className="sw" role="switch" aria-label={label} aria-checked={on} onClick={() => { onChange(!on) }} />
}

export function Seg<T extends string>({ value, options, onChange }: { value: T; options: readonly (readonly [T, ReactNode])[]; onChange: (v: T) => void }): React.JSX.Element {
  return (
    <span className="seg">
      {options.map(([v, label]) => (
        <button type="button" key={v} aria-pressed={v === value} onClick={() => { onChange(v) }}>
          {label}
        </button>
      ))}
    </span>
  )
}

export function Pill({ tone = '', children }: { tone?: '' | 'green' | 'violet' | 'orange' | 'blue'; children: ReactNode }): React.JSX.Element {
  return <span className={`pill ${tone}`}>{children}</span>
}

export function Banner({ tone = '', icon, children, action }: { tone?: '' | 'violet' | 'orange' | 'green' | 'blue'; icon: ReactNode; children: ReactNode; action?: ReactNode }): React.JSX.Element {
  return (
    <div className={`banner ${tone}`}>
      {icon}
      <span className="t">{children}</span>
      {action}
    </div>
  )
}

/** One settings row: title and description on the left, a control on the right. */
export function SetRow({ title, detail, children }: { title: ReactNode; detail?: ReactNode; children?: ReactNode }): React.JSX.Element {
  return (
    <div className="setrow">
      <span className="tx">
        <span className="t">{title}</span>
        {detail !== undefined && <span className="d">{detail}</span>}
      </span>
      <span className="ctl2">{children}</span>
    </div>
  )
}

export function PageHead({ title, sub, actions, children }: { title: ReactNode; sub?: ReactNode; actions?: ReactNode; children?: ReactNode }): React.JSX.Element {
  return (
    <div className="ph">
      <h2>{title}</h2>
      {children}
      {sub !== undefined && <span className="sub">{sub}</span>}
      <span className="acts">{actions}</span>
    </div>
  )
}
