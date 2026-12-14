import { useRef, useState } from 'react'
import { AlertTriangle, Camera, CheckCircle2, FlaskConical, RotateCcw, ScanEye, Upload } from 'lucide-react'
import { Button } from '@/components/common/Button'
import { useAi } from '@/context/AiContext'
import { useLanguage, type TranslationKey } from '@/context/LanguageContext'
import { cropAnalysisService, type AdvisoryResult } from '@/services/aiService'
import { getApiErrorMessage } from '@/services/api'
import { formatConfidence, formatCropName } from '@/utils/localize'

type Stage = 'idle' | 'analyzing' | 'success' | 'error'

// value is sent to the AI (English); labelKey is the translated chip label
const FERTILIZER_OPTIONS: { value: string; labelKey: TranslationKey }[] = [
  { value: 'Urea', labelKey: 'diseaseDetection.fert.urea' },
  { value: 'DAP', labelKey: 'diseaseDetection.fert.dap' },
  { value: 'NPK complex', labelKey: 'diseaseDetection.fert.npk' },
  { value: 'MOP (Potash)', labelKey: 'diseaseDetection.fert.mop' },
  { value: 'SSP', labelKey: 'diseaseDetection.fert.ssp' },
  { value: 'Zinc sulphate', labelKey: 'diseaseDetection.fert.zinc' },
  { value: 'Farmyard manure / compost', labelKey: 'diseaseDetection.fert.fym' },
  { value: 'Vermicompost', labelKey: 'diseaseDetection.fert.vermi' },
  { value: 'Bio-fertilizer', labelKey: 'diseaseDetection.fert.bio' },
  { value: 'None used', labelKey: 'diseaseDetection.fert.none' },
]

