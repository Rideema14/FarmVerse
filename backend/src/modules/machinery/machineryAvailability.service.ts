/**
 * Availability for a machinery listing is NOT a stored counter — it's
 * computed per time-range by summing the quantity of existing bookings that
 * conflict with the requested range, then subtracting from totalUnits.
 *
 * "Conflict" accounts for the mandatory buffer period after each booking
 * (recovery time before the same units can go out again). Widening the
 * requested range by the buffer on both sides and doing a standard interval
 * overlap test against each existing booking's raw [startDate, endDate]
 * gives the correct symmetric result regardless of which booking comes
 * first chronologically:
 *
 *   conflict  ⟺  requestedStart <= existingEnd + buffer
 *             AND existingStart <= requestedEnd + buffer
 *
 * Rearranged into a WHERE clause on the existing rows:
 *   existingEnd   >= requestedStart - buffer
 *   existingStart <= requestedEnd + buffer
 *
 * Times are full timestamps and the buffer is in HOURS (stored in the
 * legacy `bufferDays` column). Example: a booking ending 14:00 with a 1-hour
 * buffer blocks the unit until 15:00, so a new booking may start at 15:00.
 */
import type { Prisma, MachineryBookingStatus } from '@prisma/client';
import prisma from '../../config/prisma';
import ApiError from '../../common/utils/ApiError';

// Every status except CANCELLED still occupies the unit for its date range —
// a booking that already happened (COMPLETED) is history, not a live hold,
// but its dates are almost always in the past anyway, so including it here
// costs nothing and stays correct for the rare backdated-record case.
const BLOCKING_STATUSES: MachineryBookingStatus[] = ['PENDING', 'CONFIRMED', 'ACTIVE', 'COMPLETED'];

const MS_PER_HOUR = 60 * 60 * 1000;

export function addHours(date: Date, hours: number): Date {
  return new Date(date.getTime() + hours * MS_PER_HOUR);
}

export function countRentalHours(startDate: Date, endDate: Date): number {
  return (endDate.getTime() - startDate.getTime()) / MS_PER_HOUR;
}

/** Price for ONE unit over the given hours at the listing's hourly rate. */
export function priceForHours(pricePerHour: number, hours: number): number {
  return pricePerHour * hours;
}

type PrismaOrTx = typeof prisma | Prisma.TransactionClient;

/**
 * Sum of quantities from bookings that conflict with [startDate, endDate]
 * given this listing's buffer. Pass a transaction client during booking
 * creation so the read participates in that transaction's isolation level.
 */
export async function getConflictingQuantity(
  client: PrismaOrTx,
  machineryId: string,
  startDate: Date,
  endDate: Date,
  bufferHours: number,
  excludeBookingId?: string
): Promise<number> {
  const where: Prisma.MachineryBookingWhereInput = {
    machineryId,
    status: { in: BLOCKING_STATUSES },
    endDate: { gte: addHours(startDate, -bufferHours) },
    startDate: { lte: addHours(endDate, bufferHours) },
  };
  if (excludeBookingId) where.id = { not: excludeBookingId };

  const result = await client.machineryBooking.aggregate({ where, _sum: { quantity: true } });
  return result._sum.quantity ?? 0;
}

export interface AvailabilityResult {
  totalUnits: number;
  bookedQuantity: number;
  availableQuantity: number;
}

export async function checkAvailability(
  client: PrismaOrTx,
  machineryId: string,
  totalUnits: number,
  bufferHours: number,
  startDate: Date,
  endDate: Date,
  excludeBookingId?: string
): Promise<AvailabilityResult> {
  const bookedQuantity = await getConflictingQuantity(client, machineryId, startDate, endDate, bufferHours, excludeBookingId);
  return { totalUnits, bookedQuantity, availableQuantity: totalUnits - bookedQuantity };
}

/** Throws if fewer than `quantity` units are free for the range. Used inside the booking-creation transaction. */
export async function assertAvailable(
  client: PrismaOrTx,
  machineryId: string,
  totalUnits: number,
  bufferHours: number,
  startDate: Date,
  endDate: Date,
  quantity: number,
  excludeBookingId?: string
): Promise<void> {
  const { availableQuantity } = await checkAvailability(client, machineryId, totalUnits, bufferHours, startDate, endDate, excludeBookingId);
  if (availableQuantity < quantity) {
    throw ApiError.conflict(
      availableQuantity <= 0
        ? 'No machines are free for those dates. Please try different dates.'
        : `Only ${availableQuantity} machine(s) free for those dates. Please reduce the amount or pick different dates.`
    );
  }
}
