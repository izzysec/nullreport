import { useState, useEffect } from 'react'
import { createPortal } from 'react-dom'
import { useModalAnimation } from '../hooks/useModalAnimation'
import Button from './ui/Button'

// CVSS 3.1 Base Score Calculator (no external dependency)
function calculateCVSS31Score(metrics) {
  const { AV, AC, PR, UI, S, C, I, A } = metrics

  // Attack Vector
  const avValues = { N: 0.85, A: 0.62, L: 0.55, P: 0.2 }
  // Attack Complexity
  const acValues = { L: 0.77, H: 0.44 }
  // Privileges Required (depends on Scope)
  const prValues = {
    U: { N: 0.85, L: 0.62, H: 0.27 },
    C: { N: 0.85, L: 0.68, H: 0.5 }
  }
  // User Interaction
  const uiValues = { N: 0.85, R: 0.62 }
  // Impact values
  const ciaValues = { N: 0, L: 0.22, H: 0.56 }

  const avScore = avValues[AV] || 0
  const acScore = acValues[AC] || 0
  const prScore = prValues[S]?.[PR] || 0
  const uiScore = uiValues[UI] || 0

  const cScore = ciaValues[C] || 0
  const iScore = ciaValues[I] || 0
  const aScore = ciaValues[A] || 0

  // Exploitability
  const exploitability = 8.22 * avScore * acScore * prScore * uiScore

  // Impact
  const iscBase = 1 - ((1 - cScore) * (1 - iScore) * (1 - aScore))
  let impact
  if (S === 'U') {
    impact = 6.42 * iscBase
  } else {
    impact = 7.52 * (iscBase - 0.029) - 3.25 * Math.pow(iscBase - 0.02, 15)
  }

  // Base Score
  if (impact <= 0) return 0

  let baseScore
  if (S === 'U') {
    baseScore = Math.min(impact + exploitability, 10)
  } else {
    baseScore = Math.min(1.08 * (impact + exploitability), 10)
  }

  // Round up to 1 decimal
  return Math.ceil(baseScore * 10) / 10
}

function getSeverityFromScore(score) {
  if (score === 0) return { label: 'None', color: 'text-text-muted' }
  if (score < 4) return { label: 'Low', color: 'text-severity-low' }
  if (score < 7) return { label: 'Medium', color: 'text-severity-medium' }
  if (score < 9) return { label: 'High', color: 'text-severity-high' }
  return { label: 'Critical', color: 'text-severity-critical' }
}

