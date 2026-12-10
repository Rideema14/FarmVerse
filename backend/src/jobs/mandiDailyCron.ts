import cron from 'node-cron';
import logger from '../common/utils/logger';
import prisma from '../config/prisma';

const API_KEY = process.env.DATA_GOV_IN_API_KEY;
const RESOURCE_ID = process.env.DATA_GOV_IN_RESOURCE_ID;
const BASE_URL =
  process.env.DATA_GOV_IN_BASE_URL || 'https://api.data.gov.in/resource';

const CHUNK_SIZE = 5000;
const DELAY_MS = 1500;

interface MandiApiRecord {
  State?: string;
  state?: string;
  District?: string;
  district?: string;
  Market?: string;
  market?: string;
  Commodity?: string;
  commodity?: string;
  Variety?: string;
  variety?: string;
  Arrival_Date?: string;
  arrival_date?: string;
  // Resource metadata uses PascalCase names; JSON records may use snake_case.
  Min_Price?: string | number;
  Max_Price?: string | number;
  Modal_Price?: string | number;

  // Compatibility aliases for older/alternate API responses.
  Min_x0020_Price?: string | number;
  Max_x0020_Price?: string | number;
  Modal_x0020_Price?: string | number;
  min_price?: string | number;
  max_price?: string | number;
  modal_price?: string | number;
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getLastThreeIstDateKeys(now = new Date()): Set<string> {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);

  const year = Number(parts.find((p) => p.type === 'year')?.value);
  const month = Number(parts.find((p) => p.type === 'month')?.value);
  const day = Number(parts.find((p) => p.type === 'day')?.value);

  const todayInIst = new Date(Date.UTC(year, month - 1, day));
  return new Set(
    [0, 1, 2].map((daysAgo) => {
      const date = new Date(todayInIst);
      date.setUTCDate(date.getUTCDate() - daysAgo);
      return date.toISOString().slice(0, 10);
    }),
  );
}

function parsePrice(value: string | number | undefined): number | null {
  if (value === undefined || value === null || String(value).trim() === '') {
    return null;
  }

  const number =
    typeof value === 'number'
      ? value
      : Number(String(value).replace(/,/g, '').trim());

  return Number.isFinite(number) && number >= 0 ? number : null;
}

function parseDate(value?: string): Date | null {
  if (!value) return null;

  const clean = value.trim();

  // DD/MM/YYYY
  const parts = clean.split('/');

  if (parts.length === 3) {
    const day = Number(parts[0]);
    const month = Number(parts[1]);
    const year = Number(parts[2]);

    if (
      Number.isInteger(day) &&
      Number.isInteger(month) &&
      Number.isInteger(year)
    ) {
      return new Date(Date.UTC(year, month - 1, day));
    }
  }

  // YYYY-MM-DD fallback
  const iso = new Date(`${clean}T00:00:00.000Z`);

  return Number.isNaN(iso.getTime()) ? null : iso;
}

function getField(
  record: MandiApiRecord,
  ...fields: (keyof MandiApiRecord)[]
) {
  for (const field of fields) {
    const value = record[field];
    if (value !== undefined && value !== null && String(value).trim() !== '') {
      return value;
    }
  }

  return undefined;
}

async function runInBatches<T>(
  items: T[],
  batchSize: number,
  operation: (item: T) => Promise<void>,
): Promise<void> {
  for (let index = 0; index < items.length; index += batchSize) {
    await Promise.all(items.slice(index, index + batchSize).map(operation));
  }
}

function priceKey(
  mandiId: string,
  cropId: string,
  variety: string | null,
  priceDate: Date,
): string {
  return JSON.stringify([
    mandiId,
    cropId,
    variety,
    priceDate.toISOString().slice(0, 10),
  ]);
}

