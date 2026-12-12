const PRICE_FIELDS = {
  minPrice: ['Min_Price', 'Min_x0020_Price', 'min_price', 'Min Price', 'minPrice', 'MinPrice'],
  maxPrice: ['Max_Price', 'Max_x0020_Price', 'max_price', 'Max Price', 'maxPrice', 'MaxPrice'],
  modalPrice: ['Modal_Price', 'Modal_x0020_Price', 'modal_price', 'Modal Price', 'modalPrice', 'ModalPrice'],
} as const;

function readPrice(record: Record<string, unknown>, fields: readonly string[]): number | null {
  let foundZero = false;

  for (const field of fields) {
    const value = record[field];
    if (value === undefined || value === null) continue;

    const normalized = String(value).replace(/,/g, '').trim();
    if (!normalized) continue;

    const price = Number(normalized);
    if (!Number.isFinite(price) || price < 0) continue;
    if (price > 0) return price;
    foundZero = true;
  }

  return foundZero ? 0 : null;
}

export interface NormalizedMandiPrices {
  minPrice: number;
  maxPrice: number;
  modalPrice: number;
}

export function normalizeMandiMarketName(name: string): string {
  return name
    .toLowerCase()
    .replace(/\([^)]*\)/g, '')
    .replace(/\b(?:apmc|mandi|market)\b/g, '')
    .replace(/[^a-z0-9]/g, '');
}

export function matchesMandiMarketName(actual: string, requested: string): boolean {
  const actualName = normalizeMandiMarketName(actual);
  return actualName !== '' && actualName === normalizeMandiMarketName(requested);
}

export function normalizeMandiPrices(
  record: Record<string, unknown>,
): NormalizedMandiPrices | null {
  const minPrice = readPrice(record, PRICE_FIELDS.minPrice);
  const maxPrice = readPrice(record, PRICE_FIELDS.maxPrice);
  const modalPrice = readPrice(record, PRICE_FIELDS.modalPrice);

  if (minPrice === null || maxPrice === null || modalPrice === null || modalPrice === 0) {
    return null;
  }

  return { minPrice, maxPrice, modalPrice };
}
