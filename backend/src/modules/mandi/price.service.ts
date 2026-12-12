import type { Prisma, MandiPrice, MandiPriceSource } from '@prisma/client';
import prisma from '../../config/prisma';
import ApiError from '../../common/utils/ApiError';
import { parsePagination, buildPaginationMeta } from '../../common/utils/pagination';
import { checkAlertsForPrice } from './alert.service';
import type { PriceEntryInput, PriceQuery, PriceHistoryQuery } from './mandi.validation';

async function upsertOnePrice(entry: PriceEntryInput, source: MandiPriceSource): Promise<MandiPrice> {
  return prisma.mandiPrice.upsert({
    where: {
      mandiId_cropId_variety_priceDate: {
        mandiId: entry.mandiId,
        cropId: entry.cropId,
        variety: entry.variety || '',
        priceDate: entry.priceDate,
      },
    },
    update: { minPrice: entry.minPrice, maxPrice: entry.maxPrice, modalPrice: entry.modalPrice, source },
    create: { ...entry, source },
  });
}

export async function createPriceEntry(data: PriceEntryInput) {
  const [mandi, crop] = await Promise.all([
    prisma.mandi.findUnique({ where: { id: data.mandiId } }),
    prisma.crop.findUnique({ where: { id: data.cropId } }),
  ]);
  if (!mandi) throw ApiError.badRequest('mandiId does not exist.');
  if (!crop) throw ApiError.badRequest('cropId does not exist.');
  if (
    !Number.isFinite(data.minPrice) ||
    !Number.isFinite(data.maxPrice) ||
    !Number.isFinite(data.modalPrice) ||
    data.minPrice <= 0 ||
    data.maxPrice <= 0 ||
    data.modalPrice <= 0
  ) {
    throw ApiError.badRequest('Prices must be valid positive numbers.');
  }
  if (data.minPrice > data.maxPrice) {
    throw ApiError.badRequest('minPrice cannot be greater than maxPrice.');
  }

  const price = await upsertOnePrice(data, 'ADMIN');
  await checkAlertsForPrice(price);
  return price;
}

export interface BulkImportResult {
  created: number;
  skipped: Array<{ mandiId: string; cropId: string; priceDate: Date; reason: string }>;
}

/** Shared by the admin bulk-upload endpoint and the (optional) external sync job. */
export async function bulkUpsertPriceEntries(entries: PriceEntryInput[], source: MandiPriceSource): Promise<BulkImportResult> {
  const mandiIds = [...new Set(entries.map((e) => e.mandiId))];
  const cropIds = [...new Set(entries.map((e) => e.cropId))];

  const [validMandis, validCrops] = await Promise.all([
    prisma.mandi.findMany({ where: { id: { in: mandiIds } }, select: { id: true } }),
    prisma.crop.findMany({ where: { id: { in: cropIds } }, select: { id: true } }),
  ]);
  const validMandiIds = new Set(validMandis.map((m) => m.id));
  const validCropIds = new Set(validCrops.map((c) => c.id));

  const result: BulkImportResult = { created: 0, skipped: [] };

  for (const entry of entries) {
    if (!validMandiIds.has(entry.mandiId)) {
      result.skipped.push({ mandiId: entry.mandiId, cropId: entry.cropId, priceDate: entry.priceDate, reason: 'mandiId not found' });
      continue;
    }
    if (!validCropIds.has(entry.cropId)) {
      result.skipped.push({ mandiId: entry.mandiId, cropId: entry.cropId, priceDate: entry.priceDate, reason: 'cropId not found' });
      continue;
    }
    if (
      !Number.isFinite(entry.minPrice) ||
      !Number.isFinite(entry.maxPrice) ||
      !Number.isFinite(entry.modalPrice) ||
      entry.minPrice <= 0 ||
      entry.maxPrice <= 0 ||
      entry.modalPrice <= 0 ||
      entry.minPrice > entry.maxPrice
    ) {
      result.skipped.push({
        mandiId: entry.mandiId,
        cropId: entry.cropId,
        priceDate: entry.priceDate,
        reason: 'Invalid price values',
      });
      continue;
    }

    // eslint-disable-next-line no-await-in-loop
    const price = await upsertOnePrice(entry, source);
    result.created += 1;
    // eslint-disable-next-line no-await-in-loop
    await checkAlertsForPrice(price);
  }

  return result;
}

