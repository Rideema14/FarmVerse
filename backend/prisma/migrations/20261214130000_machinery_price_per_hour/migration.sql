-- Machinery is now priced per HOUR. Existing per-day prices are converted
-- assuming an 8-hour working day (price / 8); sellers can adjust afterwards.
ALTER TABLE "machinery" RENAME COLUMN "pricePerDay" TO "pricePerHour";
UPDATE "machinery" SET "pricePerHour" = ROUND("pricePerHour" / 8, 2);

ALTER TABLE "machinery_bookings" RENAME COLUMN "pricePerDaySnapshot" TO "pricePerHourSnapshot";
UPDATE "machinery_bookings" SET "pricePerHourSnapshot" = ROUND("pricePerHourSnapshot" / 8, 2);
