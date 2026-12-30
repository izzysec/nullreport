import { useRef, useCallback } from 'react'

export function useDebounce(fn, delay = 800) {
  const timer = useRef(null)

  const debounced = useCallback((...args) => {
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => fn(...args), delay)
  }, [fn, delay])

  const flush = useCallback(() => {
    if (timer.current) {
      clearTimeout(timer.current)
      timer.current = null
    }
  }, [])

  return [debounced, flush]
}