/** Parses yyyy-mm-dd into a UTC date (matches the @db.Date column). */
function parseExactDate(value?: string): Date | null {
  if (!value) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const d = new Date(Date.UTC(year, month - 1, day));

  if (
    Number.isNaN(d.getTime()) ||
    d.getUTCDate() !== day ||
    d.getUTCMonth() !== month - 1 ||
    d.getUTCFullYear() !== year
  ) {
    return null;
  }
  return d;
}

/**
 * Local DB is the source of truth for a selected mandi (the daily cron fills
 * it). Returns the latest price per crop (or every row for an exact date).
 * Returns null when the DB has nothing so the caller can apply the
 * general database query with the remaining filters.
 */
async function listPricesFromDbForMandi(query: PriceQuery) {
  const { page, limit, skip, take } = parsePagination(query);
  const exact = parseExactDate(query.exactDate);

  const where: Prisma.MandiPriceWhereInput = { mandiId: query.mandiId, modalPrice: { gt: 0 } };
  if (query.cropId) where.cropId = query.cropId;
  if (exact) where.priceDate = exact;
  else if (query.fromDate || query.toDate) {
    where.priceDate = {};
    if (query.fromDate) where.priceDate.gte = query.fromDate;
    if (query.toDate) where.priceDate.lte = query.toDate;
  }

  const include = {
    mandi: { select: { id: true, name: true, state: true, district: true } },
    crop: { select: { id: true, name: true, unit: true } },
  } as const;

  if (exact) {
    const [items, totalItems] = await Promise.all([
      prisma.mandiPrice.findMany({ where, include, orderBy: [{ crop: { name: 'asc' } }, { variety: 'asc' }], skip, take }),
      prisma.mandiPrice.count({ where }),
    ]);
    return items.length ? { items, meta: buildPaginationMeta(page, limit, totalItems) } : null;
  }

  // Latest row per crop, newest first.
  const rows = await prisma.mandiPrice.findMany({
    where,
    include,
    distinct: ['cropId'],
    orderBy: { priceDate: 'desc' },
  });
  if (rows.length === 0) return null;
  rows.sort((a, b) => a.crop.name.localeCompare(b.crop.name));
  return { items: rows.slice(skip, skip + take), meta: buildPaginationMeta(page, limit, rows.length) };
}

export async function listPrices(query: PriceQuery) {
  const { page, limit, skip, take } = parsePagination(query);

  if (query.mandiId) {
    const fromDb = await listPricesFromDbForMandi(query);
    if (fromDb) return fromDb;
  }

  const where: Prisma.MandiPriceWhereInput = { modalPrice: { gt: 0 } };
  if (query.mandiId) where.mandiId = query.mandiId;
  if (query.cropId) where.cropId = query.cropId;
  if (query.state || query.district) {
    where.mandi = {};
    if (query.state) where.mandi.state = query.state;
    if (query.district) where.mandi.district = query.district;
  }
  const exactFallback = parseExactDate(query.exactDate);
  if (exactFallback) {
    where.priceDate = exactFallback;
  } else if (query.fromDate || query.toDate) {
    where.priceDate = {};
    if (query.fromDate) where.priceDate.gte = query.fromDate;
    if (query.toDate) where.priceDate.lte = query.toDate;
  }

  const [items, totalItems] = await Promise.all([
    prisma.mandiPrice.findMany({
      where,
      include: {
        mandi: { select: { id: true, name: true, state: true, district: true } },
        crop: { select: { id: true, name: true, unit: true } },
      },
      orderBy: { priceDate: 'desc' },
      skip,
      take,
    }),
    prisma.mandiPrice.count({ where }),
  ]);

  return { items, meta: buildPaginationMeta(page, limit, totalItems) };
}

/** Ordered time series for a crop-mandi pair G   feeds a line/trend chart on the frontend. */
export async function getPriceHistory({ cropId, mandiId, days }: PriceHistoryQuery) {
  const [crop, mandi] = await Promise.all([
    prisma.crop.findUnique({ where: { id: cropId } }),
    prisma.mandi.findUnique({ where: { id: mandiId } }),
  ]);
  if (!crop) throw ApiError.notFound('Crop not found.');
  if (!mandi) throw ApiError.notFound('Mandi not found.');

  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - days);

  const points = await prisma.mandiPrice.findMany({
    where: { cropId, mandiId, modalPrice: { gt: 0 }, priceDate: { gte: cutoff } },
    select: { priceDate: true, minPrice: true, maxPrice: true, modalPrice: true, variety: true },
    orderBy: { priceDate: 'asc' },
  });

  return { crop, mandi, points };
}
