
/**
 * Centralized delivery-platform (courier) configuration.
 *
 * This module is the single source of truth for supported courier codes,
 * AWB validation rules, and official tracking URLs.
 *
 * It does not integrate with third-party tracking APIs or verify delivery
 * status automatically.
 */

export interface CourierConfig {
  code: string;
  name: string;
  minLength: number;
  maxLength: number;
  pattern: RegExp;
  formatHint: string;
  trackingBaseUrl: string;
  supportsDirectLink: boolean;
  buildTrackingUrl: (awb: string) => string;
}

const NUMERIC = /^[0-9]+$/;
const ALPHANUMERIC = /^[A-Z0-9]+$/;
const INDIA_POST_FORMAT = /^[A-Z]{2}[0-9]{9}[A-Z]{2}$/;

export const SUPPORTED_COURIERS: CourierConfig[] = [
  {
    code: 'DELHIVERY',
    name: 'Delhivery',
    minLength: 10,
    maxLength: 15,
    pattern: NUMERIC,
    formatHint: '10–15 digit numeric waybill number',
    trackingBaseUrl: 'https://www.delhivery.com/tracking',
    supportsDirectLink: true,
    buildTrackingUrl: (awb) =>
      `https://www.delhivery.com/tracking?uniqueIdentifier=${encodeURIComponent(awb)}`,
  },
  {
    code: 'BLUEDART',
    name: 'Blue Dart',
    minLength: 8,
    maxLength: 12,
    pattern: NUMERIC,
    formatHint: '8–12 digit numeric airway bill number',
    trackingBaseUrl: 'https://www.bluedart.com/tracking',
    supportsDirectLink: true,
    buildTrackingUrl: (awb) =>
      `https://www.bluedart.com/tracking/${encodeURIComponent(awb)}`,
  },
  {
    code: 'DTDC',
    name: 'DTDC',
    minLength: 8,
    maxLength: 15,
    pattern: ALPHANUMERIC,
    formatHint: '8–15 character alphanumeric consignment number',
    trackingBaseUrl: 'https://www.dtdc.in/tracking.asp',
    supportsDirectLink: true,
    buildTrackingUrl: (awb) =>
      `https://www.dtdc.in/tracking.asp?strCnno=${encodeURIComponent(awb)}`,
  },
  {
    code: 'INDIA_POST',
    name: 'India Post (Speed Post)',
    minLength: 13,
    maxLength: 13,
    pattern: INDIA_POST_FORMAT,
    formatHint:
      '13-character format: 2 letters + 9 digits + 2 letters (e.g. EE123456789IN)',
    trackingBaseUrl:
      'https://www.indiapost.gov.in/_layouts/15/DOP.Portal.Tracking/TrackConsignment.aspx',
    supportsDirectLink: true,
    buildTrackingUrl: (awb) =>
      `https://www.indiapost.gov.in/_layouts/15/DOP.Portal.Tracking/TrackConsignment.aspx?TrackConsignmentID=${encodeURIComponent(awb)}`,
  },
  {
    code: 'XPRESSBEES',
    name: 'XpressBees',
    minLength: 8,
    maxLength: 15,
    pattern: NUMERIC,
    formatHint: '8–15 digit numeric AWB number',
    trackingBaseUrl: 'https://www.xpressbees.com/shipment/tracking',
    supportsDirectLink: true,
    buildTrackingUrl: (awb) =>
      `https://www.xpressbees.com/shipment/tracking?awb=${encodeURIComponent(awb)}`,
  },
  {
    code: 'ECOM_EXPRESS',
    name: 'Ecom Express',
    minLength: 8,
    maxLength: 15,
    pattern: NUMERIC,
    formatHint: '8–15 digit numeric AWB number',
    trackingBaseUrl: 'https://www.ecomexpress.in/tracking/',
    supportsDirectLink: true,
    buildTrackingUrl: (awb) =>
      `https://www.ecomexpress.in/tracking/?awb_field=${encodeURIComponent(awb)}`,
  },
  {
    code: 'EKART',
    name: 'Ekart Logistics',
    minLength: 10,
    maxLength: 16,
    pattern: ALPHANUMERIC,
    formatHint: '10–16 character alphanumeric tracking ID',
    trackingBaseUrl: 'https://ekartlogistics.com/track',
    supportsDirectLink: true,
    buildTrackingUrl: (awb) =>
      `https://ekartlogistics.com/track/${encodeURIComponent(awb)}`,
  },
  {
    code: 'SHADOWFAX',
    name: 'Shadowfax',
    minLength: 6,
    maxLength: 20,
    pattern: ALPHANUMERIC,
    formatHint: '6–20 character alphanumeric tracking ID',
    trackingBaseUrl: 'https://tracker.shadowfax.in/',
    supportsDirectLink: false,
    buildTrackingUrl: () => 'https://tracker.shadowfax.in/',
  },
  {
    code: 'PROFESSIONAL',
    name: 'Professional Couriers',
    minLength: 8,
    maxLength: 15,
    pattern: NUMERIC,
    formatHint: '8–15 digit numeric docket number',
    trackingBaseUrl: 'https://www.tpcindia.com/track.aspx',
    supportsDirectLink: true,
    buildTrackingUrl: (awb) =>
      `https://www.tpcindia.com/track.aspx?id=${encodeURIComponent(awb)}`,
  },
  {
    code: 'FEDEX',
    name: 'FedEx',
    minLength: 8,
    maxLength: 40,
    pattern: ALPHANUMERIC,
    formatHint: '8–40 character alphanumeric tracking number',
    trackingBaseUrl: 'https://www.fedex.com/fedextrack/',
    supportsDirectLink: false,
    buildTrackingUrl: () => 'https://www.fedex.com/fedextrack/',
  },
  {
    code: 'DHL',
    name: 'DHL',
    minLength: 8,
    maxLength: 40,
    pattern: ALPHANUMERIC,
    formatHint: '8–40 character alphanumeric tracking number',
    trackingBaseUrl:
      'https://www.dhl.com/global-en/home/tracking.html',
    supportsDirectLink: false,
    buildTrackingUrl: () =>
      'https://www.dhl.com/global-en/home/tracking.html',
  },
  {
    code: 'OTHER',
    name: 'Other',
    minLength: 4,
    maxLength: 40,
    pattern: /^[A-Z0-9-]+$/,
    formatHint: '4–40 characters, letters/numbers/hyphens only',
    trackingBaseUrl: '',
    supportsDirectLink: false,
    buildTrackingUrl: () => '',
  },
];

