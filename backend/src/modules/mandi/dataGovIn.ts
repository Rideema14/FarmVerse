
const REQUEST_TIMEOUT_MS = 12_000;
const MAX_ATTEMPTS = 4;
const RETRY_DELAYS_MS = [1_000, 2_000, 4_000];

export class DataGovInHttpError extends Error {
  constructor(readonly status: number) {
    super(`HTTP ${status}`);
    this.name = 'DataGovInHttpError';
  }
}

export class InvalidDataGovInResponseError extends Error {
  constructor() {
    super('Invalid data.gov.in response');
    this.name = 'InvalidDataGovInResponseError';
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function parseDataGovInRecords(
  payload: unknown,
): Record<string, unknown>[] {
  if (
    !isRecord(payload) ||
    !Array.isArray(payload.records) ||
    !payload.records.every(isRecord)
  ) {
    throw new InvalidDataGovInResponseError();
  }

  return payload.records;
}

function isRetryableNetworkError(error: unknown): boolean {
  const seen = new Set<object>();
  let current = error;

  while (
    typeof current === 'object' &&
    current !== null &&
    !seen.has(current)
  ) {
    seen.add(current);
    const details = current as Record<string, unknown>;
    const code = typeof details.code === 'string' ? details.code : '';

    if (
      details.name === 'TimeoutError' ||
      details.name === 'AbortError' ||
      [
        'ECONNREFUSED',
        'ECONNRESET',
        'ETIMEDOUT',
        'UND_ERR_CONNECT_TIMEOUT',
        'EAI_AGAIN',
        'ENOTFOUND',
      ].includes(code)
    ) {
      return true;
    }

    current = details.cause;
  }

  return false;
}

function isRetryableError(error: unknown): boolean {
  if (error instanceof DataGovInHttpError) {
    return error.status === 429 || error.status >= 500;
  }

  return isRetryableNetworkError(error);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function fetchDataGovInRecords(
  url: string,
): Promise<Record<string, unknown>[]> {
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      const response = await fetch(url, {
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });

      if (!response.ok) {
        throw new DataGovInHttpError(response.status);
      }

      let payload: unknown;

      try {
        payload = await response.json();
      } catch {
        throw new InvalidDataGovInResponseError();
      }

      return parseDataGovInRecords(payload);
    } catch (error) {
      const shouldRetry =
        attempt < MAX_ATTEMPTS && isRetryableError(error);

      if (!shouldRetry) {
        throw error;
      }

      const delay = RETRY_DELAYS_MS[attempt - 1];

      await sleep(delay);
    }
  }

  throw new Error('data.gov.in request failed after all retry attempts');
}

export function describeDataGovInError(error: unknown): string {
  if (error instanceof DataGovInHttpError) {
    if (error.status === 401 || error.status === 403) {
      return `authentication/authorization rejected (HTTP ${error.status})`;
    }

    if (error.status === 429) {
      return 'rate limited by data.gov.in (HTTP 429)';
    }

    return `upstream HTTP error (${error.status})`;
  }

  if (error instanceof InvalidDataGovInResponseError) {
    return 'invalid API response';
  }

  const seen = new Set<object>();
  let current = error;

  while (
    typeof current === 'object' &&
    current !== null &&
    !seen.has(current)
  ) {
    seen.add(current);
    const details = current as Record<string, unknown>;
    const code = typeof details.code === 'string' ? details.code : '';

    if (details.name === 'TimeoutError') {
      return 'request timed out';
    }

    if (code === 'ECONNREFUSED') {
      return 'connection refused (ECONNREFUSED)';
    }

    if (
      code === 'ETIMEDOUT' ||
      code === 'UND_ERR_CONNECT_TIMEOUT'
    ) {
      return 'request timed out';
    }

    if (code === 'ECONNRESET') {
      return 'connection reset (ECONNRESET)';
    }

    if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') {
      return `DNS lookup failed (${code})`;
    }

    current = details.cause;
  }

  return 'request failed';
}