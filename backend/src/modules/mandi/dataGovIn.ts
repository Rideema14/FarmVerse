const REQUEST_TIMEOUT_MS = 12_000;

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

export function parseDataGovInRecords(payload: unknown): Record<string, unknown>[] {
  if (!isRecord(payload) || !Array.isArray(payload.records) || !payload.records.every(isRecord)) {
    throw new InvalidDataGovInResponseError();
  }
  return payload.records;
}

export async function fetchDataGovInRecords(url: string): Promise<Record<string, unknown>[]> {
  const response = await fetch(url, { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
  if (!response.ok) throw new DataGovInHttpError(response.status);

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new InvalidDataGovInResponseError();
  }

  return parseDataGovInRecords(payload);
}

export function describeDataGovInError(error: unknown): string {
  if (error instanceof DataGovInHttpError) {
    if (error.status === 401 || error.status === 403) {
      return `authentication/authorization rejected (HTTP ${error.status})`;
    }
    return `upstream HTTP error (${error.status})`;
  }
  if (error instanceof InvalidDataGovInResponseError) return 'invalid API response';

  const seen = new Set<object>();
  let current = error;
  while (typeof current === 'object' && current !== null && !seen.has(current)) {
    seen.add(current);
    const details = current as Record<string, unknown>;
    if (details.name === 'TimeoutError') return 'request timed out';

    const code = typeof details.code === 'string' ? details.code : '';
    if (code === 'ECONNREFUSED') return 'connection refused (ECONNREFUSED)';
    if (code === 'ETIMEDOUT' || code === 'UND_ERR_CONNECT_TIMEOUT') return 'request timed out';
    if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') return `DNS lookup failed (${code})`;

    current = details.cause;
  }
  return 'request failed';
}
