import { useState, useRef, useLayoutEffect } from 'react'
import { createPortal } from 'react-dom'

function Tooltip({ children, text }) {
  const [visible, setVisible] = useState(false)
  const [pos, setPos] = useState({ top: 0, left: 0 })
  const triggerRef = useRef(null)
  const tooltipRef = useRef(null)

  // useLayoutEffect runs after DOM mutation but before paint, so we can
  // measure the tooltip and clamp its position without a visible flash.
  useLayoutEffect(() => {
    if (!visible || !triggerRef.current || !tooltipRef.current) return
    const t = triggerRef.current.getBoundingClientRect()
    const w = tooltipRef.current.offsetWidth
    const padding = 8
    const half = w / 2
    const centerX = t.left + t.width / 2
    const minLeft = half + padding
    const maxLeft = window.innerWidth - half - padding
    setPos({
      top: t.top - 8,
      left: Math.max(minLeft, Math.min(centerX, maxLeft)),
    })
  }, [visible, text])

  return (
    <div
      ref={triggerRef}
      onMouseEnter={() => setVisible(true)}
      onMouseLeave={() => setVisible(false)}
    >
      {children}
      {visible && createPortal(
        <div
          ref={tooltipRef}
          className="fixed whitespace-nowrap px-3 py-2 bg-surface border border-border rounded-lg shadow-lg text-xs text-text-muted z-[9999] pointer-events-none -translate-x-1/2 -translate-y-full"
          style={{ top: pos.top, left: pos.left }}
        >
          {text}
        </div>,
        document.body
      )}
    </div>
  )
}

export default Tooltip
