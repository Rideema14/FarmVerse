import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ClipboardList, Pencil, PlusSquare, Trash2, Wheat } from 'lucide-react'
import { StepAdjuster } from '@/components/harvest/StepAdjuster'
import { harvestService, round2, type Crop } from '@/services/harvestService'
import { useLanguage } from '@/context/LanguageContext'
import { getApiErrorMessage } from '@/services/api'
import { formatINR } from '@/utils/format'
import { cn } from '@/utils/cn'
import { cropDisplayName, formatQty, unitLabel } from '@/utils/harvestLabels'

type Tab = 'active' | 'paused'

export default function SellerHarvestPage() {
  const { t, language } = useLanguage()
  const [crops, setCrops] = useState<Crop[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [tab, setTab] = useState<Tab>('active')
  const [busyId, setBusyId] = useState<string | null>(null)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    try {
      setCrops(await harvestService.listMine())
    } catch (err) {
      setError(getApiErrorMessage(err, t('harvest.loadError')))
    } finally {
      setIsLoading(false)
    }
  }, [t])

  useEffect(() => {
    load()
  }, [load])

  function replace(updated: Crop) {
    setCrops((prev) => prev.map((c) => (c.id === updated.id ? updated : c)))
  }

  async function run(id: string, action: () => Promise<void>) {
    setError('')
    setMessage('')
    setBusyId(id)
    try {
      await action()
    } catch (err) {
      setError(getApiErrorMessage(err, t('harvest.seller.couldNotUpdate')))
    } finally {
      setBusyId(null)
    }
  }

  const adjust = (crop: Crop, delta: { quantityDelta?: number; priceDelta?: number }) =>
    run(crop.id, async () => replace(await harvestService.adjust(crop.id, delta)))

  const toggle = (crop: Crop) =>
    run(crop.id, async () => replace(await harvestService.update(crop.id, { isActive: !crop.isActive })))

  const remove = (crop: Crop) => {
    if (!window.confirm(t('harvest.seller.deleteConfirm'))) return
    return run(crop.id, async () => {
      const result = await harvestService.remove(crop.id)
      if (result.paused) setMessage(t('harvest.seller.pausedInstead'))
      await load()
    })
  }

  const shown = crops.filter((c) => (tab === 'active' ? c.isActive : !c.isActive))
  const count = (key: Tab) => crops.filter((c) => (key === 'active' ? c.isActive : !c.isActive)).length

  return (
    <div className="mx-auto max-w-3xl px-4 py-5 md:px-6 md:py-8">
      <div className="mb-5 flex items-center justify-between gap-2">
        <h1 className="text-xl font-bold text-ink-900">{t('harvest.seller.title')}</h1>
        <div className="flex items-center gap-2">
          <Link
            to="/seller/harvest/orders"
            className="flex items-center gap-1.5 rounded-full border border-ink-200 px-3.5 py-2 text-xs font-semibold text-ink-700"
          >
            <ClipboardList className="h-3.5 w-3.5" aria-hidden="true" />
            {t('nav.cropOrders')}
          </Link>
          <Link
            to="/seller/add-harvest"
            className="flex items-center gap-1.5 rounded-full bg-brand-600 px-4 py-2 text-xs font-semibold text-white hover:bg-brand-700"
          >
            <PlusSquare className="h-3.5 w-3.5" aria-hidden="true" />
            {t('harvest.seller.add')}
          </Link>
        </div>
      </div>

      <div className="mb-4 flex gap-1 rounded-full bg-surface-sunk p-1">
        {(['active', 'paused'] as Tab[]).map((key) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={cn('flex-1 rounded-full py-2 text-xs font-semibold', tab === key ? 'bg-surface text-ink-900 shadow-card' : 'text-ink-500')}
          >
            {t(key === 'active' ? 'harvest.seller.active' : 'harvest.seller.paused')} ({count(key)})
          </button>
        ))}
      </div>

      {error && <p className="mb-3 text-sm font-medium text-danger-500">{error}</p>}
      {message && <p className="mb-3 text-sm font-medium text-gold-700">{message}</p>}

      {isLoading ? (
        <p className="py-10 text-center text-sm text-ink-400">{t('harvest.seller.loading')}</p>
      ) : shown.length === 0 ? (
        <p className="py-10 text-center text-sm text-ink-500">
          {t('harvest.seller.noListings', { tab: t(tab === 'active' ? 'harvest.seller.active' : 'harvest.seller.paused').toLowerCase() })}
        </p>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {shown.map((crop) => {
            const unit = unitLabel(crop.unit, t)
            const soldOut = crop.quantityAvailable <= 0
            const busy = busyId === crop.id
            const qtyStep = crop.quantityStep
            return (
              <div key={crop.id} className="flex flex-col overflow-hidden rounded-2xl border border-ink-100 bg-surface shadow-sm">
                <div className={cn('relative h-36 w-full bg-surface-sunk', soldOut && 'grayscale')}>
                  {crop.images[0] ? (
                    <img src={crop.images[0].url} alt={crop.name} className="h-full w-full object-cover" loading="lazy" />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-gold-500">
                      <Wheat className="h-10 w-10" aria-hidden="true" />
                    </div>
                  )}
                  <span
                    className={cn(
                      'absolute right-3 top-3 rounded-md px-2 py-1 text-[10px] font-extrabold uppercase tracking-wide text-white',
                      !crop.isActive ? 'bg-ink-600' : soldOut ? 'bg-danger-600' : 'bg-brand-600',
                    )}
                  >
                    {!crop.isActive ? t('harvest.seller.pausedBadge') : soldOut ? t('harvest.seller.soldOutBadge') : t('harvest.seller.activeBadge')}
                  </span>
                </div>

                <div className="flex flex-1 flex-col gap-3 p-4">
                  <h3 className="line-clamp-1 font-semibold text-ink-900">{cropDisplayName(crop, language)}</h3>

                  <StepAdjuster
                    label={t('harvest.seller.pricePerUnit', { unit })}
                    valueText={formatINR(crop.price)}
                    steps={[1, 5, 10, 50]}
                    stepLabel={(s) => `₹${s}`}
                    changeByLabel={t('harvest.seller.changeBy')}
                    disabled={busy}
                    canDecrease={(s) => round2(crop.price - s) > 0}
                    decreaseLabel={t('harvest.seller.decreasePrice')}
                    increaseLabel={t('harvest.seller.increasePrice')}
                    onAdjust={(d) => adjust(crop, { priceDelta: d })}
                  />

                  <StepAdjuster
                    label={t('harvest.seller.quantityAvailable')}
                    valueText={`${formatQty(crop.quantityAvailable)} ${unit}`}
                    steps={[qtyStep, round2(qtyStep * 10), round2(qtyStep * 100)]}
                    stepLabel={(s) => formatQty(s)}
                    changeByLabel={t('harvest.seller.changeBy')}
                    disabled={busy}
                    canDecrease={(s) => crop.quantityAvailable >= s}
                    decreaseLabel={t('harvest.seller.decreaseQty')}
                    increaseLabel={t('harvest.seller.increaseQty')}
                    tone={soldOut ? 'danger' : 'normal'}
                    onAdjust={(d) => adjust(crop, { quantityDelta: d })}
                  />
                </div>

                <div className="flex items-center justify-between border-t border-ink-100 bg-surface-sunk px-4 py-3">
                  <button
                    type="button"
                    onClick={() => toggle(crop)}
                    disabled={busy}
                    className={cn('text-xs font-bold hover:underline disabled:opacity-50', crop.isActive ? 'text-ink-500' : 'text-brand-600')}
                  >
                    {crop.isActive ? t('harvest.seller.pause') : t('harvest.seller.resume')}
                  </button>
                  <div className="flex items-center gap-1">
                    <Link
                      to={`/seller/edit-harvest/${crop.id}`}
                      aria-label={t('harvest.seller.edit')}
                      className="flex h-8 w-8 items-center justify-center rounded-full text-ink-600 hover:bg-ink-100"
                    >
                      <Pencil className="h-4.5 w-4.5" aria-hidden="true" />
                    </Link>
                    <button
                      type="button"
                      onClick={() => remove(crop)}
                      disabled={busy}
                      aria-label={t('harvest.seller.delete')}
                      className="flex h-8 w-8 items-center justify-center rounded-full text-danger-500 hover:bg-danger-50 disabled:opacity-50"
                    >
                      <Trash2 className="h-4.5 w-4.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
