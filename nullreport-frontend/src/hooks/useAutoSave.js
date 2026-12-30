import { useState, useRef, useCallback, useEffect } from 'react'

export function useAutoSave(saveFn, { delay = 1500 } = {}) {
  const [status, setStatus] = useState('idle') // 'idle' | 'saving' | 'saved' | 'error'
  const [lastSavedAt, setLastSavedAt] = useState(null) // epoch ms of last successful save
  const saveFnRef = useRef(saveFn)
  const timerRef = useRef(null)
  const clearStatusRef = useRef(null)
  const pendingValueRef = useRef(null)

  useEffect(() => {
    saveFnRef.current = saveFn
  }, [saveFn])

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      clearTimeout(timerRef.current)
      clearTimeout(clearStatusRef.current)
    }
  }, [])

  const executeSave = useCallback(async (value) => {
    clearTimeout(clearStatusRef.current)
    // Delay showing spinner so fast saves skip straight to "Saved"
    const spinnerTimer = setTimeout(() => setStatus('saving'), 400)
    try {
      await saveFnRef.current(value)
      clearTimeout(spinnerTimer)
      setLastSavedAt(Date.now())
      setStatus('saved')
      clearStatusRef.current = setTimeout(() => setStatus('idle'), 2000)
    } catch {
      clearTimeout(spinnerTimer)
      setStatus('error')
      clearStatusRef.current = setTimeout(() => setStatus('idle'), 4000)
    }
  }, [])

  const save = useCallback((value) => {
    pendingValueRef.current = value
    clearTimeout(timerRef.current)
    timerRef.current = setTimeout(() => {
      const v = pendingValueRef.current
      pendingValueRef.current = null
      executeSave(v)
    }, delay)
  }, [delay, executeSave])

  const flush = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current)
      timerRef.current = null
      const v = pendingValueRef.current
      if (v !== null) {
        pendingValueRef.current = null
        executeSave(v)
      }
    }
  }, [executeSave])

  return { save, status, flush, lastSavedAt }
}
