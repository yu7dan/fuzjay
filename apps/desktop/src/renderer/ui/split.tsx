import { useEffect, useRef, useState, type ReactNode } from 'react'

const read = (key: string, fallback: number): number => {
  const v = Number(localStorage.getItem(`fuzjay.pane.${key}`))
  return Number.isFinite(v) && v > 0 ? v : fallback
}

/**
 * Two panes with a draggable divider. `side` is the pane whose width is fixed (the other one flexes).
 * The width is remembered per `id`; double-clicking the divider restores the default.
 */
export function Split(props: { id: string; side: 'left' | 'right'; initial: number; min: number; max: number; className?: string; children: [ReactNode, ReactNode] }): React.JSX.Element {
  const { id, side, initial, min, max, className = '', children } = props
  const [width, setWidth] = useState(() => read(id, initial))
  const drag = useRef<{ x: number; w: number } | null>(null)

  useEffect(() => {
    localStorage.setItem(`fuzjay.pane.${id}`, String(width))
  }, [id, width])

  const onDown = (e: React.PointerEvent): void => {
    drag.current = { x: e.clientX, w: width }
    ;(e.target as HTMLElement).setPointerCapture(e.pointerId)
  }
  const onMove = (e: React.PointerEvent): void => {
    if (drag.current === null) return
    const dx = (e.clientX - drag.current.x) * (side === 'left' ? 1 : -1)
    setWidth(Math.round(Math.min(max, Math.max(min, drag.current.w + dx))))
  }
  const columns = side === 'left' ? `${String(width)}px 1fr` : `1fr ${String(width)}px`
  const gutter = side === 'left' ? { left: width - 4.5 } : { right: width - 4.5 }
  return (
    <div className={`split ${className}`} style={{ gridTemplateColumns: columns }}>
      <span
        className={`gut ${drag.current === null ? '' : 'drag'}`}
        style={gutter}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={() => (drag.current = null)}
        onDoubleClick={() => { setWidth(initial) }}
      />
      {children[0]}
      {children[1]}
    </div>
  )
}
