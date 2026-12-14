import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { CheckCircle2, ChevronLeft, Loader2, MapPin, Star, Tractor, User } from 'lucide-react'
import { Button } from '@/components/common/Button'
import { TextField } from '@/components/common/FormField'
import { machineryService, type MachineryListing } from '@/services/machineryService'
import { paymentService } from '@/services/paymentService'
import { getApiErrorMessage } from '@/services/api'
import { useAuth } from '@/context/AuthContext'
import { useMachinery } from '@/context/MachineryContext'
import { useLanguage } from '@/context/LanguageContext'
import { formatINR } from '@/utils/format'
import { formatCategoryName, formatMachineryDescription, formatMachineryName } from '@/utils/localize'

/** Local date (YYYY-MM-DD) + time (HH:mm) -> Date in the user's own timezone. */
function toLocalDate(dateStr: string, timeStr: string): Date {
  return new Date(`${dateStr}T${timeStr}`)
}

function todayString(): string {
  const d = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

function friendlyBookingError(message: string, t: (key: any, params?: Record<string, string | number>) => string): string {
  const m = message.toLowerCase()
  if (m.includes('past')) return t('machineryDetails.errorPastDate')
  if ((m.includes('start') && m.includes('end')) || m.includes('after the start') || m.includes('minimum')) return t('machineryDetails.errorDateOrder')
  if (m.includes('available') || m.includes('unit')) return t('machineryDetails.errorNotEnoughUnits')
  if (m.includes('validation')) return t('machineryDetails.errorValidation')
  return message
}

export default function MachineryDetailsPage() {
  const { slug } = useParams<{ slug: string }>()
  const { user, isAuthenticated } = useAuth()
  const { refresh: refreshBookings } = useMachinery()
  const { t, language } = useLanguage()
  const navigate = useNavigate()

  const [machine, setMachine] = useState<MachineryListing | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [notFound, setNotFound] = useState(false)

  const [date, setDate] = useState('')
  const [fromTime, setFromTime] = useState('09:00')
  const [toTime, setToTime] = useState('17:00')
  const [quantity, setQuantity] = useState(1)
  const [isBooking, setIsBooking] = useState(false)
  const [error, setError] = useState('')
  const [confirmed, setConfirmed] = useState<{ bookingNumber: string; total: number } | null>(null)

  const start = toLocalDate(date || todayString(), fromTime || '00:00')
  const end = toLocalDate(date || todayString(), toTime || '00:00')
  const hours = date ? (end.getTime() - start.getTime()) / 3_600_000 : 0

  useEffect(() => {
    if (!slug) return
    let cancelled = false
    setIsLoading(true)
    setNotFound(false)
    machineryService
      .getBySlug(slug)
      .then((data) => {
        if (!cancelled) setMachine(data)
      })
      .catch(() => {
        if (!cancelled) setNotFound(true)
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [slug])

  if (isLoading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-ink-300" aria-hidden="true" />
      </div>
    )
  }

  if (notFound || !machine) {
    return (
      <div className="mx-auto max-w-md px-6 py-16 text-center">
        <p className="text-sm text-ink-500">{t('machineryDetails.machineNotFound')}</p>
        <Link to="/machinery" className="mt-3 inline-block text-sm font-semibold text-brand-600 hover:underline">
          {t('machineryDetails.backToMachinery')}
        </Link>
      </div>
    )
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (!machine || !date) return
    if (!isAuthenticated) {
      navigate('/login')
      return
    }
    if (!(hours >= 1)) {
      setError(t('machineryDetails.errorMinHours'))
      return
    }
    if (start.getTime() < Date.now()) {
      setError(t('machineryDetails.errorPastDate'))
      return
    }
    setError('')
    setIsBooking(true)
    try {
      const { booking, razorpayOrderId, amount } = await machineryService.createBooking({
        machineryId: machine.id,
        startDate: start.toISOString(),
        endDate: end.toISOString(),
        quantity,
      })

      if (razorpayOrderId && amount) {
        try {
          await paymentService.openCheckout({
            razorpayOrderId,
            amountInRupees: amount,
            name: user?.name ?? '',
            email: user?.email,
            phone: user?.phone,
            description: `Rental — ${formatMachineryName(machine.name, language, machine.translations)}`,
            verifyEndpoint: '/machinery/payments/verify',
          })
        } catch (payErr) {
          setError(getApiErrorMessage(payErr, t('machineryDetails.paymentIncomplete')))
        }
      }

      await refreshBookings()
      setConfirmed({ bookingNumber: booking.bookingNumber, total: booking.totalPrice })
    } catch (err) {
      setError(friendlyBookingError(getApiErrorMessage(err, t('machineryDetails.bookingFailed')), t))
    } finally {
      setIsBooking(false)
    }
  }

  if (confirmed) {
    return (
      <div className="mx-auto flex min-h-[60vh] max-w-md flex-col items-center justify-center px-6 text-center">
        <span className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-brand-50 text-brand-600">
          <CheckCircle2 className="h-8 w-8" aria-hidden="true" />
        </span>
        <h1 className="text-xl">{t('machineryDetails.bookingConfirmed')}</h1>
        <p className="mt-1 text-sm text-ink-500">
          {formatMachineryName(machine.name, language, machine.translations)} — {formatINR(confirmed.total)}
        </p>
        <p className="mt-0.5 text-xs text-ink-400">{t('machineryDetails.bookingNumber', { number: confirmed.bookingNumber })}</p>
        <div className="mt-6 flex gap-2">
          <Button variant="secondary" onClick={() => navigate('/machinery')}>
            {t('machineryDetails.browseMore')}
          </Button>
          <Button onClick={() => navigate('/machinery/bookings')}>{t('machineryDetails.viewMyBookings')}</Button>
        </div>
      </div>
    )
  }

  const total = hours >= 1 ? machine.pricePerHour * hours * Math.max(1, quantity) : 0

  return (
    <div className="mx-auto max-w-lg px-4 py-5 md:px-6 md:py-8">
      <Link to="/machinery" className="mb-4 flex items-center gap-1 text-xs font-semibold text-brand-600 hover:underline">
        <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
        {t('machineryDetails.backToMachinery')}
      </Link>

      <div className="mb-4 flex h-48 items-center justify-center overflow-hidden rounded-2xl bg-soil-50">
        {machine.images[0] ? (
          <img src={machine.images[0]} alt={formatMachineryName(machine.name, language, machine.translations)} className="h-full w-full object-cover" />
        ) : (
          <Tractor className="h-14 w-14 text-soil-400" strokeWidth={1.3} aria-hidden="true" />
        )}
      </div>

      <h1 className="text-xl">{formatMachineryName(machine.name, language, machine.translations)}</h1>
      <div className="mt-1.5 flex flex-wrap gap-3 text-sm text-ink-500">
        <span className="flex items-center gap-1">
          <MapPin className="h-4 w-4" aria-hidden="true" />
          {formatCategoryName({ slug: (machine as unknown as Record<string, unknown>).categorySlug as string ?? '', name: machine.categoryName }, t)}
        </span>
        {machine.ownerName && (
          <span className="flex items-center gap-1">
            <User className="h-4 w-4" aria-hidden="true" />
            {machine.ownerName}
          </span>
        )}
        <span className="flex items-center gap-1">
          <Star className="h-4 w-4 fill-gold-400 text-gold-400" aria-hidden="true" />
          {machine.rating.toFixed(1)} {t('machineryDetails.reviewsCount', { count: machine.reviewCount })}
        </span>
      </div>
      <p className="mt-3 text-2xl font-bold text-ink-900">
        {formatINR(machine.pricePerHour)} <span className="text-sm font-normal text-ink-400">{t('machineryDetails.perHour')}</span>
      </p>
      {machine.description && <p className="mt-3 text-sm leading-relaxed text-ink-600">{formatMachineryDescription(machine.description, language, machine.translations)}</p>}

      {machine.available ? (
        <form onSubmit={handleSubmit} className="mt-6 rounded-2xl border border-ink-100 bg-surface p-4">
          <h2 className="mb-3 text-sm font-semibold text-ink-800">{t('machineryDetails.rentThisMachine')}</h2>
          <TextField id="rental-date" label={t('machineryDetails.whenNeeded')} type="date" min={todayString()} value={date} onChange={(e) => setDate(e.target.value)} required />
          <div className="grid grid-cols-2 gap-3">
            <TextField id="from-time" label={t('machineryDetails.fromTime')} type="time" step={900} value={fromTime} onChange={(e) => setFromTime(e.target.value)} required />
            <TextField id="to-time" label={t('machineryDetails.toTime')} type="time" step={900} value={toTime} onChange={(e) => setToTime(e.target.value)} required />
          </div>
          {date && (
            <p className="mb-3 text-xs text-ink-500">
              {hours >= 1 ? t('machineryDetails.totalHours', { hours: Number.isInteger(hours) ? hours : hours.toFixed(1) }) : t('machineryDetails.errorMinHours')}
            </p>
          )}
          {machine.totalUnits > 1 && (
            <TextField
              id="quantity"
              label={t('machineryDetails.howManyMachines', { count: machine.totalUnits })}
              type="number"
              min={1}
              max={machine.totalUnits}
              value={quantity}
              onChange={(e) => setQuantity(Math.max(1, Math.min(machine.totalUnits, Number(e.target.value) || 1)))}
            />
          )}
          <p className="mb-3 text-sm text-ink-500">
            {t('machineryDetails.youWillPay')} <span className="font-bold text-ink-900">{formatINR(total)}</span>
          </p>
          {error && <p className="mb-3 text-xs font-medium text-danger-500">{error}</p>}
          <Button type="submit" fullWidth loading={isBooking}>
            {isAuthenticated ? t('machineryDetails.bookNow') : t('machineryDetails.loginToBook')}
          </Button>
        </form>
      ) : (
        <p className="mt-6 rounded-2xl bg-danger-50 p-4 text-center text-sm font-medium text-danger-600">
          {t('machineryDetails.notAvailable')}
        </p>
      )}
    </div>
  )
}
