-- Hourly machinery rentals: bookings now store full timestamps (date + time).
-- Existing day-based bookings keep meaning: start at 00:00 of startDate,
-- end at 00:00 the day AFTER the old inclusive endDate.
ALTER TABLE "machinery_bookings"
  ALTER COLUMN "startDate" TYPE TIMESTAMP(3) USING "startDate"::timestamp,
  ALTER COLUMN "endDate"   TYPE TIMESTAMP(3) USING ("endDate"::timestamp + INTERVAL '1 day');
