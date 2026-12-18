export const PLATFORM_COMMISSION_RATE = 0.2;

export function splitSellerAmount(grossAmount: number): { sellerAmount: number; commissionAmount: number } {
  const commissionAmount = Math.round(grossAmount * PLATFORM_COMMISSION_RATE * 100) / 100;
  return {
    sellerAmount: Math.round((grossAmount - commissionAmount) * 100) / 100,
    commissionAmount,
  };
}