async function processChunk(
  records: MandiApiRecord[],
  cropCache: Map<string, string>,
  mandiCache: Map<string, string>,
  knownPriceKeys: Set<string>,
) {
  const candidates: {
    state: string;
    district: string;
    market: string;
    commodity: string;
    variety: string | null;
    priceDate: Date;
    minPrice: number;
    maxPrice: number;
    modalPrice: number;
  }[] = [];

  let skipped = 0;

  for (const record of records) {
    const stateRaw = getField(record, 'State', 'state');
    const districtRaw = getField(record, 'District', 'district');
    const marketRaw = getField(record, 'Market', 'market');
    const commodityRaw = getField(record, 'Commodity', 'commodity');
    const state =
      stateRaw === undefined ? undefined : String(stateRaw).trim();
    const district =
      districtRaw === undefined ? undefined : String(districtRaw).trim();
    const market =
      marketRaw === undefined ? undefined : String(marketRaw).trim();
    const commodity =
      commodityRaw === undefined ? undefined : String(commodityRaw).trim();

    const varietyRaw = getField(record, 'Variety', 'variety');
    const variety =
      varietyRaw === undefined || varietyRaw === null
        ? null
        : String(varietyRaw).trim() || null;

    const arrivalRaw = getField(record, 'Arrival_Date', 'arrival_date');
    const priceDate = parseDate(
      arrivalRaw === undefined ? undefined : String(arrivalRaw),
    );

    if (
      !state ||
      !district ||
      !market ||
      !commodity ||
      !priceDate
    ) {
      skipped++;
      continue;
    }

    // Keep the metadata names and encoded aliases for alternate response shapes.
    const minRaw = getField(record, 'Min_Price', 'Min_x0020_Price', 'min_price');
    const maxRaw = getField(record, 'Max_Price', 'Max_x0020_Price', 'max_price');
    const modalRaw = getField(
      record,
      'Modal_Price',
      'Modal_x0020_Price',
      'modal_price',
    );

    const minPrice = parsePrice(minRaw);
    const maxPrice = parsePrice(maxRaw);
    const modalPrice = parsePrice(modalRaw);

    // Never silently convert a missing/invalid API price into 0.
    // A zero-price mandi record is not useful market data and previously hid
    // the field-name mismatch by successfully inserting fake zeroes.
    if (
      minPrice === null ||
      maxPrice === null ||
      modalPrice === null ||
      (minPrice === 0 && maxPrice === 0 && modalPrice === 0)
    ) {
      skipped++;
      continue;
    }

    candidates.push({
      state,
      district,
      market,
      commodity,
      variety,
      priceDate,
      minPrice,
      maxPrice,
      modalPrice,
    });
  }

  const pendingCrops = new Map<string, string>();
  const pendingMandis = new Map<
    string,
    { name: string; state: string; district: string }
  >();

  for (const candidate of candidates) {
    const cropKey = candidate.commodity.toLowerCase();
    if (!cropCache.has(cropKey)) pendingCrops.set(cropKey, candidate.commodity);

    const mandiKey = `${candidate.market.toLowerCase()}||${candidate.state.toLowerCase()}||${candidate.district.toLowerCase()}`;
    if (!mandiCache.has(mandiKey)) {
      pendingMandis.set(mandiKey, {
        name: candidate.market,
        state: candidate.state,
        district: candidate.district,
      });
    }
  }

  await runInBatches(
    [...pendingCrops.entries()],
    25,
    async ([cropKey, name]) => {
      const crop = await prisma.crop.upsert({
        where: { name },
        update: {},
        create: { name, unit: 'Quintal' },
        select: { id: true },
      });
      cropCache.set(cropKey, crop.id);
    },
  );

  await runInBatches(
    [...pendingMandis.entries()],
    25,
    async ([mandiKey, mandiData]) => {
      const mandi = await prisma.mandi.upsert({
        where: {
          name_state_district: {
            name: mandiData.name,
            state: mandiData.state,
            district: mandiData.district,
          },
        },
        update: {},
        create: mandiData,
        select: { id: true },
      });
      mandiCache.set(mandiKey, mandi.id);
    },
  );

  const createRows = [];
  for (const candidate of candidates) {
    const cropId = cropCache.get(candidate.commodity.toLowerCase());
    const mandiId = mandiCache.get(
      `${candidate.market.toLowerCase()}||${candidate.state.toLowerCase()}||${candidate.district.toLowerCase()}`,
    );
    if (!cropId || !mandiId) {
      throw new Error('Failed to resolve a crop or mandi while importing prices.');
    }

    const key = priceKey(
      mandiId,
      cropId,
      candidate.variety,
      candidate.priceDate,
    );
    if (knownPriceKeys.has(key)) {
      skipped++;
      continue;
    }

    knownPriceKeys.add(key);
    createRows.push({
      mandiId,
      cropId,
      variety: candidate.variety,
      minPrice: candidate.minPrice,
      maxPrice: candidate.maxPrice,
      modalPrice: candidate.modalPrice,
      priceDate: candidate.priceDate,
      source: 'EXTERNAL_API' as const,
    });
  }

  if (createRows.length === 0) return { inserted: 0, skipped };

  const result = await prisma.mandiPrice.createMany({
    data: createRows,
    skipDuplicates: true,
  });

  skipped += createRows.length - result.count;
  return { inserted: result.count, skipped };
}

