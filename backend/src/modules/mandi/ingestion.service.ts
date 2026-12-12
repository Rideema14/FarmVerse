/**
 * Optional sync from data.gov.in's "Variety-wise Daily Market Prices of
 * Commodity" (Agmarknet) dataset. This is a REAL government dataset, but
 * using it requires YOUR OWN free API key from https://data.gov.in (My
 * Account -> API Access) and the current resource ID from that dataset's
 * page — both change over time and neither is something to hardcode here.
 *
 * Until DATA_GOV_IN_API_KEY and DATA_GOV_IN_RESOURCE_ID are both set, this
 * module simply no-ops: mandi prices are entered by admins via the regular
 * CRUD/bulk-upload endpoints instead, which always works with zero setup.
 *
 * Field mapping (State/District/Market/Commodity/Variety/Arrival_Date/
 * Min_Price/Max_Price/Modal_Price, PascalCase) confirmed against a live
 * response with a real API key — not a guess.
 */
import prisma from '../../config/prisma';
import { env } from '../../config/env';
import ApiError from '../../common/utils/ApiError';
import logger from '../../common/utils/logger';
import { bulkUpsertPriceEntries } from './price.service';
import { normalizeMandiPrices } from './price-normalization';
import type { PriceEntryInput } from './mandi.validation';
import { describeDataGovInError, fetchDataGovInRecords } from './dataGovIn';

type DataGovInRecord = Record<string, unknown>;

export function isIngestionConfigured(): boolean {
  return Boolean(env.dataGovIn.apiKey && env.dataGovIn.resourceId);
}

/** Parses the DD/MM/YYYY format this dataset uses — NOT safe to hand to `new Date()` directly. */
function parseIndianDate(value: string): Date | null {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value.trim());
  if (!match) return null;
  const [, dd, mm, yyyy] = match;
  const date = new Date(Date.UTC(Number(yyyy), Number(mm) - 1, Number(dd)));
  return Number.isNaN(date.getTime()) ? null : date;
}

async function findOrCreateMandi(name: string, state: string, district: string): Promise<string> {
  const existing = await prisma.mandi.findUnique({ where: { name_state_district: { name, state, district } } });
  if (existing) return existing.id;
  const created = await prisma.mandi.create({ data: { name, state, district } });
  return created.id;
}

async function findOrCreateCrop(name: string): Promise<string> {
  const existing = await prisma.crop.findUnique({ where: { name } });
  if (existing) return existing.id;
  const created = await prisma.crop.create({ data: { name } });
  return created.id;
}

async function fetchPage(offset: number, limit: number): Promise<DataGovInRecord[]> {
  const params = new URLSearchParams({
    'api-key': env.dataGovIn.apiKey as string,
    format: 'json',
    limit: String(limit),
    offset: String(offset),
  });
  const url = `${env.dataGovIn.baseUrl}/${env.dataGovIn.resourceId}?${params.toString()}`;

  try {
    return await fetchDataGovInRecords(url);
  } catch (error) {
    const reason = describeDataGovInError(error);
    logger.error(`Mandi ingestion request failed: ${reason}.`);
    throw ApiError.serviceUnavailable(`Mandi price sync unavailable: ${reason}.`);
  }
}

export interface SyncResult {
  fetched: number;
  imported: number;
  skippedMalformed: number;
  skippedByImport: number;
}

/**
 * Pulls up to `maxRecords` recent records and upserts them as MandiPrice
 * rows, auto-creating any Mandi/Crop that doesn't already exist by name.
 * Malformed records (unparseable date, non-numeric price) are skipped
 * individually rather than failing the whole sync.
 */
export async function syncFromDataGovIn(maxRecords = 500): Promise<SyncResult> {
  if (!isIngestionConfigured()) {
    throw ApiError.badRequest(
      'Mandi price sync is not configured. Set DATA_GOV_IN_API_KEY and DATA_GOV_IN_RESOURCE_ID to enable it.'
    );
  }

  const pageSize = Math.min(maxRecords, 200);
  const records = await fetchPage(0, pageSize);

  const entries: PriceEntryInput[] = [];
  let skippedMalformed = 0;

  for (const record of records) {
    const state = typeof record.State === 'string' ? record.State : '';
    const district = typeof record.District === 'string' ? record.District : '';
    const market = typeof record.Market === 'string' ? record.Market : '';
    const commodity = typeof record.Commodity === 'string' ? record.Commodity : '';
    const variety = typeof record.Variety === 'string' ? record.Variety : undefined;
    const arrivalDate = typeof record.Arrival_Date === 'string' ? record.Arrival_Date : '';

    if (!state || !district || !market || !commodity || !arrivalDate) {
      skippedMalformed += 1;
      continue;
    }

    const priceDate = parseIndianDate(arrivalDate);
    const prices = normalizeMandiPrices(record);

    if (!priceDate || !prices) {
      skippedMalformed += 1;
      continue;
    }

    try {
      // eslint-disable-next-line no-await-in-loop
      const mandiId = await findOrCreateMandi(market, state, district);
      // eslint-disable-next-line no-await-in-loop
      const cropId = await findOrCreateCrop(commodity);
      entries.push({ mandiId, cropId, variety: variety || undefined, ...prices, priceDate });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      logger.warn(`Skipping data.gov.in record (mandi/crop resolution failed): ${message}`);
      skippedMalformed += 1;
    }
  }

  const importResult = entries.length > 0 ? await bulkUpsertPriceEntries(entries, 'EXTERNAL_API') : { created: 0, skipped: [] };

  return {
    fetched: records.length,
    imported: importResult.created,
    skippedMalformed,
    skippedByImport: importResult.skipped.length,
  };
}
