import { useRef, useLayoutEffect, useState } from 'react'
import { createPortal } from 'react-dom'

function DropdownMenu({ isOpen, onClose, triggerRef, align = 'left', position = 'bottom', children }) {
  const [coords, setCoords] = useState({ top: 0, left: 0, bottom: 0 })
  const menuRef = useRef(null)

  useLayoutEffect(() => {
    if (isOpen && triggerRef?.current) {
      const rect = triggerRef.current.getBoundingClientRect()
      setCoords({
        top: rect.bottom + 4,
        left: rect.left,
        right: rect.right,
        bottom: rect.top - 4,
      })
    }
  }, [isOpen, triggerRef])

  if (!isOpen) return null

  const style = position === 'top'
    ? {
        bottom: `calc(100vh - ${coords.bottom}px)`,
        left: align === 'right' ? 'auto' : coords.left,
        right: align === 'right' ? `calc(100vw - ${coords.right}px)` : 'auto',
      }
    : {
        top: coords.top,
        left: align === 'right' ? 'auto' : coords.left,
        right: align === 'right' ? `calc(100vw - ${coords.right}px)` : 'auto',
      }

  return createPortal(
    <>
      <div className="fixed inset-0 z-40" onClick={onClose} />
      <div
        ref={menuRef}
        className="fixed z-50"
        style={style}
      >
        {children}
      </div>
    </>,
    document.body
  )
}

export default DropdownMenu
