import { useState } from 'react'
import { Minus, Plus } from 'lucide-react'
import { cn } from '@/utils/cn'

interface StepAdjusterProps {
  label: string
  valueText: string
  /** Selectable change sizes, e.g. [1, 5, 10]. */
  steps: number[]
  stepLabel: (step: number) => string
  changeByLabel: string
  disabled?: boolean
  canDecrease: (step: number) => boolean
  decreaseLabel: string
  increaseLabel: string
  tone?: 'normal' | 'danger'
  onAdjust: (delta: number) => void
}

/** Seller's +/− row: pick a step size, then tap − or +. Sends a delta, never an absolute value. */
export function StepAdjuster({
  label,
  valueText,
  steps,
  stepLabel,
  changeByLabel,
  disabled,
  canDecrease,
  decreaseLabel,
  increaseLabel,
  tone = 'normal',
  onAdjust,
}: StepAdjusterProps) {
  const [step, setStep] = useState(steps[0])
  const btn =
    'flex h-8 w-8 items-center justify-center rounded-md border border-ink-200 bg-white text-ink-600 shadow-sm hover:bg-ink-50 disabled:opacity-40'

  return (
    <div className="rounded-xl border border-ink-100 bg-surface-sunk p-2.5">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold text-ink-600">{label}</span>
        <div className="flex items-center gap-2.5">
          <button type="button" className={btn} disabled={disabled || !canDecrease(step)} onClick={() => onAdjust(-step)} aria-label={decreaseLabel}>
            <Minus className="h-3.5 w-3.5" />
          </button>
          <span className={cn('min-w-[72px] text-center text-sm font-bold', tone === 'danger' ? 'text-danger-600' : 'text-ink-900')}>{valueText}</span>
          <button type="button" className={btn} disabled={disabled} onClick={() => onAdjust(step)} aria-label={increaseLabel}>
            <Plus className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
      <div className="mt-2 flex items-center gap-1.5">
        <span className="text-[10px] text-ink-400">{changeByLabel}</span>
        {steps.map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => setStep(s)}
            className={cn(
              'rounded-full px-2 py-0.5 text-[10px] font-semibold',
              step === s ? 'bg-brand-600 text-white' : 'bg-white text-ink-600 border border-ink-200',
            )}
          >
            {stepLabel(s)}
          </button>
        ))}
      </div>
    </div>
  )
}
