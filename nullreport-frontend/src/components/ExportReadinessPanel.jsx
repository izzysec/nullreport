// Drop-down readiness checklist that opens from the toolbar's Export button.
// Replaces the old "X warnings, export anyway?" blocking confirm with a
// non-blocking panel where every issue is a click-to-fix row.

const CheckIcon = () => (
  <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth={3} viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
  </svg>
)

const WarnIcon = () => (
  <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126ZM12 15.75h.007v.008H12v-.008Z" />
  </svg>
)

const DocIcon = () => (
  <svg className="w-3.5 h-3.5 text-lavender" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
  </svg>
)

const DownloadIcon = () => (
  <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
  </svg>
)

const ChevronRight = () => (
  <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth={2.5} viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
  </svg>
)

// Gauge tone follows state: amber while issues remain, green at 100%.
// When ready, the count is replaced by a green check.
function ProgressRing({ percent, ready }) {
  const r = 22
  const circumference = 2 * Math.PI * r
  const offset = circumference - (percent / 100) * circumference
  const tone = ready ? 'text-success' : 'text-warning'
  return (
    <div className="relative w-14 h-14 flex-shrink-0">
      <svg className="w-14 h-14 -rotate-90" viewBox="0 0 56 56">
        <circle cx="28" cy="28" r={r} stroke="currentColor" strokeWidth="4" fill="none" className="text-hover" />
        <circle
          cx="28" cy="28" r={r}
          stroke="currentColor" strokeWidth="4" fill="none"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          strokeLinecap="round"
          className={`${tone} transition-all duration-500`}
        />
      </svg>
      <div className={`absolute inset-0 flex items-center justify-center text-xs font-semibold ${tone}`}>
        {ready ? <CheckIcon /> : `${percent}%`}
      </div>
    </div>
  )
}

export default function ExportReadinessPanel({
  readiness,
  templateLabel,
  onFix,
  onExport,
  onClose,
  onCopyTemplateSyntax,
  copyButtonLabel = 'Copy template syntax',
}) {
  const { items, passed, problemCount, total, ready } = readiness
  const percent = total === 0 ? 100 : Math.round((passed / total) * 100)

  // Order by urgency: actionable (amber) rows first, resolved (green) last.
  const sortedItems = [...items].sort((a, b) => (a.status === 'warn' ? 0 : 1) - (b.status === 'warn' ? 0 : 1))

  return (
    <>
      <div className="fixed inset-0 bg-black/50 z-50 animate-fade-in" onClick={onClose} />
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 pointer-events-none">
        <div className="w-full max-w-[480px] bg-surface border border-border rounded-xl shadow-xl overflow-hidden animate-fade-in pointer-events-auto">
        {/* Header */}
        <div className="px-4 py-4 border-b border-border flex items-center gap-4">
          <ProgressRing percent={percent} ready={ready} />
          <div className="min-w-0">
            <div className="text-sm font-semibold text-text">
              {ready ? 'Ready to export' : `${problemCount} thing${problemCount > 1 ? 's' : ''} to review first`}
            </div>
            <div className="text-xs text-text-muted">
              {ready
                ? 'Looks good. The DOCX will be generated as-is.'
                : 'Click any row to jump to the issue.'}
            </div>
          </div>
        </div>

        {/* Checklist */}
        <div className="max-h-[320px] overflow-y-auto divide-y divide-border">
          {sortedItems.map((item) => {
            const clickable = item.status === 'warn' && item.focus
            return (
              <button
                key={item.id}
                type="button"
                onClick={clickable ? () => onFix(item.focus) : undefined}
                disabled={!clickable}
                className={`group w-full px-4 py-3 flex items-start gap-3 text-left transition-colors ${
                  clickable ? 'hover:bg-lavender/10 cursor-pointer' : 'cursor-default opacity-70'
                }`}
              >
                <span className={`mt-0.5 w-7 h-7 rounded-full flex-shrink-0 flex items-center justify-center ${
                  item.status === 'ok'
                    ? 'bg-success/10 text-success'
                    : 'bg-warning/10 text-warning'
                }`}>
                  {item.status === 'ok' ? <CheckIcon /> : <WarnIcon />}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-medium text-text truncate">{item.label}</div>
                  {item.subtitle && <div className="text-xs text-text-muted line-clamp-2 mt-0.5">{item.subtitle}</div>}
                </div>
                {clickable && (
                  <span className="flex items-center gap-0.5 self-center flex-shrink-0 text-xs font-medium text-lavender opacity-0 group-hover:opacity-100 transition-opacity">
                    Go fix
                    <ChevronRight />
                  </span>
                )}
              </button>
            )
          })}
        </div>

        {/* Footer */}
        <div className="px-4 py-3 border-t border-border flex items-center justify-between gap-3 bg-bg/30">
          <div className="min-w-0 flex-1">
            <div className="text-[10px] uppercase tracking-wide text-text-muted/60 font-medium">Template</div>
            <div className="flex items-center gap-1.5 text-xs text-text mt-0.5 truncate">
              <DocIcon />
              <span className="truncate">{templateLabel || 'No template selected'}</span>
            </div>
          </div>
          <button
            type="button"
            onClick={onExport}
            className="h-10 px-4 bg-lavender text-white rounded-xl text-sm font-medium hover:bg-lavender-dark transition-colors flex items-center gap-2 flex-shrink-0 cursor-pointer"
          >
            <DownloadIcon />
            {ready ? 'Export DOCX' : 'Export anyway'}
          </button>
        </div>

        {onCopyTemplateSyntax && (
          <div className="px-4 pb-3 -mt-1">
            <button
              type="button"
              onClick={onCopyTemplateSyntax}
              className="text-[11px] text-text-muted hover:text-lavender transition-colors cursor-pointer"
            >
              {copyButtonLabel}
            </button>
          </div>
        )}
        </div>
      </div>
    </>
  )
}