export async function syncRecentMandiData(): Promise<void> {
  if (!API_KEY || !RESOURCE_ID) {
    logger.error(
      'Mandi sync skipped: DATA_GOV_IN_API_KEY or DATA_GOV_IN_RESOURCE_ID is missing.',
    );
    return;
  }

  const recentDateKeys = getLastThreeIstDateKeys();

  logger.info(
    `🌾 Starting Mandi sync for the last three IST dates: ${[...recentDateKeys].join(', ')}`,
  );

  let offset = 0;
  let totalInserted = 0;
  let totalSkipped = 0;
  const recentDates = [...recentDateKeys].map(
    (dateKey) => new Date(`${dateKey}T00:00:00.000Z`),
  );
  const existingPrices = await prisma.mandiPrice.findMany({
    where: { priceDate: { in: recentDates } },
    select: { mandiId: true, cropId: true, variety: true, priceDate: true },
  });
  const knownPriceKeys = new Set(
    existingPrices.map((price) =>
      priceKey(price.mandiId, price.cropId, price.variety, price.priceDate),
    ),
  );
  const cropCache = new Map<string, string>();
  const mandiCache = new Map<string, string>();

  while (true) {
    const params = new URLSearchParams({
      'api-key': API_KEY,
      format: 'json',
      limit: String(CHUNK_SIZE),
      offset: String(offset),
    });

    const url = `${BASE_URL}/${RESOURCE_ID}?${params.toString()}`;

    try {
      const response = await fetch(url);

      if (!response.ok) {
        throw new Error(
          `data.gov.in API error: ${response.status} ${response.statusText}`,
        );
      }

      const data = (await response.json()) as {
        records?: MandiApiRecord[];
        total?: number;
      };

      const records = data.records ?? [];

      if (records.length === 0) {
        break;
      }

      logger.info(
        `📦 Mandi API returned ${records.length} records at offset ${offset}`,
      );

      // The resource does not reliably apply date filters, so select the
      // requested dates locally while paging through its records.
      const recentRecords = records.filter((record) => {
        const arrivalRaw = getField(record, 'Arrival_Date', 'arrival_date');
        if (arrivalRaw === undefined) return false;
        const priceDate = parseDate(String(arrivalRaw));
        return (
          priceDate !== null &&
          recentDateKeys.has(priceDate.toISOString().slice(0, 10))
        );
      });

      const result = await processChunk(
        recentRecords,
        cropCache,
        mandiCache,
        knownPriceKeys,
      );

      totalInserted += result.inserted;
      totalSkipped += result.skipped;

      /*
       * Move by the number actually received, not CHUNK_SIZE.
       * This prevents skipping records when the final page is smaller.
       */
      offset += records.length;

      if (records.length < CHUNK_SIZE) {
        break;
      }

      await sleep(DELAY_MS);
    } catch (error) {
      logger.error(
        `❌ Mandi sync failed at offset ${offset}`,
        error,
      );

      throw error;
    }
  }

  logger.info(
    `✅ Mandi sync completed for the last three IST dates. Inserted: ${totalInserted}, skipped: ${totalSkipped}`,
  );
}

/**
 * Start the daily cron.
 *
 * Runs every day at 2:00 AM IST and stores the last three days of
 * Mandi prices in the existing Mandi, Crop and MandiPrice tables.
 */
export function startMandiDailyCron(): void {
  if (!API_KEY || !RESOURCE_ID) {
    logger.error(
      'Mandi cron not started: DATA_GOV_IN_API_KEY or DATA_GOV_IN_RESOURCE_ID is missing.',
    );
    return;
  }

  cron.schedule(
    '0 2 * * *',
    async () => {
      logger.info('⏰ Mandi daily cron triggered');

      try {
        await syncRecentMandiData();
      } catch (error) {
        logger.error('❌ Mandi daily cron failed', error);
      }
    },
    {
      timezone: 'Asia/Kolkata',
    },
  );

  logger.info('⏰ Mandi daily cron scheduled for 2:00 AM IST');
}

