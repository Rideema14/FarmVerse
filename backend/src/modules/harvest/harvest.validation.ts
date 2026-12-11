import { z } from 'zod';

export const CROP_TYPES = ['GRAINS', 'PULSES', 'VEGETABLES', 'FRUITS', 'OILSEEDS', 'SPICES', 'CASH_CROPS', 'OTHER'] as const;
export const HARVEST_UNITS = ['kg', 'quintal', 'ton', 'dozen', 'piece'] as const;
export const HARVEST_GRADES = ['A', 'B', 'C'] as const;

export const harvestCreateSchema = z.object({
  cropName: z.string().trim().min(2).max(120),
  cropType: z.enum(CROP_TYPES),
  variety: z.string().trim().max(100).optional(),
  grade: z.enum(HARVEST_GRADES).optional(),
  description: z.string().trim().max(3000).optional(),
  isOrganic: z.boolean().default(false),
  harvestDate: z.coerce.date().optional(),
  pricePerUnit: z.coerce.number().positive().max(10_000_000),
  unit: z.enum(HARVEST_UNITS).default('kg'),
  quantityAvailable: z.coerce.number().min(0).max(100_000_000),
  minOrderQty: z.coerce.number().positive().default(1),
  quantityStep: z.coerce.number().positive().default(1),
  village: z.string().trim().max(100).optional(),
  district: z.string().trim().max(100).optional(),
  state: z.string().trim().max(100).optional(),
  latitude: z.coerce.number().min(-90).max(90).optional(),
  longitude: z.coerce.number().min(-180).max(180).optional(),
});
export type HarvestCreateInput = z.infer<typeof harvestCreateSchema>;

export const harvestUpdateSchema = harvestCreateSchema.partial().extend({
  isActive: z.boolean().optional(),
});
export type HarvestUpdateInput = z.infer<typeof harvestUpdateSchema>;

/**
 * The seller's quick "+ / −" controls. Deltas, not absolute values, so two
 * taps in a row (or two devices) never overwrite each other.
 */
export const harvestAdjustSchema = z
  .object({
    quantityDelta: z.coerce.number().min(-100_000_000).max(100_000_000).optional(),
    priceDelta: z.coerce.number().min(-10_000_000).max(10_000_000).optional(),
  })
  .refine((v) => (v.quantityDelta ?? 0) !== 0 || (v.priceDelta ?? 0) !== 0, {
    message: 'Provide a non-zero quantityDelta or priceDelta.',
  });
export type HarvestAdjustInput = z.infer<typeof harvestAdjustSchema>;

export const harvestQuerySchema = z.object({
  page: z.string().optional(),
  limit: z.string().optional(),
  search: z.string().trim().optional(),
  cropType: z.enum(CROP_TYPES).optional(),
  state: z.string().trim().optional(),
  organic: z.enum(['true', 'false']).optional(),
  inStock: z.enum(['true', 'false']).optional(),
  minPrice: z.coerce.number().nonnegative().optional(),
  maxPrice: z.coerce.number().positive().optional(),
  sellerId: z.string().uuid().optional(),
  sortBy: z.enum(['newest', 'price_asc', 'price_desc', 'popular']).default('newest'),
});
export type HarvestQuery = z.infer<typeof harvestQuerySchema>;

export const harvestMineQuerySchema = z.object({
  page: z.string().optional(),
  limit: z.string().optional(),
});
export type HarvestMineQuery = z.infer<typeof harvestMineQuerySchema>;
