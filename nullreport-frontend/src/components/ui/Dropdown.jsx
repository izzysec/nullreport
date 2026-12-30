import { useRef, useLayoutEffect, useEffect, useState } from 'react'
import { createPortal } from 'react-dom'

function Dropdown({ icon, label, options, value, onChange, width = 'w-40', isOpen, onToggle }) {
  const buttonRef = useRef(null)
  const [position, setPosition] = useState(null)

  useLayoutEffect(() => {
    if (isOpen && buttonRef.current) {
      const rect = buttonRef.current.getBoundingClientRect()
      setPosition({
        top: rect.bottom + 4,
        left: rect.left,
      })
    } else {
      setPosition(null)
    }
  }, [isOpen])

  // The dropdown panel is positioned absolutely via portal+fixed against a
  // snapshot of the trigger's coordinates. If the user scrolls (or the
  // window resizes) those coordinates go stale and the panel drifts away
  // from its trigger. Close on scroll/resize — standard menu behaviour.
  useEffect(() => {
    if (!isOpen) return
    const close = () => onToggle()
    window.addEventListener('scroll', close, { capture: true, passive: true })
    window.addEventListener('resize', close)
    return () => {
      window.removeEventListener('scroll', close, { capture: true })
      window.removeEventListener('resize', close)
    }
  }, [isOpen, onToggle])

  return (
    <div className="relative">
      <button
        ref={buttonRef}
        onClick={onToggle}
        className="flex items-center gap-2 h-11 px-4 bg-surface border border-border rounded-xl text-sm text-text-muted hover:text-text transition-colors"
      >
        {icon && <span className="w-4 h-4">{icon}</span>}
        {label}
        <svg
          className={`w-4 h-4 transition-transform ${isOpen ? 'rotate-180' : ''}`}
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
        </svg>
      </button>
      {isOpen && position && createPortal(
        <>
          <div className="fixed inset-0 z-40" onClick={onToggle} />
          <div
            className={`fixed ${width} bg-surface border border-border rounded-xl shadow-lg overflow-hidden z-50 animate-dropdown`}
            style={{ top: position.top, left: position.left }}
          >
            {options.map((option) => (
              <button
                key={option.value}
                onClick={() => {
                  onChange(option.value)
                  onToggle()
                }}
                className={`w-full px-4 py-2 text-sm text-left transition-colors ${
                  value === option.value
                    ? 'bg-hover text-text'
                    : 'text-text-muted hover:bg-hover hover:text-text'
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>
        </>,
        document.body
      )}
    </div>
  )
}

export default Dropdown
