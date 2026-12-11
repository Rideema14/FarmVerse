import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Check, ClipboardList, Leaf, MapPin, Search, ShoppingCart, Wheat } from 'lucide-react'
import { harvestService, CROP_TYPES, type Crop, type CropType } from '@/services/harvestService'
import { useHarvest } from '@/context/HarvestContext'
import { useLanguage } from '@/context/LanguageContext'
import { useToast } from '@/context/ToastContext'
import { getApiErrorMessage } from '@/services/api'
import { formatINR } from '@/utils/format'
import { cn } from '@/utils/cn'
import { cropDisplayName, cropPlace, cropTypeLabel, formatQty, unitLabel } from '@/utils/harvestLabels'

type Sort = 'newest' | 'price_asc' | 'price_desc' | 'popular'

export default function HarvestMarketPage() {
  const { t, language } = useLanguage()
  const { addToCart, itemCount } = useHarvest()
  const { showToast } = useToast()

  const [crops, setCrops] = useState<Crop[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [cropType, setCropType] = useState<CropType | ''>('')
  const [organic, setOrganic] = useState(false)
  const [inStock, setInStock] = useState(true)
  const [sortBy, setSortBy] = useState<Sort>('newest')
  const [justAddedId, setJustAddedId] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)

  useEffect(() => {
    const id = window.setTimeout(() => setDebouncedSearch(search.trim()), 350)
    return () => window.clearTimeout(id)
  }, [search])

  useEffect(() => {
    let cancelled = false
    setIsLoading(true)
    setError('')
    harvestService
      .list({
        sortBy,
        limit: 40,
        search: debouncedSearch || undefined,
        cropType: cropType || undefined,
        organic: organic || undefined,
        inStock: inStock || undefined,
      })
      .then(({ items }) => {
        if (!cancelled) setCrops(items)
      })
      .catch((err) => {
        if (!cancelled) setError(getApiErrorMessage(err, t('harvest.loadError')))
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [debouncedSearch, cropType, organic, inStock, sortBy, t])

  async function handleAdd(crop: Crop) {
    setBusyId(crop.id)
    try {
      await addToCart(crop.id)
      setJustAddedId(crop.id)
      window.setTimeout(() => setJustAddedId((id) => (id === crop.id ? null : id)), 1800)
    } catch (err) {
      showToast(getApiErrorMessage(err, t('common.errorGeneric')), { type: 'error' })
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-5 md:px-6 md:py-8">
      <div className="mb-5 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gold-50 text-gold-700">
            <Wheat className="h-5.5 w-5.5" aria-hidden="true" />
          </span>
          <div>
            <h1 className="text-xl">{t('harvest.title')}</h1>
            <p className="text-xs text-ink-500">{t('harvest.subtitle')}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Link
            to="/harvest/orders"
            aria-label={t('harvest.myOrders')}
            className="flex h-10 w-10 items-center justify-center rounded-full border border-ink-100 bg-surface text-ink-700"
          >
            <ClipboardList className="h-4.5 w-4.5" aria-hidden="true" />
          </Link>
          <Link
            to="/harvest/cart"
            aria-label={t('harvest.cart.title')}
            className="relative flex h-10 w-10 items-center justify-center rounded-full border border-ink-100 bg-surface text-ink-700"
          >
            <ShoppingCart className="h-4.5 w-4.5" aria-hidden="true" />
            {itemCount > 0 && (
              <span className="absolute -right-0.5 -top-0.5 flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-brand-600 px-1 text-[10px] font-bold text-white">
                {itemCount}
              </span>
            )}
          </Link>
        </div>
      </div>

      <div className="relative mb-3">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" aria-hidden="true" />
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t('harvest.searchPlaceholder')}
          className="h-11 w-full rounded-full border border-ink-200 bg-surface pl-10 pr-4 text-sm text-ink-900 placeholder:text-ink-400 focus:border-brand-400"
        />
      </div>

      <div className="-mx-4 mb-3 flex gap-2 overflow-x-auto px-4 pb-1 md:mx-0 md:px-0">
        {(['', ...CROP_TYPES] as (CropType | '')[]).map((type) => (
          <button
            key={type || 'all'}
            type="button"
            onClick={() => setCropType(type)}
            className={cn(
              'shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-semibold',
              cropType === type ? 'border-brand-600 bg-brand-600 text-white' : 'border-ink-200 bg-surface text-ink-700',
            )}
          >
            {type ? cropTypeLabel(type, t) : t('harvest.all')}
          </button>
        ))}
      </div>

      <div className="mb-5 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-ink-700">
        <label className="flex cursor-pointer items-center gap-1.5">
          <input type="checkbox" checked={organic} onChange={(e) => setOrganic(e.target.checked)} className="accent-brand-600" />
          {t('harvest.organicOnly')}
        </label>
        <label className="flex cursor-pointer items-center gap-1.5">
          <input type="checkbox" checked={inStock} onChange={(e) => setInStock(e.target.checked)} className="accent-brand-600" />
          {t('harvest.inStockOnly')}
        </label>
        <label className="ml-auto flex items-center gap-1.5">
          <span className="text-ink-500">{t('harvest.sortLabel')}</span>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as Sort)}
            className="rounded-full border border-ink-200 bg-surface px-2.5 py-1 text-xs font-medium text-ink-800"
          >
            <option value="newest">{t('harvest.sortNewest')}</option>
            <option value="price_asc">{t('harvest.sortPriceLow')}</option>
            <option value="price_desc">{t('harvest.sortPriceHigh')}</option>
            <option value="popular">{t('harvest.sortPopular')}</option>
          </select>
        </label>
      </div>

      {error && <p className="mb-4 text-sm font-medium text-danger-500">{error}</p>}

      {isLoading ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="h-56 animate-pulse rounded-2xl border border-ink-100 bg-surface-sunk" />
          ))}
        </div>
      ) : crops.length === 0 ? (
        <p className="py-16 text-center text-sm text-ink-500">{t('harvest.noCrops')}</p>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {crops.map((crop) => {
            const soldOut = crop.quantityAvailable <= 0 || crop.quantityAvailable < crop.minOrderQty
            const place = cropPlace(crop)
            const unit = unitLabel(crop.unit, t)
            return (
              <div key={crop.id} className="flex flex-col rounded-2xl border border-ink-100 bg-surface p-3">
                <Link to={`/harvest/${crop.slug}`} className="flex-1">
                  <div className="relative mb-2 flex h-28 items-center justify-center overflow-hidden rounded-xl bg-surface-sunk">
                    {crop.images[0] ? (
                      <img src={crop.images[0].url} alt={crop.name} className={cn('h-full w-full object-cover', soldOut && 'grayscale')} loading="lazy" />
                    ) : (
                      <Wheat className="h-9 w-9 text-gold-400" strokeWidth={1.5} aria-hidden="true" />
                    )}
                    {crop.isOrganic && (
                      <span className="absolute left-1.5 top-1.5 flex items-center gap-0.5 rounded-full bg-brand-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                        <Leaf className="h-2.5 w-2.5" aria-hidden="true" />
                        {t('harvest.organic')}
                      </span>
                    )}
                  </div>
                  <p className="line-clamp-1 text-sm font-semibold text-ink-900">{cropDisplayName(crop, language)}</p>
                  <p className="mt-0.5 line-clamp-1 text-[11px] text-ink-500">
                    {cropTypeLabel(crop.cropType, t)}
                    {crop.grade && <> · {t('harvest.grade', { grade: crop.grade })}</>}
                  </p>
                  {place && (
                    <p className="mt-0.5 flex items-center gap-1 text-[11px] text-ink-400">
                      <MapPin className="h-3 w-3 shrink-0" aria-hidden="true" />
                      <span className="line-clamp-1">{place}</span>
                    </p>
                  )}
                  <p className="mt-1.5 text-sm font-bold text-ink-900">
                    {formatINR(crop.price)}{' '}
                    <span className="text-[11px] font-normal text-ink-400">{t('harvest.perUnit', { unit })}</span>
                  </p>
                  <p className={cn('text-[11px]', soldOut ? 'font-semibold text-danger-500' : 'text-ink-500')}>
                    {soldOut ? t('harvest.soldOut') : t('harvest.available', { qty: formatQty(crop.quantityAvailable), unit })}
                  </p>
                </Link>
                <button
                  type="button"
                  onClick={() => handleAdd(crop)}
                  disabled={soldOut || busyId === crop.id}
                  className="mt-2 flex w-full items-center justify-center gap-1 rounded-full bg-brand-50 py-1.5 text-xs font-semibold text-brand-700 hover:bg-brand-100 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {justAddedId === crop.id ? (
                    <>
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      {t('harvest.addedToCart')}
                    </>
                  ) : soldOut ? (
                    t('harvest.soldOut')
                  ) : (
                    t('harvest.addToCart')
                  )}
                </button>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
