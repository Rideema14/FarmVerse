import { z } from 'zod';

export const addHarvestItemSchema = z.object({
  listingId: z.string().uuid(),
  // Optional: defaults to the listing's own minimum order quantity.
  quantity: z.coerce.number().positive().max(100_000_000).optional(),
});
export type AddHarvestItemInput = z.infer<typeof addHarvestItemSchema>;

export const updateHarvestItemSchema = z.object({
  quantity: z.coerce.number().positive().max(100_000_000),
});
export type UpdateHarvestItemInput = z.infer<typeof updateHarvestItemSchema>;
