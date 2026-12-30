import { forwardRef } from 'react'

// Footer for infinite-scroll lists. Render it whenever there are more items to
// load and attach the ref as the IntersectionObserver sentinel. Because it's
// always present (and animating) while more exists, there's never a blank gap
// as you scroll — the spinner is already visible when the next page loads.
const LoadMoreSpinner = forwardRef(function LoadMoreSpinner({ label = 'Loading more…' }, ref) {
  return (
    <div ref={ref} className="flex items-center justify-center gap-2.5 py-8 text-text-muted">
      <svg className="w-5 h-5 animate-spin" fill="none" viewBox="0 0 24 24" aria-hidden="true">
        <circle className="opacity-20" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3" />
        <path className="opacity-80" fill="currentColor" d="M4 12a8 8 0 0 1 8-8v3a5 5 0 0 0-5 5H4z" />
      </svg>
      <span className="text-sm">{label}</span>
    </div>
  )
})

export default LoadMoreSpinner
