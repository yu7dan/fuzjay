export type TallyState = '' | 'syncing' | 'diverged' | 'off' | 'mono'

/** The two halves: joined when in sync, parting while syncing, offset when diverged, apart when off. */
export function Tally({ state = '', size }: { state?: TallyState; size?: number }): React.JSX.Element {
  return (
    <span className={`tally ${state}`} style={size === undefined ? undefined : ({ '--s': `${String(size)}px` } as React.CSSProperties)}>
      <i />
      <i />
    </span>
  )
}
