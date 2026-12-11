import { z } from 'zod';
import { ORDER_STATUSES } from '../order/order.validation';

export const harvestCheckoutSchema = z.object({
  addressId: z.string().uuid(),
  notes: z.string().trim().max(500).optional(),
});
export type HarvestCheckoutInput = z.infer<typeof harvestCheckoutSchema>;

export const updateHarvestOrderStatusSchema = z.object({
  status: z.enum(ORDER_STATUSES),
  note: z.string().trim().max(500).optional(),
});
export type UpdateHarvestOrderStatusInput = z.infer<typeof updateHarvestOrderStatusSchema>;

export const listHarvestOrdersQuerySchema = z.object({
  page: z.string().optional(),
  limit: z.string().optional(),
  status: z.enum(ORDER_STATUSES).optional(),
  userId: z.string().uuid().optional(),
  scope: z.enum(['mine', 'selling']).optional(),
});
export type ListHarvestOrdersQuery = z.infer<typeof listHarvestOrdersQuerySchema>;

export const cancelHarvestOrderSchema = z.object({
  reason: z.string().trim().max(500).optional(),
});
export type CancelHarvestOrderInput = z.infer<typeof cancelHarvestOrderSchema>;
