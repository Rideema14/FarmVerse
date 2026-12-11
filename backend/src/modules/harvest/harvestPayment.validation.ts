import { z } from 'zod';

export const createHarvestPaymentSchema = z.object({
  orderId: z.string().uuid(),
});
export type CreateHarvestPaymentInput = z.infer<typeof createHarvestPaymentSchema>;

export const verifyHarvestPaymentSchema = z.object({
  razorpay_order_id: z.string().min(1),
  razorpay_payment_id: z.string().min(1),
  razorpay_signature: z.string().min(1),
});
export type VerifyHarvestPaymentInput = z.infer<typeof verifyHarvestPaymentSchema>;
