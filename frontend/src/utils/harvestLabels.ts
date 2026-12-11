import type { TranslationKey } from '@/context/LanguageContext'
import { formatProductName } from '@/utils/localize'
import type { Crop } from '@/services/harvestService'

type T = (key: TranslationKey, params?: Record<string, string | number>) => string

export function cropTypeLabel(type: string, t: T): string {
  return t(`harvest.cropTypes.${type}` as TranslationKey)
}

export function unitLabel(unit: string, t: T): string {
  return t(`harvest.units.${unit}` as TranslationKey)
}

/** 2.50 -> "2.5", 10.00 -> "10" */
export function formatQty(n: number): string {
  return String(Number(n.toFixed(2)))
}

export function cropDisplayName(crop: Pick<Crop, 'name' | 'translations'>, language: string): string {
  return formatProductName(crop.name, language, crop.translations)
}

export function cropPlace(crop: Pick<Crop, 'village' | 'district' | 'state'>): string {
  return [crop.village, crop.district, crop.state].filter(Boolean).join(', ')
}
