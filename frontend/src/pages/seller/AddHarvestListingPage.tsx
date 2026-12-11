import { useEffect, useState, type FormEvent } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { CheckCircle2, ImagePlus, X } from 'lucide-react'
import { Button } from '@/components/common/Button'
import { SelectField, TextAreaField, TextField } from '@/components/common/FormField'
import {
  CROP_TYPES,
  HARVEST_GRADES,
  HARVEST_UNITS,
  harvestService,
  type Crop,
  type CropInput,
  type CropType,
  type HarvestGrade,
  type HarvestUnit,
} from '@/services/harvestService'
import { useLanguage } from '@/context/LanguageContext'
import { getApiErrorMessage } from '@/services/api'
import { cropTypeLabel, unitLabel } from '@/utils/harvestLabels'

const MAX_IMAGES = 6

export default function AddHarvestListingPage() {
  const { t } = useLanguage()
  const navigate = useNavigate()
  const { id } = useParams<{ id: string }>()
  const isEdit = Boolean(id)

  const [cropName, setCropName] = useState('')
  const [cropType, setCropType] = useState<CropType>('GRAINS')
  const [variety, setVariety] = useState('')
  const [grade, setGrade] = useState<HarvestGrade | ''>('')
  const [isOrganic, setIsOrganic] = useState(false)
  const [harvestDate, setHarvestDate] = useState('')
  const [price, setPrice] = useState('')
  const [unit, setUnit] = useState<HarvestUnit>('kg')
  const [quantity, setQuantity] = useState('')
  const [minOrder, setMinOrder] = useState('1')
  const [step, setStep] = useState('1')
  const [village, setVillage] = useState('')
  const [district, setDistrict] = useState('')
  const [state, setState] = useState('')
  const [description, setDescription] = useState('')

  const [existingImages, setExistingImages] = useState<Crop['images']>([])
  const [newFiles, setNewFiles] = useState<File[]>([])
  const [loading, setLoading] = useState(isEdit)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [savedName, setSavedName] = useState<string | null>(null)

  useEffect(() => {
    if (!id) return
    harvestService
      .getMine(id)
      .then((c) => {
        setCropName(c.name)
        setCropType(c.cropType)
        setVariety(c.variety ?? '')
        setGrade(c.grade ?? '')
        setIsOrganic(c.isOrganic)
        setHarvestDate(c.harvestDate ? c.harvestDate.slice(0, 10) : '')
        setPrice(String(c.price))
        setUnit(c.unit)
        setQuantity(String(c.quantityAvailable))
        setMinOrder(String(c.minOrderQty))
        setStep(String(c.quantityStep))
        setVillage(c.village ?? '')
        setDistrict(c.district ?? '')
        setState(c.state ?? '')
        setDescription(c.description)
        setExistingImages(c.images)
      })
      .catch((err) => setError(getApiErrorMessage(err, t('harvest.form.errorGeneric'))))
      .finally(() => setLoading(false))
  }, [id, t])

  function pickFiles(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? [])
    setNewFiles((prev) => [...prev, ...files].slice(0, MAX_IMAGES - existingImages.length))
    e.target.value = ''
  }

  async function removeExisting(imageId: string) {
    if (!id) return
    try {
      await harvestService.removeImage(id, imageId)
      setExistingImages((prev) => prev.filter((i) => i.id !== imageId))
    } catch (err) {
      setError(getApiErrorMessage(err, t('harvest.form.errorGeneric')))
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setError('')

    const qty = Number(quantity)
    const min = Number(minOrder)
    if (qty > 0 && min > qty) {
      setError(t('harvest.form.minGreater'))
      return
    }

    const payload: CropInput = {
      cropName: cropName.trim(),
      cropType,
      variety: variety.trim() || undefined,
      grade: grade || undefined,
      description: description.trim() || undefined,
      isOrganic,
      harvestDate: harvestDate || undefined,
      pricePerUnit: Number(price),
      unit,
      quantityAvailable: qty,
      minOrderQty: min,
      quantityStep: Number(step),
      village: village.trim() || undefined,
      district: district.trim() || undefined,
      state: state.trim() || undefined,
    }

    setSaving(true)
    try {
      const crop = id ? await harvestService.update(id, payload) : await harvestService.create(payload)
      if (newFiles.length > 0) {
        try {
          await harvestService.uploadImages(crop.id, newFiles)
        } catch (uploadErr) {
          // New listing without its photos is still usable; let the seller retry via Edit.
          setError(getApiErrorMessage(uploadErr, t('harvest.form.errorGeneric')))
          if (!id) {
            navigate(`/seller/edit-harvest/${crop.id}`, { replace: true })
          }
          return
        }
      }
      setSavedName(crop.name)
    } catch (err) {
      setError(getApiErrorMessage(err, t('harvest.form.errorGeneric')))
    } finally {
      setSaving(false)
    }
  }

  if (savedName) {
    return (
      <div className="mx-auto flex min-h-[60vh] max-w-md flex-col items-center justify-center px-6 text-center">
        <span className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-brand-50 text-brand-600">
          <CheckCircle2 className="h-8 w-8" aria-hidden="true" />
        </span>
        <h1 className="text-xl font-bold text-ink-900">{t('harvest.form.saved')}</h1>
        <p className="mt-1 text-sm text-ink-500">{t('harvest.form.savedDesc', { name: savedName })}</p>
        <Button className="mt-6" onClick={() => navigate('/seller/harvest')}>
          {t('harvest.form.viewMyCrops')}
        </Button>
      </div>
    )
  }

  if (loading) return <p className="py-16 text-center text-sm text-ink-400">{t('common.loading')}</p>

  const slotsLeft = MAX_IMAGES - existingImages.length - newFiles.length

  return (
    <form onSubmit={handleSubmit} className="mx-auto max-w-lg px-4 py-6 md:px-6 md:py-8">
      <h1 className="mb-1 text-xl font-bold text-ink-900">{isEdit ? t('harvest.form.editTitle') : t('harvest.form.addTitle')}</h1>
      <p className="mb-5 text-sm text-ink-500">{t('harvest.form.subtitle')}</p>

      <TextField id="cropName" label={t('harvest.form.cropName')} value={cropName} onChange={(e) => setCropName(e.target.value)} placeholder={t('harvest.form.cropNamePlaceholder')} required minLength={2} />

      <div className="grid grid-cols-2 gap-3">
        <SelectField id="cropType" label={t('harvest.form.cropType')} value={cropType} onChange={(e) => setCropType(e.target.value as CropType)}>
          {CROP_TYPES.map((c) => (
            <option key={c} value={c}>
              {cropTypeLabel(c, t)}
            </option>
          ))}
        </SelectField>
        <SelectField id="grade" label={t('harvest.form.grade')} value={grade} onChange={(e) => setGrade(e.target.value as HarvestGrade | '')}>
          <option value="">{t('harvest.form.noGrade')}</option>
          {HARVEST_GRADES.map((g) => (
            <option key={g} value={g}>
              {t('harvest.grade', { grade: g })}
            </option>
          ))}
        </SelectField>
      </div>

      <TextField id="variety" label={t('harvest.form.variety')} value={variety} onChange={(e) => setVariety(e.target.value)} />

      <div className="grid grid-cols-2 gap-3">
        <TextField id="harvestDate" label={t('harvest.form.harvestDate')} type="date" value={harvestDate} onChange={(e) => setHarvestDate(e.target.value)} />
        <label className="mb-4 flex cursor-pointer items-end gap-2 pb-3 text-sm text-ink-800">
          <input type="checkbox" checked={isOrganic} onChange={(e) => setIsOrganic(e.target.checked)} className="h-4 w-4 accent-brand-600" />
          {t('harvest.form.organic')}
        </label>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <TextField id="price" label={t('harvest.form.price')} type="number" min="0.01" step="0.01" value={price} onChange={(e) => setPrice(e.target.value)} required />
        <SelectField id="unit" label={t('harvest.form.unit')} value={unit} onChange={(e) => setUnit(e.target.value as HarvestUnit)}>
          {HARVEST_UNITS.map((u) => (
            <option key={u} value={u}>
              {unitLabel(u, t)}
            </option>
          ))}
        </SelectField>
      </div>

      <TextField id="quantity" label={t('harvest.form.quantity')} type="number" min="0" step="0.01" value={quantity} onChange={(e) => setQuantity(e.target.value)} required />

      <div className="grid grid-cols-2 gap-3">
        <TextField id="minOrder" label={t('harvest.form.minOrder')} type="number" min="0.01" step="0.01" value={minOrder} onChange={(e) => setMinOrder(e.target.value)} required />
        <TextField id="step" label={t('harvest.form.step')} type="number" min="0.01" step="0.01" value={step} onChange={(e) => setStep(e.target.value)} hint={t('harvest.form.stepHint')} required />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <TextField id="village" label={t('harvest.form.village')} value={village} onChange={(e) => setVillage(e.target.value)} />
        <TextField id="district" label={t('harvest.form.district')} value={district} onChange={(e) => setDistrict(e.target.value)} />
      </div>
      <TextField id="state" label={t('harvest.form.state')} value={state} onChange={(e) => setState(e.target.value)} />

      <TextAreaField id="description" label={t('harvest.form.description')} value={description} onChange={(e) => setDescription(e.target.value)} maxLength={3000} />

      <div className="mb-5">
        <p className="mb-1.5 text-sm font-medium text-ink-800">{t('harvest.form.photos')}</p>
        <div className="flex flex-wrap gap-2">
          {existingImages.map((img) => (
            <div key={img.id} className="relative h-16 w-16 overflow-hidden rounded-xl">
              <img src={img.url} alt="" className="h-full w-full object-cover" />
              <button
                type="button"
                onClick={() => removeExisting(img.id)}
                aria-label={t('harvest.form.remove')}
                className="absolute right-0.5 top-0.5 flex h-5 w-5 items-center justify-center rounded-full bg-black/60 text-white"
              >
                <X className="h-3 w-3" aria-hidden="true" />
              </button>
            </div>
          ))}
          {newFiles.map((file, i) => (
            <div key={`${file.name}-${i}`} className="relative h-16 w-16 overflow-hidden rounded-xl">
              <img src={URL.createObjectURL(file)} alt="" className="h-full w-full object-cover" />
              <button
                type="button"
                onClick={() => setNewFiles((prev) => prev.filter((_, idx) => idx !== i))}
                aria-label={t('harvest.form.remove')}
                className="absolute right-0.5 top-0.5 flex h-5 w-5 items-center justify-center rounded-full bg-black/60 text-white"
              >
                <X className="h-3 w-3" aria-hidden="true" />
              </button>
            </div>
          ))}
          {slotsLeft > 0 && (
            <label className="flex h-16 w-16 cursor-pointer flex-col items-center justify-center gap-0.5 rounded-xl border-2 border-dashed border-ink-200 text-ink-400 hover:border-brand-300">
              <ImagePlus className="h-5 w-5" aria-hidden="true" />
              <span className="text-[9px]">{t('harvest.form.addPhotos')}</span>
              <input type="file" accept="image/*" multiple className="hidden" onChange={pickFiles} />
            </label>
          )}
        </div>
        <p className="mt-1 text-xs text-ink-400">{t('harvest.form.photosHint')}</p>
      </div>

      {error && <p className="mb-3 text-sm font-medium text-danger-500">{error}</p>}
      <Button type="submit" fullWidth loading={saving}>
        {saving ? t('harvest.form.saving') : isEdit ? t('harvest.form.save') : t('harvest.form.create')}
      </Button>
    </form>
  )
}
