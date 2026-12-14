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

/**
 * api.data.gov.in (NIC) often refuses connections from non-Indian cloud IPs
 * (Render, Railway, Vercel...) with ECONNREFUSED while working fine from an
 * Indian IP. If DATA_GOV_IN_PROXY_URL is set (an India-based HTTP proxy,
 * e.g. http://user:pass@host:port), every request is tunnelled through it.
 */
let proxyDispatcher: unknown;
async function getDispatcher(): Promise<unknown> {
  const proxyUrl = process.env.DATA_GOV_IN_PROXY_URL;
  if (!proxyUrl) return undefined;
  if (!proxyDispatcher) {
    const { ProxyAgent } = await import('undici');
    proxyDispatcher = new ProxyAgent(proxyUrl);
  }
  return proxyDispatcher;
}

/** True for network-level failures where retrying from the same host is pointless or worth a short retry. */
export function isConnectionError(error: unknown): boolean {
  const seen = new Set<object>();
  let current = error;
  while (typeof current === 'object' && current !== null && !seen.has(current)) {
    seen.add(current);
    const d = current as Record<string, unknown>;
    if (d.name === 'TimeoutError') return true;
    if (typeof d.code === 'string' && ['ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'UND_ERR_CONNECT_TIMEOUT', 'ENOTFOUND', 'EAI_AGAIN'].includes(d.code)) return true;
    current = d.cause;
  }
  return false;
}

const MAX_ATTEMPTS = 3;

export async function fetchDataGovInRecords(initialUrl: string): Promise<Record<string, unknown>[]> {
  let url = initialUrl;
  let response: Response | undefined;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    try {
      const dispatcher = await getDispatcher();
      // `dispatcher` is an undici extension to fetch's init, not in the DOM typings.
      response = await fetch(url, { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS), ...(dispatcher ? { dispatcher } : {}) } as RequestInit);
      break;
    } catch (error) {
      // Opt-in last resort: if port 443 is refused, try plain http (port 80). The
      // API key then travels unencrypted, so this stays off unless explicitly enabled.
      if (process.env.DATA_GOV_IN_ALLOW_HTTP === 'true' && url.startsWith('https://') && isConnectionError(error)) {
        url = url.replace('https://', 'http://');
        continue;
      }
      if (attempt === MAX_ATTEMPTS || !isConnectionError(error)) throw error;
      await new Promise((resolve) => setTimeout(resolve, 2000 * attempt));
    }
  }
  if (!response) throw new Error('No response from data.gov.in');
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
