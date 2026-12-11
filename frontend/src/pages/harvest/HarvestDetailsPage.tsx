import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { CheckCircle2, ChevronLeft, Leaf, MapPin, ShoppingCart, Wheat } from 'lucide-react'
import { Button } from '@/components/common/Button'
import { QuantityStepper } from '@/components/harvest/QuantityStepper'
import { harvestService, round2, type Crop } from '@/services/harvestService'
import { useHarvest } from '@/context/HarvestContext'
import { useAuth } from '@/context/AuthContext'
import { useLanguage } from '@/context/LanguageContext'
import { getApiErrorMessage } from '@/services/api'
import { formatINR, formatDateLabel } from '@/utils/format'
import { formatProductDescription } from '@/utils/localize'
import { cropDisplayName, cropPlace, cropTypeLabel, formatQty, unitLabel } from '@/utils/harvestLabels'

export default function HarvestDetailsPage() {
  const { t, language } = useLanguage()
  const { slug } = useParams<{ slug: string }>()
  const { user } = useAuth()
  const { addToCart } = useHarvest()

  const [crop, setCrop] = useState<Crop | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState('')
  const [quantity, setQuantity] = useState(1)
  const [activeImage, setActiveImage] = useState(0)
  const [adding, setAdding] = useState(false)
  const [added, setAdded] = useState(false)
  const [actionError, setActionError] = useState('')

  useEffect(() => {
    if (!slug) return
    let cancelled = false
    setIsLoading(true)
    setError('')
    harvestService
      .getBySlug(slug)
      .then((c) => {
        if (cancelled) return
        setCrop(c)
        setQuantity(c.minOrderQty)
      })
      .catch((err) => {
        if (!cancelled) setError(getApiErrorMessage(err, t('harvest.details.notFound')))
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [slug, t])

  if (isLoading) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-5 md:px-6 md:py-8">
        <div className="h-56 animate-pulse rounded-2xl bg-surface-sunk" />
      </div>
    )
  }

  if (!crop || error) {
    return (
      <div className="mx-auto max-w-md px-6 py-16 text-center">
        <p className="text-sm text-ink-500">{error || t('harvest.details.notFound')}</p>
        <Link to="/harvest" className="mt-3 inline-block text-sm font-semibold text-brand-600 hover:underline">
          {t('harvest.details.back')}
        </Link>
      </div>
    )
  }

  const unit = unitLabel(crop.unit, t)
  const soldOut = crop.quantityAvailable <= 0 || crop.quantityAvailable < crop.minOrderQty
  const isOwn = user?.id === crop.sellerId
  const lineTotal = round2(quantity * crop.price)
  const place = cropPlace(crop)

  async function handleAdd() {
    if (!crop) return
    setActionError('')
    setAdding(true)
    try {
      await addToCart(crop.id, quantity)
      setAdded(true)
      window.setTimeout(() => setAdded(false), 2000)
    } catch (err) {
      setActionError(getApiErrorMessage(err, t('common.errorGeneric')))
    } finally {
      setAdding(false)
    }
  }

  return (
    <div className="mx-auto max-w-2xl px-4 py-5 md:px-6 md:py-8">
      <div className="mb-4 flex items-center justify-between">
        <Link to="/harvest" className="flex items-center gap-1 text-xs font-semibold text-brand-600 hover:underline">
          <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
          {t('harvest.details.back')}
        </Link>
        <Link to="/harvest/cart" aria-label={t('harvest.cart.title')} className="text-ink-600">
          <ShoppingCart className="h-5 w-5" aria-hidden="true" />
        </Link>
      </div>

      <div className="mb-2 flex h-56 items-center justify-center overflow-hidden rounded-2xl bg-surface-sunk">
        {crop.images[activeImage] ? (
          <img src={crop.images[activeImage].url} alt={crop.name} className="h-full w-full object-cover" />
        ) : (
          <Wheat className="h-16 w-16 text-gold-400" strokeWidth={1.3} aria-hidden="true" />
        )}
      </div>
      {crop.images.length > 1 && (
        <div className="mb-3 flex gap-2 overflow-x-auto">
          {crop.images.map((img, i) => (
            <button
              key={img.id}
              type="button"
              onClick={() => setActiveImage(i)}
              className={`h-12 w-12 shrink-0 overflow-hidden rounded-lg border-2 ${i === activeImage ? 'border-brand-500' : 'border-transparent'}`}
            >
              <img src={img.url} alt="" className="h-full w-full object-cover" />
            </button>
          ))}
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <h1 className="text-xl">{cropDisplayName(crop, language)}</h1>
        {crop.isOrganic && (
          <span className="flex items-center gap-0.5 rounded-full bg-brand-50 px-2 py-0.5 text-[11px] font-bold text-brand-700">
            <Leaf className="h-3 w-3" aria-hidden="true" />
            {t('harvest.organic')}
          </span>
        )}
      </div>
      <p className="mt-1 text-xs text-ink-500">
        {cropTypeLabel(crop.cropType, t)}
        {crop.grade && <> · {t('harvest.grade', { grade: crop.grade })}</>}
        {crop.sellerName && <> · {t('harvest.soldBy', { name: crop.sellerName })}</>}
      </p>

      <p className="mt-3 text-2xl font-bold text-ink-900">
        {formatINR(crop.price)} <span className="text-xs font-normal text-ink-400">{t('harvest.perUnit', { unit })}</span>
      </p>
      <p className={`mt-1 text-xs ${soldOut ? 'font-semibold text-danger-500' : 'text-ink-500'}`}>
        {soldOut ? t('harvest.soldOut') : t('harvest.available', { qty: formatQty(crop.quantityAvailable), unit })}
        {!soldOut && <> · {t('harvest.minOrder', { qty: formatQty(crop.minOrderQty), unit })}</>}
      </p>

      <div className="mt-5 grid grid-cols-2 gap-2 text-sm">
        {crop.variety && (
          <div className="rounded-xl bg-surface-sunk px-3 py-2">
            <p className="text-[11px] text-ink-400">{t('harvest.details.variety')}</p>
            <p className="font-medium text-ink-900">{crop.variety}</p>
          </div>
        )}
        {crop.harvestDate && (
          <div className="rounded-xl bg-surface-sunk px-3 py-2">
            <p className="text-[11px] text-ink-400">{t('harvest.details.harvestDate')}</p>
            <p className="font-medium text-ink-900">{formatDateLabel(crop.harvestDate)}</p>
          </div>
        )}
        {place && (
          <div className="col-span-2 rounded-xl bg-surface-sunk px-3 py-2">
            <p className="text-[11px] text-ink-400">{t('harvest.details.location')}</p>
            <p className="flex items-center gap-1 font-medium text-ink-900">
              <MapPin className="h-3.5 w-3.5 text-brand-600" aria-hidden="true" />
              {place}
            </p>
          </div>
        )}
      </div>

      {crop.description && (
        <div className="mt-5">
          <h2 className="mb-1 text-sm font-semibold text-ink-800">{t('harvest.details.description')}</h2>
          <p className="text-sm leading-relaxed text-ink-600">{formatProductDescription(crop.description, language, crop.translations)}</p>
        </div>
      )}

      {!soldOut && !isOwn && (
        <div className="mt-6 rounded-2xl border border-ink-100 bg-surface p-4">
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm font-medium text-ink-800">{t('harvest.details.quantity')}</span>
            <QuantityStepper
              value={quantity}
              min={crop.minOrderQty}
              max={crop.quantityAvailable}
              step={crop.quantityStep}
              unit={unit}
              onChange={setQuantity}
            />
          </div>
          <div className="mt-3 flex items-center justify-between text-sm font-bold text-ink-900">
            <span>{t('harvest.details.total')}</span>
            <span>{formatINR(lineTotal)}</span>
          </div>
          {actionError && <p className="mt-2 text-xs font-medium text-danger-500">{actionError}</p>}
          <Button fullWidth className="mt-3" onClick={handleAdd} loading={adding}>
            {added ? (
              <>
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" /> {t('harvest.addedToCart')}
              </>
            ) : (
              t('harvest.addToCart')
            )}
          </Button>
        </div>
      )}
      {isOwn && <p className="mt-6 rounded-xl bg-surface-sunk px-4 py-3 text-xs text-ink-500">{t('harvest.details.ownListing')}</p>}
    </div>
  )
}
