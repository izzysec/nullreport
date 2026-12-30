import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { useDebounce } from './useDebounce'

describe('useDebounce', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('fires once with the last args after the delay', () => {
    const fn = vi.fn()
    const { result } = renderHook(() => useDebounce(fn, 200))
    const [debounced] = result.current
    act(() => { debounced('a'); debounced('b') })
    expect(fn).not.toHaveBeenCalled()
    act(() => { vi.advanceTimersByTime(200) })
    expect(fn).toHaveBeenCalledTimes(1)
    expect(fn).toHaveBeenCalledWith('b')
  })

  it('flush cancels the pending call', () => {
    const fn = vi.fn()
    const { result } = renderHook(() => useDebounce(fn, 200))
    const [debounced, flush] = result.current
    act(() => { debounced('a'); flush(); vi.advanceTimersByTime(500) })
    expect(fn).not.toHaveBeenCalled()
  })
})
