ALTER TYPE "MachineryBookingStatus" ADD VALUE 'REJECTED';

ALTER TABLE "payments"
  ADD COLUMN "sellerAmount" DECIMAL(12,2),
  ADD COLUMN "commissionAmount" DECIMAL(12,2);

ALTER TABLE "machinery_payments"
  ADD COLUMN "sellerAmount" DECIMAL(12,2),
  ADD COLUMN "commissionAmount" DECIMAL(12,2);

ALTER TABLE "machinery_bookings"
  ADD COLUMN "serviceLocation" TEXT,
  ADD COLUMN "trackingLatitude" DOUBLE PRECISION,
  ADD COLUMN "trackingLongitude" DOUBLE PRECISION,
  ADD COLUMN "trackingUpdatedAt" TIMESTAMP(3);