export default function DiseaseDetectionPage() {
  const { t, language } = useLanguage()
  const [stage, setStage] = useState<Stage>('idle')
  const [imagePreview, setImagePreview] = useState<string | null>(null)
  const [result, setResult] = useState<AdvisoryResult | null>(null)
  const [errorMessage, setErrorMessage] = useState('')
  const [fertilizers, setFertilizers] = useState<string[]>([])
  const [otherFertilizer, setOtherFertilizer] = useState('')
  const fileInputRef = useRef<HTMLInputElement>(null)
  const galleryInputRef = useRef<HTMLInputElement>(null)
  const { refreshHistory } = useAi()

  function toggleFertilizer(value: string) {
    setFertilizers((prev) => {
      if (value === 'None used') return prev.includes(value) ? [] : [value]
      const without = prev.filter((v) => v !== 'None used')
      return without.includes(value) ? without.filter((v) => v !== value) : [...without, value]
    })
  }

  async function handleFile(file: File | undefined) {
    if (!file) return
    const url = URL.createObjectURL(file)
    setImagePreview(url)
    setStage('analyzing')

    try {
      const used = [...fertilizers.filter((f) => f !== 'None used'), ...(otherFertilizer.trim() ? [otherFertilizer.trim()] : [])]
      const res = await cropAnalysisService.diseaseDetection(file, {
        language,
        fertilizersUsed: used.length ? used : fertilizers.includes('None used') ? ['None used'] : undefined,
      })
      setResult(res)
      setStage('success')
      refreshHistory()
    } catch (err) {
      setErrorMessage(getApiErrorMessage(err, "Couldn't analyze this image. Please try again."))
      setStage('error')
    }
  }

  function reset() {
    setStage('idle')
    if (imagePreview) URL.revokeObjectURL(imagePreview)
    setImagePreview(null)
    setResult(null)
    setFertilizers([])
    setOtherFertilizer('')
    if (fileInputRef.current) fileInputRef.current.value = ''
    if (galleryInputRef.current) galleryInputRef.current.value = ''
  }

  return (
    <div className="mx-auto max-w-lg px-4 py-6 md:px-6 md:py-8">
      <h1 className="mb-1 text-xl">{t('diseaseDetection.title')}</h1>
      <p className="mb-5 text-sm text-ink-500">{t('diseaseDetection.subtitle')}</p>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => handleFile(e.target.files?.[0])}
      />
      <input
        ref={galleryInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => handleFile(e.target.files?.[0])}
      />

      {stage === 'idle' && (
        <div className="mb-4 rounded-2xl border border-ink-100 bg-surface p-4">
          <p className="flex items-center gap-1.5 text-sm font-semibold text-ink-900">
            <FlaskConical className="h-4 w-4 text-brand-600" aria-hidden="true" />
            {t('diseaseDetection.fertilizersTitle')}
          </p>
          <p className="mt-0.5 text-xs text-ink-500">{t('diseaseDetection.fertilizersHint')}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {FERTILIZER_OPTIONS.map((opt) => {
              const active = fertilizers.includes(opt.value)
              return (
                <button
                  key={opt.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => toggleFertilizer(opt.value)}
                  className={`rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
                    active ? 'border-brand-600 bg-brand-600 text-white' : 'border-ink-200 bg-surface text-ink-700 hover:border-brand-300'
                  }`}
                >
                  {t(opt.labelKey)}
                </button>
              )
            })}
          </div>
          <input
            type="text"
            value={otherFertilizer}
            onChange={(e) => setOtherFertilizer(e.target.value)}
            maxLength={100}
            placeholder={t('diseaseDetection.fertilizerOther')}
            className="mt-3 w-full rounded-xl border border-ink-200 bg-surface px-3 py-2 text-sm text-ink-900 placeholder:text-ink-400 focus:border-brand-500 focus:outline-none"
          />
        </div>
      )}

      {stage === 'idle' && (
        <div className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-ink-200 py-16 text-center">
          <ScanEye className="mb-3 h-12 w-12 text-ink-300" aria-hidden="true" />
          <p className="mb-5 text-sm text-ink-500">{t('diseaseDetection.noImage')}</p>
          <div className="flex gap-2">
            <Button onClick={() => fileInputRef.current?.click()}>
              <Camera className="h-4 w-4" aria-hidden="true" />
              {t('diseaseDetection.takePhoto')}
            </Button>
            <Button variant="secondary" onClick={() => galleryInputRef.current?.click()}>
              <Upload className="h-4 w-4" aria-hidden="true" />
              {t('diseaseDetection.uploadImage')}
            </Button>
          </div>
        </div>
      )}

      {stage === 'analyzing' && imagePreview && (
        <div className="flex flex-col items-center text-center">
          <img src={imagePreview} alt="Uploaded crop for analysis" className="mb-4 h-56 w-full rounded-2xl object-cover" />
          <span className="h-8 w-8 animate-spin rounded-full border-3 border-brand-200 border-t-brand-600" aria-hidden="true" />
          <p className="mt-3 text-sm font-medium text-ink-700">{t('diseaseDetection.analyzing')}</p>
        </div>
      )}

      {stage === 'error' && (
        <div className="flex flex-col items-center rounded-2xl bg-danger-50 py-12 text-center">
          <AlertTriangle className="mb-3 h-10 w-10 text-danger-500" aria-hidden="true" />
          <p className="px-6 text-sm font-medium text-danger-700">{errorMessage}</p>
          <Button variant="danger" className="mt-4" onClick={reset}>
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            {t('diseaseDetection.retry')}
          </Button>
        </div>
      )}

      {stage === 'success' && imagePreview && result && (
        <div>
          <img src={imagePreview} alt="Analyzed crop" className="mb-4 h-48 w-full rounded-2xl object-cover" />
          <div className="rounded-2xl border border-ink-100 bg-surface p-4">
            <div className="flex items-center justify-between gap-3">
              <p className="text-lg font-bold text-ink-900">
                {result.isHealthy
                  ? t('diseaseDetection.looksHealthy')
                  : (result.diseaseName ? formatCropName(result.diseaseName, language) : t('diseaseDetection.analysisComplete'))}
              </p>
              {result.confidence && (
                <span className="shrink-0 rounded-full bg-brand-50 px-2.5 py-1 text-xs font-semibold text-brand-700 capitalize">
                  {t('diseaseDetection.confidence', { confidence: formatConfidence(result.confidence, language) })}
                </span>
              )}
            </div>

            <p className="mt-2 text-sm text-ink-700">{result.summary}</p>

            {result.recommendations && result.recommendations.length > 0 && (
              <>
                <p className="mt-4 text-xs font-semibold uppercase tracking-wide text-ink-400">{t('diseaseDetection.recommendedAction')}</p>
                <ul className="mt-1.5 space-y-1.5 text-sm text-ink-700">
                  {result.recommendations.map((r) => (
                    <li key={r} className="flex items-start gap-1.5">
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" aria-hidden="true" />
                      {r}
                    </li>
                  ))}
                </ul>
              </>
            )}

            {(result.fertilizerAnalysis || (result.fertilizerAdvice && result.fertilizerAdvice.length > 0)) && (
              <div className="mt-4 rounded-xl bg-brand-50 p-3">
                <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-brand-700">
                  <FlaskConical className="h-3.5 w-3.5" aria-hidden="true" />
                  {t('diseaseDetection.fertilizerAnalysis')}
                </p>
                {result.fertilizerAnalysis?.likelyNutrientIssue && (
                  <p className="mt-1.5 text-sm font-semibold text-ink-900">{result.fertilizerAnalysis.likelyNutrientIssue}</p>
                )}
                {result.fertilizerAnalysis?.assessment && (
                  <p className="mt-1 text-sm text-ink-700">{result.fertilizerAnalysis.assessment}</p>
                )}
                {result.fertilizerAdvice && result.fertilizerAdvice.length > 0 && (
                  <ul className="mt-2 space-y-1.5 text-sm text-ink-700">
                    {result.fertilizerAdvice.map((f) => (
                      <li key={f} className="flex items-start gap-1.5">
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" aria-hidden="true" />
                        {f}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            {result.warnings && result.warnings.length > 0 && (
              <>
                <p className="mt-4 text-xs font-semibold uppercase tracking-wide text-ink-400">{t('diseaseDetection.warnings')}</p>
                <ul className="mt-1.5 space-y-1.5 text-sm text-ink-700">
                  {result.warnings.map((w) => (
                    <li key={w} className="flex items-start gap-1.5">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-gold-600" aria-hidden="true" />
                      {w}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
          <Button variant="secondary" className="mt-4" onClick={reset}>
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            {t('diseaseDetection.analyzeAnother')}
          </Button>
        </div>
      )}
    </div>
  )
}