function CVSSCalculatorModal({ isOpen, onClose, currentVector = '', onSave }) {
  const { visible, closing, onAnimationEnd } = useModalAnimation(isOpen)
  const defaultMetrics = {
    AV: 'N',
    AC: 'L',
    PR: 'N',
    UI: 'N',
    S: 'U',
    C: 'N',
    I: 'N',
    A: 'N',
  }

  const [metrics, setMetrics] = useState(defaultMetrics)

  useEffect(() => {
    if (isOpen) {
      if (currentVector && currentVector.includes('CVSS:3.1/')) {
        const parsed = parseVector(currentVector)
        setMetrics(parsed)
      } else {
        setMetrics(defaultMetrics)
      }
    }
  }, [isOpen, currentVector])

  useEffect(() => {
    const handleEscape = (e) => {
      if (e.key === 'Escape') onClose()
    }
    if (isOpen) {
      document.addEventListener('keydown', handleEscape)
      return () => document.removeEventListener('keydown', handleEscape)
    }
  }, [isOpen, onClose])

  const parseVector = (vector) => {
    try {
      const parts = vector.replace('CVSS:3.1/', '').split('/')
      const parsed = { ...defaultMetrics }
      parts.forEach(part => {
        const [key, value] = part.split(':')
        if (key && value && parsed.hasOwnProperty(key)) {
          parsed[key] = value
        }
      })
      return parsed
    } catch {
      return defaultMetrics
    }
  }

  const generateVector = () => {
    return `CVSS:3.1/AV:${metrics.AV}/AC:${metrics.AC}/PR:${metrics.PR}/UI:${metrics.UI}/S:${metrics.S}/C:${metrics.C}/I:${metrics.I}/A:${metrics.A}`
  }

  const score = calculateCVSS31Score(metrics)
  const severity = getSeverityFromScore(score)

  const handleSave = () => {
    onSave({
      vector: generateVector(),
      score: score.toFixed(1)
    })
    onClose()
  }

  const leftMetrics = [
    {
      title: 'Attack Vector (AV)',
      key: 'AV',
      options: [
        { value: 'N', label: 'Network (N)' },
        { value: 'A', label: 'Adjacent (A)' },
        { value: 'L', label: 'Local (L)' },
        { value: 'P', label: 'Physical (P)' },
      ]
    },
    {
      title: 'Attack Complexity (AC)',
      key: 'AC',
      options: [
        { value: 'L', label: 'Low (L)' },
        { value: 'H', label: 'High (H)' },
      ]
    },
    {
      title: 'Privileges Required (PR)',
      key: 'PR',
      options: [
        { value: 'N', label: 'None (N)' },
        { value: 'L', label: 'Low (L)' },
        { value: 'H', label: 'High (H)' },
      ]
    },
    {
      title: 'User Interaction (UI)',
      key: 'UI',
      options: [
        { value: 'N', label: 'None (N)' },
        { value: 'R', label: 'Required (R)' },
      ]
    },
  ]

  const rightMetrics = [
    {
      title: 'Scope (S)',
      key: 'S',
      options: [
        { value: 'U', label: 'Unchanged (U)' },
        { value: 'C', label: 'Changed (C)' },
      ]
    },
    {
      title: 'Confidentiality (C)',
      key: 'C',
      options: [
        { value: 'N', label: 'None (N)' },
        { value: 'L', label: 'Low (L)' },
        { value: 'H', label: 'High (H)' },
      ]
    },
    {
      title: 'Integrity (I)',
      key: 'I',
      options: [
        { value: 'N', label: 'None (N)' },
        { value: 'L', label: 'Low (L)' },
        { value: 'H', label: 'High (H)' },
      ]
    },
    {
      title: 'Availability (A)',
      key: 'A',
      options: [
        { value: 'N', label: 'None (N)' },
        { value: 'L', label: 'Low (L)' },
        { value: 'H', label: 'High (H)' },
      ]
    },
  ]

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
          className={`w-full max-w-5xl bg-surface border border-border rounded-xl shadow-lg overflow-hidden pointer-events-auto ${closing ? 'animate-scale-out' : 'animate-scale-in'}`}
          onClick={(e) => e.stopPropagation()}
          onAnimationEnd={onAnimationEnd}
        >
          {/* Header */}
          <div className="px-6 py-4 border-b border-border flex items-center justify-between">
            <h2 className="text-lg font-semibold text-text">CVSS 3.1 Calculator</h2>
            <div className="flex items-center gap-2">
              <span className="text-base font-mono text-lavender">
                {score.toFixed(1)}
              </span>
              <span className="text-sm text-text-muted">
                {severity.label}
              </span>
            </div>
          </div>

          {/* Content */}
          <div className="px-6 py-5">
            <div className="flex gap-12">
              {/* Left column - Exploitability */}
              <div className="flex-1 space-y-5">
                {leftMetrics.map((group) => (
                  <div key={group.key}>
                    <p className="text-sm font-semibold text-text mb-2">{group.title}</p>
                    <div className="flex flex-wrap gap-2">
                      {group.options.map((option) => (
                        <button
                          key={option.value}
                          onClick={() => setMetrics(prev => ({ ...prev, [group.key]: option.value }))}
                          className={`px-3 py-1.5 text-sm rounded-lg border transition-colors ${
                            metrics[group.key] === option.value
                              ? 'bg-lavender text-white border-lavender'
                              : 'bg-surface text-text-muted border-border hover:text-text'
                          }`}
                        >
                          {option.label}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>

              {/* Right column - Impact */}
              <div className="flex-1 space-y-5">
                {rightMetrics.map((group) => (
                  <div key={group.key}>
                    <p className="text-sm font-semibold text-text mb-2">{group.title}</p>
                    <div className="flex flex-wrap gap-2">
                      {group.options.map((option) => (
                        <button
                          key={option.value}
                          onClick={() => setMetrics(prev => ({ ...prev, [group.key]: option.value }))}
                          className={`px-3 py-1.5 text-sm rounded-lg border transition-colors ${
                            metrics[group.key] === option.value
                              ? 'bg-lavender text-white border-lavender'
                              : 'bg-surface text-text-muted border-border hover:text-text'
                          }`}
                        >
                          {option.label}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Vector String */}
            <div className="mt-6">
              <p className="text-sm font-medium text-text-muted mb-2">Vector String</p>
              <input
                type="text"
                value={generateVector()}
                onChange={(e) => {
                  const parsed = parseVector(e.target.value)
                  setMetrics(parsed)
                }}
                className="w-full px-3 py-2 bg-bg border border-border rounded-lg text-sm font-mono text-text focus:outline-none focus:border-lavender transition-colors"
              />
            </div>
          </div>

          {/* Footer */}
          <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-border">
            <Button variant="secondary" onClick={onClose}>
              Cancel
            </Button>
            <Button onClick={handleSave}>
              Apply Score
            </Button>
          </div>
        </div>
      </div>
    </>,
    document.body
  )
}

export default CVSSCalculatorModal
