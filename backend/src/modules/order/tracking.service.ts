
/**
 * Shipment tracking compatibility service.
 *
 * The application uses seller-recorded shipment updates and manual admin
 * verification. This compatibility layer provides AWB helpers and a safe
 * syncTracking() function without automatic third-party tracking.
 */

import { createHmac } from 'node:crypto';
import {
  getCourier,
  getCourierTrackingLink,
  normalizeAwb as normalizeCourierAwb,
  validateAwbFormat,
} from './courier.config';
import prisma from '../../config/prisma';

export const CARRIER_CODES = [
  'DELHIVERY',
  'BLUEDART',
  'DTDC',
  'EKART',
  'XPRESSBEES',
  'FEDEX',
  'DHL',
  'INDIA_POST',
  'OTHER',
] as const;

export type CarrierCode = (typeof CARRIER_CODES)[number];

export function normalizeAwb(awb?: string): string {
  if (typeof awb !== 'string') return '';
  return normalizeCourierAwb(awb);
}

export function isPlausibleAwbFormat(
  carrierCodeOrAwb: string,
  awb?: string,
): boolean {
  // Legacy one-argument usage: validate the general AWB shape.
  if (awb === undefined) {
    return /^[A-Za-z0-9-]{6,40}$/.test(carrierCodeOrAwb);
  }

  const normalized = normalizeAwb(awb);
  if (!normalized) return false;

  return validateAwbFormat(carrierCodeOrAwb, normalized).valid;
}

export function getCarrier(carrierCode: string) {
  return getCourier(carrierCode);
}

export function getTrackingUrl(carrierCode: string, awb: string): string {
  const result = getCourierTrackingLink(carrierCode, normalizeAwb(awb));
  return result.url || '';
}

/**
 * Compatibility entry point for old callers.
 * Does not perform automatic tracking or mutate order status.
 */
export async function syncTracking(orderId: string) {
  return prisma.order.findUnique({
    where: { id: orderId },
    include: { shipment: true },
  });
}

/**
 * Legacy webhook compatibility.
 * Webhooks are not consumed by the current application.
 */
export function verifyTrackingMoreWebhookSignature(input: {
  timeStr?: string;
  signature?: string;
  payload?: string;
}): boolean {
  const secret = process.env.TRACKINGMORE_WEBHOOK_SECRET;

  if (!secret || !input.timeStr || !input.signature) {
    return false;
  }

  const payload = input.payload ?? '';

  const expected = createHmac('sha256', secret)
    .update(`${input.timeStr}${payload}`)
    .digest('hex');

  return timingSafeEqual(expected, input.signature);
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;

  let diff = 0;

  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }

  return diff === 0;
}
