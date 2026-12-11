import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ClipboardList, Wheat } from 'lucide-react'
import { Button } from '@/components/common/Button'
import { useHarvest } from '@/context/HarvestContext'
import { useAuth } from '@/context/AuthContext'
import { useLanguage } from '@/context/LanguageContext'
import { HARVEST_STATUS_LABEL_KEY, HARVEST_VERIFY_ENDPOINT, harvestOrderService, harvestPaymentService, type HarvestOrder } from '@/services/harvestService'
import { paymentService } from '@/services/paymentService'
import { getApiErrorMessage } from '@/services/api'
import { formatDateLabel, formatINR } from '@/utils/format'
import { formatOrderStatus, formatProductName } from '@/utils/localize'
import { formatQty, unitLabel } from '@/utils/harvestLabels'
import { cn } from '@/utils/cn'

const STATUS_STYLES: Record<string, string> = {
  placed: 'bg-ink-100 text-ink-600',
  confirmed: 'bg-sky-50 text-sky-700',
  packed: 'bg-gold-50 text-gold-700',
  shipped: 'bg-brand-50 text-brand-700',
  out_for_delivery: 'bg-brand-50 text-brand-700',
  delivered: 'bg-brand-100 text-brand-800',
  cancelled: 'bg-danger-50 text-danger-600',
  returned: 'bg-danger-50 text-danger-600',
}

export default function HarvestOrdersPage() {
  const { t, language } = useLanguage()
  const { user } = useAuth()
  const { orders, isLoadingOrders, refreshOrders } = useHarvest()
  const [busyId, setBusyId] = useState<string | null>(null)
  const [error, setError] = useState('')

  async function handlePay(order: HarvestOrder) {
    setError('')
    setBusyId(order.id)
    try {
      const { razorpayOrderId, amount } = await harvestPaymentService.create(order.id)
      await paymentService.openCheckout({
        razorpayOrderId,
        amountInRupees: amount,
        name: user?.name ?? '',
        email: user?.email,
        phone: user?.phone,
        description: 'Harvest order payment',
        verifyEndpoint: HARVEST_VERIFY_ENDPOINT,
      })
      await refreshOrders()
    } catch (err) {
      // A dismissed checkout window is not an error worth shouting about.
      const dismissed = err instanceof Error && err.message === 'Payment cancelled.'
      if (!dismissed) setError(getApiErrorMessage(err, t('harvest.orders.couldNotPay')))
    } finally {
      setBusyId(null)
    }
  }

  async function handleCancel(order: HarvestOrder) {
    setError('')
    setBusyId(order.id)
    try {
      await harvestOrderService.cancel(order.id)
      await refreshOrders()
    } catch (err) {
      setError(getApiErrorMessage(err, t('common.errorGeneric')))
    } finally {
      setBusyId(null)
    }
  }

  if (isLoadingOrders && orders.length === 0) {
    return <div className="flex min-h-[60vh] items-center justify-center text-sm text-ink-400">{t('common.loading')}</div>
  }

  if (orders.length === 0) {
    return (
      <div className="mx-auto flex min-h-[60vh] max-w-md flex-col items-center justify-center px-6 text-center">
        <ClipboardList className="mb-3 h-12 w-12 text-ink-300" aria-hidden="true" />
        <h1 className="text-lg">{t('harvest.orders.empty')}</h1>
        <Link to="/harvest" className="mt-5 rounded-full bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-700">
          {t('harvest.orders.browse')}
        </Link>
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-2xl px-4 py-5 md:px-6 md:py-8">
      <h1 className="mb-5 text-xl">{t('harvest.orders.title')}</h1>
      {error && <p className="mb-3 text-sm font-medium text-danger-500">{error}</p>}
      <div className="space-y-3">
        {orders.map((order) => {
          const labelKey = HARVEST_STATUS_LABEL_KEY[order.status]
          const unpaid = order.status === 'PENDING' && order.paymentStatus !== 'PAID'
          return (
            <div key={order.id} className="rounded-2xl border border-ink-100 bg-surface p-4">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-surface-sunk text-gold-700">
                  <Wheat className="h-4.5 w-4.5" aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-semibold text-ink-900">#{order.orderNumber}</p>
                    <span className={cn('rounded-full px-2 py-0.5 text-[11px] font-semibold', STATUS_STYLES[labelKey])}>
                      {formatOrderStatus(labelKey, t)}
                    </span>
                  </div>
                  <p className="text-xs text-ink-400">{formatDateLabel(order.placedAt)}</p>
                </div>
              </div>

              <ul className="mt-3 space-y-1 text-xs text-ink-600">
                {order.lines.map((line) => (
                  <li key={`${line.listingId}-${line.name}`} className="flex justify-between gap-2">
                    <span className="truncate">
                      {formatProductName(line.name, language)} × {formatQty(line.quantity)} {unitLabel(line.unit, t)}
                    </span>
                    <span className="shrink-0 font-medium text-ink-800">{formatINR(line.totalPrice)}</span>
                  </li>
                ))}
              </ul>

              <div className="mt-2 flex items-center justify-between border-t border-ink-100 pt-2 text-sm">
                <span className={cn('text-xs font-medium', unpaid ? 'text-gold-700' : 'text-brand-700')}>
                  {order.status === 'CANCELLED' ? '' : unpaid ? t('harvest.orders.awaitingPayment') : t('harvest.orders.paid')}
                </span>
                <span className="font-bold text-ink-900">{formatINR(order.total)}</span>
              </div>

              {unpaid && (
                <div className="mt-3 flex gap-2">
                  <Button variant="secondary" className="h-9 flex-1 text-xs" onClick={() => handleCancel(order)} disabled={busyId === order.id}>
                    {t('harvest.orders.cancel')}
                  </Button>
                  <Button className="h-9 flex-1 text-xs" onClick={() => handlePay(order)} loading={busyId === order.id}>
                    {t('harvest.orders.payNow')}
                  </Button>
                </div>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
