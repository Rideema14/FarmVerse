import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { AlertTriangle, CheckCircle2, MapPin, ShoppingCart, Trash2, Wheat } from 'lucide-react'
import { Button } from '@/components/common/Button'
import { QuantityStepper } from '@/components/harvest/QuantityStepper'
import { useHarvest } from '@/context/HarvestContext'
import { useAuth } from '@/context/AuthContext'
import { useLanguage } from '@/context/LanguageContext'
import { harvestOrderService, HARVEST_VERIFY_ENDPOINT } from '@/services/harvestService'
import { paymentService } from '@/services/paymentService'
import { getApiErrorMessage } from '@/services/api'
import { formatINR } from '@/utils/format'
import { cn } from '@/utils/cn'
import { formatProductName } from '@/utils/localize'
import { unitLabel } from '@/utils/harvestLabels'

export default function HarvestCartPage() {
  const { t, language } = useLanguage()
  const { lines, setQuantity, removeFromCart, subtotal, shippingFee, total, refresh, refreshOrders } = useHarvest()
  const { user } = useAuth()
  const navigate = useNavigate()

  const [addressId, setAddressId] = useState(user?.addresses.find((a) => a.isDefault)?.id ?? user?.addresses[0]?.id ?? '')
  const [placing, setPlacing] = useState(false)
  const [busyItemId, setBusyItemId] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [placed, setPlaced] = useState<{ orderNumber: string; paid: boolean } | null>(null)

  const hasUnavailable = lines.some((l) => !l.isAvailable)

  async function changeQuantity(itemId: string, quantity: number) {
    setError('')
    setBusyItemId(itemId)
    try {
      await setQuantity(itemId, quantity)
    } catch (err) {
      setError(getApiErrorMessage(err, t('common.errorGeneric')))
      await refresh().catch(() => {})
    } finally {
      setBusyItemId(null)
    }
  }

  async function handleRemove(itemId: string) {
    setBusyItemId(itemId)
    try {
      await removeFromCart(itemId)
    } catch (err) {
      setError(getApiErrorMessage(err, t('common.errorGeneric')))
    } finally {
      setBusyItemId(null)
    }
  }

  async function handlePlaceOrder() {
    if (!addressId) return
    setError('')
    setPlacing(true)
    try {
      const { order, razorpayOrderId, amount } = await harvestOrderService.checkout(addressId)

      let paid = false
      if (razorpayOrderId && amount) {
        try {
          await paymentService.openCheckout({
            razorpayOrderId,
            amountInRupees: amount,
            name: user?.name ?? '',
            email: user?.email,
            phone: user?.phone,
            description: 'Harvest order payment',
            verifyEndpoint: HARVEST_VERIFY_ENDPOINT,
          })
          paid = true
        } catch {
          // Order exists (stock reserved) — buyer can retry from My crop orders.
        }
      }

      await refresh()
      await refreshOrders()
      setPlaced({ orderNumber: order.orderNumber, paid })
    } catch (err) {
      setError(getApiErrorMessage(err, t('common.errorGeneric')))
      await refresh().catch(() => {})
    } finally {
      setPlacing(false)
    }
  }

  if (placed) {
    return (
      <div className="mx-auto flex min-h-[60vh] max-w-md flex-col items-center justify-center px-6 text-center">
        <span
          className={cn(
            'mb-4 flex h-16 w-16 items-center justify-center rounded-2xl',
            placed.paid ? 'bg-brand-50 text-brand-600' : 'bg-gold-50 text-gold-700',
          )}
        >
          {placed.paid ? <CheckCircle2 className="h-8 w-8" aria-hidden="true" /> : <AlertTriangle className="h-8 w-8" aria-hidden="true" />}
        </span>
        <h1 className="text-xl">{t('harvest.cart.orderPlaced')}</h1>
        <p className="mt-1 text-sm text-ink-500">{t('harvest.cart.orderNumber', { id: placed.orderNumber })}</p>
        <p className="mt-2 text-sm text-ink-600">{placed.paid ? t('harvest.cart.orderPaid') : t('harvest.cart.paymentPending')}</p>
        <div className="mt-6 flex gap-2">
          <Button variant="secondary" onClick={() => navigate('/harvest')}>
            {t('harvest.cart.continueShopping')}
          </Button>
          <Button onClick={() => navigate('/harvest/orders')}>{t('harvest.cart.viewOrders')}</Button>
        </div>
      </div>
    )
  }

  if (lines.length === 0) {
    return (
      <div className="mx-auto flex min-h-[60vh] max-w-md flex-col items-center justify-center px-6 text-center">
        <ShoppingCart className="mb-3 h-12 w-12 text-ink-300" aria-hidden="true" />
        <h1 className="text-lg">{t('harvest.cart.empty')}</h1>
        <Link to="/harvest" className="mt-5 rounded-full bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-700">
          {t('harvest.cart.browse')}
        </Link>
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-2xl px-4 py-5 md:px-6 md:py-8">
      <h1 className="mb-1 text-xl">{t('harvest.cart.title')}</h1>
      <p className="mb-5 text-sm text-ink-500">{t('harvest.cart.subtitle')}</p>

      <div className="space-y-3">
        {lines.map((line) => {
          const unit = unitLabel(line.crop.unit, t)
          const busy = busyItemId === line.itemId
          return (
            <div key={line.itemId} className={cn('rounded-2xl border bg-surface p-3', line.isAvailable ? 'border-ink-100' : 'border-danger-200')}>
              <div className="flex gap-3">
                <Link
                  to={`/harvest/${line.crop.slug}`}
                  className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-surface-sunk"
                >
                  {line.crop.imageUrl ? (
                    <img src={line.crop.imageUrl} alt={line.crop.name} className="h-full w-full object-cover" />
                  ) : (
                    <Wheat className="h-5 w-5 text-gold-400" aria-hidden="true" />
                  )}
                </Link>
                <div className="min-w-0 flex-1">
                  <p className="line-clamp-1 text-sm font-medium text-ink-900">{formatProductName(line.crop.name, language)}</p>
                  <p className="mt-0.5 text-xs text-ink-500">
                    {formatINR(line.unitPrice)} {t('harvest.perUnit', { unit })}
                  </p>
                </div>
                <p className="text-sm font-bold text-ink-900">{formatINR(line.lineTotal)}</p>
              </div>

              <div className="mt-3 flex items-center justify-between">
                <QuantityStepper
                  size="sm"
                  value={line.quantity}
                  min={line.crop.minOrderQty}
                  max={Math.max(line.crop.quantityAvailable, line.crop.minOrderQty)}
                  step={line.crop.quantityStep}
                  unit={unit}
                  disabled={busy || placing}
                  onChange={(q) => changeQuantity(line.itemId, q)}
                  ariaLabel={line.crop.name}
                />
                <button
                  type="button"
                  onClick={() => handleRemove(line.itemId)}
                  disabled={busy || placing}
                  className="flex items-center gap-1 text-xs font-medium text-danger-500 disabled:opacity-50"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  {t('harvest.cart.remove')}
                </button>
              </div>
              {!line.isAvailable && (
                <p className="mt-2 flex items-center gap-1 text-xs font-medium text-danger-500">
                  <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                  {t('harvest.cart.unavailable')}
                </p>
              )}
            </div>
          )
        })}
      </div>

      <div className="mt-5">
        <h2 className="mb-2 text-sm font-semibold text-ink-800">{t('harvest.cart.deliverTo')}</h2>
        {user?.addresses.length === 0 ? (
          <p className="text-xs text-ink-500">
            {t('harvest.cart.noAddress')}{' '}
            <Link to="/profile" className="font-semibold text-brand-600 hover:underline">
              {t('harvest.cart.addOne')}
            </Link>{' '}
            {t('harvest.cart.beforeCheckout')}
          </p>
        ) : (
          <div className="space-y-2">
            {user?.addresses.map((addr) => (
              <button
                key={addr.id}
                type="button"
                onClick={() => setAddressId(addr.id)}
                className={cn(
                  'flex w-full items-start gap-3 rounded-2xl border p-3 text-left',
                  addressId === addr.id ? 'border-brand-500 bg-brand-50' : 'border-ink-100',
                )}
              >
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" aria-hidden="true" />
                <div>
                  <p className="text-sm font-medium text-ink-900">{addr.label}</p>
                  <p className="text-xs text-ink-500">
                    {addr.line1}, {addr.city}, {addr.state} – {addr.pincode}
                  </p>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="mt-5 rounded-2xl border border-ink-100 bg-surface p-4">
        <div className="flex justify-between text-sm text-ink-600">
          <span>{t('harvest.cart.subtotal')}</span>
          <span>{formatINR(subtotal)}</span>
        </div>
        <div className="mt-1 flex justify-between text-sm text-ink-600">
          <span>{t('harvest.cart.delivery')}</span>
          <span>{shippingFee === 0 ? t('harvest.cart.free') : formatINR(shippingFee)}</span>
        </div>
        <div className="mt-2 flex justify-between border-t border-ink-100 pt-2 text-sm font-bold text-ink-900">
          <span>{t('harvest.cart.total')}</span>
          <span>{formatINR(total)}</span>
        </div>
        {error && <p className="mt-2 text-xs font-medium text-danger-500">{error}</p>}
        <Button fullWidth className="mt-3" onClick={handlePlaceOrder} loading={placing} disabled={!addressId || hasUnavailable}>
          {t('harvest.cart.payNow', { amount: formatINR(total) })}
        </Button>
      </div>
    </div>
  )
}
