import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import { useModalAnimation } from '../../hooks/useModalAnimation'
import Button from './Button'

function ConfirmModal({ isOpen, onClose, onConfirm, title, message, confirmLabel = 'Delete', danger = true }) {
  const { visible, closing, onAnimationEnd } = useModalAnimation(isOpen)

  useEffect(() => {
    const handleEscape = (e) => {
      if (e.key === 'Escape') onClose()
    }
    if (isOpen) {
      document.addEventListener('keydown', handleEscape)
      return () => document.removeEventListener('keydown', handleEscape)
    }
  }, [isOpen, onClose])

  if (!visible) return null

  return createPortal(
    <>
      {/* Backdrop */}
      <div
        className={`fixed inset-0 bg-black/50 z-50 ${closing ? 'animate-fade-out' : 'animate-fade-in'}`}
        onClick={onClose}
      />

      {/* Modal */}
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 pointer-events-none">
        <div
          className={`w-full max-w-md bg-surface border border-border rounded-xl shadow-lg overflow-hidden pointer-events-auto ${closing ? 'animate-scale-out' : 'animate-scale-in'}`}
          onAnimationEnd={onAnimationEnd}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="px-6 py-5">
            <h2 className="text-lg font-semibold text-text mb-2">{title}</h2>
            <p className="text-sm text-text-muted">{message}</p>
          </div>

          <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-border">
            <Button variant="secondary" onClick={onClose}>
              Cancel
            </Button>
            <button
              onClick={() => {
                onConfirm()
                onClose()
              }}
              className={`flex items-center gap-2 h-11 px-4 rounded-xl text-sm font-medium transition-opacity ${
                danger
                  ? 'bg-error text-white hover:opacity-90'
                  : 'bg-lavender text-white hover:bg-lavender-dark'
              }`}
            >
              {confirmLabel}
            </button>
          </div>
        </div>
      </div>
    </>,
    document.body
  )
}

export default ConfirmModal
