import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { CalendarClock, Loader2, MapPin, Tractor } from 'lucide-react'
import { useMachinery } from '@/context/MachineryContext'
import { useLanguage } from '@/context/LanguageContext'
import { formatINR, toIntlLocale } from '@/utils/format'
import { cn } from '@/utils/cn'
import { formatMachineryName } from '@/utils/localize'
import { useAuth } from '@/context/AuthContext'
import { machineryService, type MachineryBooking } from '@/services/machineryService'
import { paymentService } from '@/services/paymentService'
import { getApiErrorMessage } from '@/services/api'

const STATUS_STYLE: Record<string, string> = {
  pending: 'bg-gold-50 text-gold-700',
  confirmed: 'bg-brand-50 text-brand-700',
  active: 'bg-sky-50 text-sky-700',
  completed: 'bg-ink-100 text-ink-700',
  rejected: 'bg-danger-50 text-danger-500',
  cancelled: 'bg-danger-50 text-danger-500',
}

export default function MachineryBookingsPage() {
  const { bookings, isLoading, refresh } = useMachinery()
  const { t, language } = useLanguage()
  const { user } = useAuth()
  const [liveBookings, setLiveBookings] = useState<MachineryBooking[]>(bookings)
  const [busyBookingId, setBusyBookingId] = useState<string | null>(null)
  const [error, setError] = useState('')
  const localeCode = toIntlLocale(language)
  useEffect(() => setLiveBookings(bookings), [bookings])
  useEffect(() => {
    if (bookings.length === 0) return
    const timer = window.setInterval(() => {
      machineryService.listBookings({ limit: 50 }).then(({ items }) => setLiveBookings(items)).catch(() => {
        // A temporary refresh failure should not hide the booking.
      })
    }, 15000)
    return () => window.clearInterval(timer)
  }, [bookings])

  async function handlePay(booking: MachineryBooking) {
    if (!user) return
    setBusyBookingId(booking.id)
    setError('')
    try {
      const payment = await machineryService.createMachineryPayment(booking.id)
      await paymentService.openCheckout({
        razorpayOrderId: payment.razorpayOrderId,
        amountInRupees: payment.amount,
        name: user.name,
        email: user.email,
        phone: user.phone,
        description: `Machinery service — ${booking.machineryName}`,
        verifyEndpoint: '/machinery/payments/verify',
      })
      await refresh()
    } catch (err) {
      setError(getApiErrorMessage(err, t('machineryBookings.paymentFailed')))
    } finally {
      setBusyBookingId(null)
    }
  }

  const statusLabels: Record<string, string> = {
    pending: t('machineryBookings.statusPending'),
    confirmed: t('machineryBookings.statusConfirmed'),
    active: t('machineryBookings.statusActive'),
    completed: t('machineryBookings.statusCompleted'),
    rejected: t('machineryBookings.statusRejected'),
    cancelled: t('machineryBookings.statusCancelled'),
  }

  if (isLoading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-ink-300" aria-hidden="true" />
      </div>
    )
  }

  if (liveBookings.length === 0) {
    return (
      <div className="mx-auto flex min-h-[60vh] max-w-md flex-col items-center justify-center px-6 text-center">
        <CalendarClock className="mb-3 h-12 w-12 text-ink-300" aria-hidden="true" />
        <h1 className="text-lg">{t('machineryBookings.emptyTitle')}</h1>
        <Link to="/machinery" className="mt-5 rounded-full bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-700">
          {t('machineryBookings.findMachines')}
        </Link>
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-2xl px-4 py-5 md:px-6 md:py-8">
      <h1 className="mb-5 text-xl">{t('machineryBookings.title')}</h1>
      {error && <p className="mb-3 text-sm text-danger-500">{error}</p>}
      <div className="space-y-3">
        {liveBookings.map((booking) => (
          <div key={booking.id} className="flex items-start gap-3 rounded-2xl border border-ink-100 bg-surface p-4 hover:shadow-card">
            <span className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-surface-sunk text-brand-600">
              <Tractor className="h-4.5 w-4.5" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <Link to={booking.machinerySlug ? `/machinery/${booking.machinerySlug}` : '/machinery'} className="text-sm font-semibold text-ink-900 hover:underline">
                {formatMachineryName(booking.machineryName, language, booking.machineryTranslations)}
              </Link>
              <p className="mt-0.5 text-xs text-ink-500">
                {new Date(booking.startDate).toLocaleDateString(localeCode)} {new Date(booking.startDate).toLocaleTimeString(localeCode, { hour: '2-digit', minute: '2-digit' })} – {new Date(booking.endDate).toLocaleTimeString(localeCode, { hour: '2-digit', minute: '2-digit' })}
                {booking.quantity > 1 ? ` · ${t('machineryBookings.machinesCount', { count: booking.quantity })}` : ''}
              </p>
              <div className="mt-1.5 flex items-center justify-between text-xs">
                <span className={cn('rounded-full px-2 py-0.5 font-semibold capitalize', STATUS_STYLE[booking.status])}>
                  {statusLabels[booking.status] || booking.status}
                </span>
                <span className="font-semibold text-ink-800">{formatINR(booking.totalPrice)}</span>
              </div>
              <p className="mt-1 text-xs text-ink-500">{booking.serviceLocation}</p>
              {booking.status === 'active' && booking.trackingLatitude != null && booking.trackingLongitude != null && (
                <a
                  href={`https://www.google.com/maps?q=${booking.trackingLatitude},${booking.trackingLongitude}`}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-brand-700 hover:underline"
                >
                  <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                  {t('machineryBookings.trackMachine')}
                  {booking.trackingUpdatedAt ? ` · ${new Date(booking.trackingUpdatedAt).toLocaleTimeString(localeCode, { hour: '2-digit', minute: '2-digit' })}` : ''}
                </a>
              )}
              {booking.status === 'completed' && booking.renterId === user?.id && booking.paymentStatus !== 'PAID' && (
                <button
                  type="button"
                  disabled={busyBookingId === booking.id}
                  onClick={() => handlePay(booking)}
                  className="mt-2 rounded-full bg-brand-600 px-4 py-2 text-xs font-semibold text-white hover:bg-brand-700 disabled:opacity-50"
                >
                  {busyBookingId === booking.id ? t('machineryBookings.processingPayment') : t('machineryBookings.payForService', { amount: formatINR(booking.totalPrice) })}
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
