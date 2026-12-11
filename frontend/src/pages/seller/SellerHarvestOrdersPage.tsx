import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronLeft, PackageCheck, User } from 'lucide-react'
import { Button } from '@/components/common/Button'
import {
  HARVEST_NEXT_STATUS,
  HARVEST_STATUS_LABEL_KEY,
  harvestOrderService,
  type HarvestOrder,
} from '@/services/harvestService'
import { useLanguage } from '@/context/LanguageContext'
import { getApiErrorMessage } from '@/services/api'
import { formatDateTimeLabel, formatINR } from '@/utils/format'
import { formatOrderStatus, formatProductName } from '@/utils/localize'
import { formatQty, unitLabel } from '@/utils/harvestLabels'
import { cn } from '@/utils/cn'

const STATUS_STYLES: Record<string, string> = {
  placed: 'bg-ink-100 text-ink-600',
  confirmed: 'bg-sky-50 text-sky-700',
  packed: 'bg-gold-50 text-gold-700',
  shipped: 'bg-brand-50 text-brand-700',
  out_for_delivery: 'bg-amber-100 text-amber-800',
  delivered: 'bg-brand-100 text-brand-800',
  cancelled: 'bg-danger-50 text-danger-600',
  returned: 'bg-danger-50 text-danger-600',
}

export default function SellerHarvestOrdersPage() {
  const { t, language } = useLanguage()
  const [orders, setOrders] = useState<HarvestOrder[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    try {
      const { items } = await harvestOrderService.list({ scope: 'selling', limit: 50 })
      setOrders(items)
    } catch (err) {
      setError(getApiErrorMessage(err, t('common.errorGeneric')))
    } finally {
      setIsLoading(false)
    }
  }, [t])

  useEffect(() => {
    load()
  }, [load])

  async function advance(order: HarvestOrder, next: NonNullable<(typeof HARVEST_NEXT_STATUS)[keyof typeof HARVEST_NEXT_STATUS]>) {
    setError('')
    setBusyId(order.id)
    try {
      await harvestOrderService.updateStatus(order.id, next)
      await load()
    } catch (err) {
      setError(getApiErrorMessage(err, t('harvest.sellerOrders.couldNotUpdate')))
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-5 md:px-6 md:py-8">
      <Link to="/seller/harvest" className="mb-3 flex items-center gap-1 text-xs font-semibold text-brand-600 hover:underline">
        <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
        {t('harvest.seller.title')}
      </Link>
      <h1 className="mb-5 text-xl font-bold text-ink-900">{t('harvest.sellerOrders.title')}</h1>
      {error && <p className="mb-3 text-sm font-medium text-danger-500">{error}</p>}

      {isLoading ? (
        <p className="py-10 text-center text-sm text-ink-400">{t('common.loading')}</p>
      ) : orders.length === 0 ? (
        <div className="flex flex-col items-center py-16 text-center">
          <PackageCheck className="mb-3 h-12 w-12 text-ink-300" aria-hidden="true" />
          <p className="text-sm text-ink-500">{t('harvest.sellerOrders.empty')}</p>
        </div>
      ) : (
        <div className="space-y-3">
          {orders.map((order) => {
            const labelKey = HARVEST_STATUS_LABEL_KEY[order.status]
            const next = HARVEST_NEXT_STATUS[order.status]
            const waitingPayment = order.status === 'PENDING' && order.paymentStatus !== 'PAID'
            const yourTotal = order.lines.reduce((sum, l) => sum + l.totalPrice, 0)
            return (
              <div key={order.id} className="rounded-2xl border border-ink-100 bg-surface p-4">
                <div className="flex items-center justify-between">
                  <p className="text-sm font-semibold text-ink-900">#{order.orderNumber}</p>
                  <span className={cn('rounded-full px-2.5 py-0.5 text-[11px] font-semibold', STATUS_STYLES[labelKey])}>
                    {formatOrderStatus(labelKey, t)}
                  </span>
                </div>
                <p className="mt-1 flex items-center gap-1.5 text-xs text-ink-500">
                  <User className="h-3.5 w-3.5" aria-hidden="true" />
                  {order.buyerName} · {formatDateTimeLabel(order.placedAt)}
                </p>

                <p className="mt-3 text-[11px] font-semibold uppercase tracking-wide text-ink-400">{t('harvest.sellerOrders.yourItems')}</p>
                <ul className="mt-1 space-y-1 text-xs text-ink-700">
                  {order.lines.map((line) => (
                    <li key={`${line.listingId}-${line.name}`} className="flex justify-between gap-2">
                      <span>
                        {formatProductName(line.name, language)} × {formatQty(line.quantity)} {unitLabel(line.unit, t)}
                      </span>
                      <span className="font-medium">{formatINR(line.totalPrice)}</span>
                    </li>
                  ))}
                </ul>
                <p className="mt-1 text-right text-sm font-bold text-ink-900">{formatINR(yourTotal)}</p>

                {order.address && (
                  <p className="mt-2 text-xs text-ink-500">
                    <span className="font-semibold text-ink-700">{t('harvest.sellerOrders.deliverTo')}:</span> {order.address}
                    {order.phone && <> · {order.phone}</>}
                  </p>
                )}

                {waitingPayment && <p className="mt-3 text-xs font-medium text-gold-700">{t('harvest.sellerOrders.awaitingPayment')}</p>}
                {next && (
                  <Button className="mt-3 h-9 w-full text-xs" onClick={() => advance(order, next)} loading={busyId === order.id}>
                    {t('harvest.sellerOrders.markAs', { status: formatOrderStatus(HARVEST_STATUS_LABEL_KEY[next], t) })}
                  </Button>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
