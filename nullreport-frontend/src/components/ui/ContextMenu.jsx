import { useEffect, useRef } from 'react'

function ContextMenu({ x, y, items, onClose }) {
  const menuRef = useRef(null)

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        onClose()
      }
    }

    const handleEscape = (e) => {
      if (e.key === 'Escape') onClose()
    }

    document.addEventListener('mousedown', handleClickOutside)
    document.addEventListener('keydown', handleEscape)
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
      document.removeEventListener('keydown', handleEscape)
    }
  }, [onClose])

  // Adjust position if menu would go off screen
  useEffect(() => {
    if (menuRef.current) {
      const rect = menuRef.current.getBoundingClientRect()
      const menuEl = menuRef.current

      if (rect.right > window.innerWidth) {
        menuEl.style.left = `${x - rect.width}px`
      }
      if (rect.bottom > window.innerHeight) {
        menuEl.style.top = `${y - rect.height}px`
      }
    }
  }, [x, y])

  return (
    <div
      ref={menuRef}
      className="fixed z-50 min-w-[160px] bg-surface border border-border rounded-xl shadow-lg overflow-hidden py-1 animate-scale-in"
      style={{ left: x, top: y }}
    >
      {items.map((item, index) => (
        item.separator ? (
          <div key={index} className="my-1 border-t border-border" />
        ) : (
          <button
            key={index}
            onClick={() => {
              item.onClick()
              onClose()
            }}
            disabled={item.disabled}
            className={`w-full flex items-center gap-3 px-4 py-2 text-sm transition-colors ${
              item.danger
                ? 'text-error hover:bg-error/5'
                : item.disabled
                ? 'text-text-muted cursor-not-allowed'
                : 'text-text hover:bg-hover'
            }`}
          >
            {item.icon && <span className={item.danger ? 'text-error' : 'text-text-muted'}>{item.icon}</span>}
            <span>{item.label}</span>
          </button>
        )
      ))}
    </div>
  )
}

export default ContextMenu
