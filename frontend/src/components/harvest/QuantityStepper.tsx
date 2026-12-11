import { useEffect, useState } from 'react'
import { Minus, Plus } from 'lucide-react'
import { cn } from '@/utils/cn'
import { round2 } from '@/services/harvestService'

interface QuantityStepperProps {
  value: number
  min: number
  max: number
  step: number
  unit?: string
  disabled?: boolean
  size?: 'sm' | 'md'
  /** Called with a valid, in-range, 2-decimal value. */
  onChange: (next: number) => void
  ariaLabel?: string
}

/**
 * +/- control for decimal quantities (kg, quintal …).
 *  - the buttons move by the listing's own step and clamp to [min, max]
 *  - the number in the middle is also typeable; it's validated and snapped
 *    into range when the field loses focus or Enter is pressed
 */
export function QuantityStepper({ value, min, max, step, unit, disabled, size = 'md', onChange, ariaLabel }: QuantityStepperProps) {
  const [draft, setDraft] = useState(String(value))

  // Keep the field in sync when the parent value changes (server response, other tap).
  useEffect(() => {
    setDraft(String(value))
  }, [value])

  const clamp = (n: number) => round2(Math.min(max, Math.max(min, n)))

  function commit(raw: string) {
    const parsed = Number(raw)
    if (!raw.trim() || Number.isNaN(parsed)) {
      setDraft(String(value))
      return
    }
    const next = clamp(parsed)
    setDraft(String(next))
    if (next !== value) onChange(next)
  }

  const btn = cn(
    'flex items-center justify-center rounded-full text-ink-700 transition-colors hover:bg-ink-100 disabled:cursor-not-allowed disabled:opacity-40',
    size === 'sm' ? 'h-7 w-7' : 'h-9 w-9',
  )

  return (
    <div className={cn('inline-flex items-center rounded-full border border-ink-200 bg-surface', size === 'sm' ? 'p-0.5' : 'p-1')}>
      <button
        type="button"
        className={btn}
        disabled={disabled || value <= min}
        onClick={() => onChange(clamp(value - step))}
        aria-label={ariaLabel ? `${ariaLabel} −` : 'Decrease'}
      >
        <Minus className={size === 'sm' ? 'h-3 w-3' : 'h-4 w-4'} aria-hidden="true" />
      </button>
      <input
        type="text"
        inputMode="decimal"
        value={draft}
        disabled={disabled}
        onChange={(e) => setDraft(e.target.value.replace(/[^0-9.]/g, ''))}
        onBlur={(e) => commit(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
        }}
        className={cn(
          'bg-transparent text-center font-semibold text-ink-900 focus:outline-none',
          size === 'sm' ? 'w-12 text-xs' : 'w-16 text-sm',
        )}
        aria-label={ariaLabel ?? 'Quantity'}
      />
      {unit && <span className={cn('pr-1.5 text-ink-400', size === 'sm' ? 'text-[10px]' : 'text-xs')}>{unit}</span>}
      <button
        type="button"
        className={btn}
        disabled={disabled || value >= max}
        onClick={() => onChange(clamp(value + step))}
        aria-label={ariaLabel ? `${ariaLabel} +` : 'Increase'}
      >
        <Plus className={size === 'sm' ? 'h-3 w-3' : 'h-4 w-4'} aria-hidden="true" />
      </button>
    </div>
  )
}
