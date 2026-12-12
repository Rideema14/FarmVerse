import type { Prisma, MandiPrice, MandiPriceSource } from '@prisma/client';
import prisma from '../../config/prisma';
import ApiError from '../../common/utils/ApiError';
import { parsePagination, buildPaginationMeta } from '../../common/utils/pagination';
import { checkAlertsForPrice } from './alert.service';
import logger from '../../common/utils/logger';
import type { PriceEntryInput, PriceQuery, PriceHistoryQuery } from './mandi.validation';
import { matchesMandiMarketName, normalizeMandiPrices } from './price-normalization';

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

import { env } from '../../config/env';

function parseIndianDateProxy(value: string): Date | null {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value.trim());
  if (!match) return null;

  const [, dd, mm, yyyy] = match;
  const day = Number(dd);
  const month = Number(mm);
  const year = Number(yyyy);
  const date = new Date(Date.UTC(year, month - 1, day));

  if (
    Number.isNaN(date.getTime()) ||
    date.getUTCDate() !== day ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCFullYear() !== year
  ) {
    return null;
  }

  return date;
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
 * Returns null when the DB has nothing so the caller can try the live API.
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

  if (env.dataGovIn.apiKey && env.dataGovIn.resourceId) {
    // data.gov.in is slow/flaky (and often blocks cloud IPs). Any failure here
    // must NOT become a 500 for the user G   fall through to the local DB below.
    try {
    let state = query.state;
    let district = query.district;
    let marketName = '';
    let commodityName = '';

    if (query.mandiId) {
      const mandiObj = await prisma.mandi.findUnique({ where: { id: query.mandiId } });
      if (mandiObj) {
        state = mandiObj.state;
        district = mandiObj.district;
        marketName = mandiObj.name;
      }
    }
    if (query.cropId) {
      const cropObj = await prisma.crop.findUnique({ where: { id: query.cropId } });
      if (cropObj) {
        commodityName = cropObj.name;
      }
    }

    const params = new URLSearchParams({
      'api-key': env.dataGovIn.apiKey,
      format: 'json',
      limit: '500', // Fetch a large chunk to find all unique crops
      offset: String(skip),
    });

    // Always sort by newest first
    params.append('sort[Arrival_Date]', 'desc');

    if (state) params.append('filters[State]', state);
    if (district) params.append('filters[District]', district);
    if (commodityName) params.append('filters[Commodity]', commodityName);
    
    if (query.exactDate) {
      // Convert yyyy-mm-dd to dd/MM/yyyy for data.gov.in
      const [year, month, day] = query.exactDate.split('-');
      if (year && month && day) {
        params.append('filters[Arrival_Date]', `${day}/${month}/${year}`);
      }
    }

    const url = `${env.dataGovIn.baseUrl}/${env.dataGovIn.resourceId}?${params.toString()}`;
    const response = await fetch(url, { signal: AbortSignal.timeout(12_000) });

    if (!response.ok) {
      throw new Error(`data.gov.in responded ${response.status}`);
    }

    const data = (await response.json()) as { records?: unknown };
    const records = Array.isArray(data.records)
      ? data.records.filter(
          (record): record is Record<string, unknown> =>
            !!record && typeof record === 'object' && !Array.isArray(record),
        )
      : [];

    // Keep the latest valid price row for each commodity.
    const items = [];
    const seenCommodities = new Set<string>();
    let matchingMarketRecords = 0;

    for (const [index, record] of records.entries()) {
      const market = String(record.Market ?? record.market ?? '').trim();
      if (marketName && !matchesMandiMarketName(market, marketName)) continue;
      if (marketName) matchingMarketRecords += 1;

      const prices = normalizeMandiPrices(record);
      if (!prices) continue;

      const commodity = String(record.Commodity ?? record.commodity ?? '').trim();
      const stateName = String(record.State ?? record.state ?? '').trim();
      const districtName = String(record.District ?? record.district ?? '').trim();
      const arrivalDate = record.Arrival_Date ?? record.arrival_date;
      const priceDate =
        typeof arrivalDate === 'string' ? parseIndianDateProxy(arrivalDate) : null;

      if (
        !commodity ||
        !market ||
        !stateName ||
        !districtName ||
        !priceDate
      ) {
        continue;
      }

      const commodityKey = commodity.toLowerCase();
      if (seenCommodities.has(commodityKey)) continue;
      seenCommodities.add(commodityKey);

      items.push({
        id: `gov-${skip + index}`,
        mandiId: query.mandiId || 'unknown',
        cropId: query.cropId || 'unknown',
        variety: String(record.Variety ?? record.variety ?? 'Other'),
        ...prices,
        priceDate,
        source: 'EXTERNAL_API',
        mandi: {
          id: query.mandiId || 'unknown',
          name: market,
          state: stateName,
          district: districtName,
        },
        crop: {
          id: query.cropId || 'unknown',
          name: commodity,
          unit: 'Quintal',
        },
      });
    }

    if (items.length > 0) {
      // We override totalItems to items.length so pagination stops (since we deduplicated)
      return { items, meta: buildPaginationMeta(1, items.length, items.length) };
    }

    const location = [marketName, district, state].filter(Boolean).join(', ') || 'selected filters';
    if (records.length > 0) {
      logger.warn(
        `Live mandi source had no usable prices for ${location} (records fetched: ${records.length}, matching market: ${matchingMarketRecords}); falling back to local DB.`,
      );
    } else {
      logger.info(`Live mandi source returned no records for ${location}; falling back to local DB.`);
    }
    } catch (err) {
      logger.error('Live mandi price fetch failed, falling back to local DB:', err);
    }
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