export const COURIER_CODES = [
  'DELHIVERY',
  'BLUEDART',
  'DTDC',
  'INDIA_POST',
  'XPRESSBEES',
  'ECOM_EXPRESS',
  'EKART',
  'SHADOWFAX',
  'PROFESSIONAL',
  'FEDEX',
  'DHL',
  'OTHER',
] as const;

export type CourierCode = (typeof COURIER_CODES)[number];

export function getCourier(code: string): CourierConfig | undefined {
  return SUPPORTED_COURIERS.find((courier) => courier.code === code);
}

/**
 * Trims, uppercases, and removes internal whitespace.
 */
export function normalizeAwb(raw: string): string {
  return raw.trim().toUpperCase().replace(/\s+/g, '');
}

export interface AwbValidationResult {
  valid: boolean;
  reason?: string;
}

/**
 * Validates AWB format using the selected courier's configuration.
 */
export function validateAwbFormat(
  courierCode: string,
  normalizedAwb: string,
): AwbValidationResult {
  const courier = getCourier(courierCode);

  if (!courier) {
    return {
      valid: false,
      reason: 'Unknown courier selected.',
    };
  }

  if (!normalizedAwb) {
    return {
      valid: false,
      reason: 'AWB / tracking number cannot be empty.',
    };
  }

  if (
    normalizedAwb.length < courier.minLength ||
    normalizedAwb.length > courier.maxLength
  ) {
    return {
      valid: false,
      reason: `${courier.name} AWB numbers must be ${courier.formatHint}.`,
    };
  }

  if (!courier.pattern.test(normalizedAwb)) {
    return {
      valid: false,
      reason: `That doesn't look like a valid ${courier.name} AWB — expected ${courier.formatHint}.`,
    };
  }

  return { valid: true };
}

/**
 * Builds the official courier tracking destination.
 */
export function getCourierTrackingLink(
  courierCode: string,
  awb: string,
): { url: string; isDirect: boolean } {
  const courier = getCourier(courierCode);

  if (!courier || !courier.trackingBaseUrl) {
    return { url: '', isDirect: false };
  }

  if (courier.supportsDirectLink) {
    return {
      url: courier.buildTrackingUrl(awb),
      isDirect: true,
    };
  }

  return {
    url: courier.trackingBaseUrl,
    isDirect: false,
  };
}

export const PUBLIC_COURIER_LIST = SUPPORTED_COURIERS.map((courier) => ({
  code: courier.code,
  name: courier.name,
}));
