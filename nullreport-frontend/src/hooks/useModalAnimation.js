import { useState, useEffect } from 'react'

export function useModalAnimation(isOpen) {
  const [state, setState] = useState(isOpen ? 'open' : 'closed')

  useEffect(() => {
    if (isOpen) {
      setState('open')
    } else if (state === 'open') {
      setState('closing')
    }
  }, [isOpen])

  const onAnimationEnd = (e) => {
    if (e && e.target !== e.currentTarget) return
    if (state === 'closing') setState('closed')
  }

  return {
    visible: state !== 'closed',
    closing: state === 'closing',
    onAnimationEnd,
  }
}
