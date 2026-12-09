import prisma from '../../config/prisma';
import { env } from '../../config/env';
import logger from '../../common/utils/logger';
import ApiError from '../../common/utils/ApiError';

// WMO weather interpretation codes — the fixed standard Open-Meteo (and most
// national weather services) report weather_code against.
const WMO_CONDITIONS: Record<number, string> = {
  0: 'Clear sky',
  1: 'Mainly clear',
  2: 'Partly cloudy',
  3: 'Overcast',
  45: 'Fog',
  48: 'Depositing rime fog',
  51: 'Light drizzle',
  53: 'Moderate drizzle',
  55: 'Dense drizzle',
  56: 'Light freezing drizzle',
  57: 'Dense freezing drizzle',
  61: 'Slight rain',
  63: 'Moderate rain',
  65: 'Heavy rain',
  66: 'Light freezing rain',
  67: 'Heavy freezing rain',
  71: 'Slight snow fall',
  73: 'Moderate snow fall',
  75: 'Heavy snow fall',
  77: 'Snow grains',
  80: 'Slight rain showers',
  81: 'Moderate rain showers',
  82: 'Violent rain showers',
  85: 'Slight snow showers',
  86: 'Heavy snow showers',
  95: 'Thunderstorm',
  96: 'Thunderstorm with slight hail',
  99: 'Thunderstorm with heavy hail',
};

function describeWeatherCode(code: number): string {
  return WMO_CONDITIONS[code] || 'Unknown';
}

/** Rounds to ~1.1km precision — weather doesn't vary meaningfully at finer
 * granularity, and this keeps the cache from missing on every tiny GPS jitter. */
function buildLocationKey(lat: number, lng: number): string {
  return `${lat.toFixed(2)},${lng.toFixed(2)}`;
}

interface OpenMeteoResponse {
  latitude: number;
  longitude: number;
  timezone: string;
  current: {
    time: string;
    temperature_2m: number;
    relative_humidity_2m: number;
    apparent_temperature: number;
    precipitation: number;
    weather_code: number;
    wind_speed_10m: number;
    wind_direction_10m: number;
  };
  daily: {
    time: string[];
    weather_code: number[];
    temperature_2m_max: number[];
    temperature_2m_min: number[];
    precipitation_sum: number[];
    precipitation_probability_max: number[];
    wind_speed_10m_max: number[];
  };
}

export interface WeatherCurrent {
  time: string;
  temperatureC: number;
  feelsLikeC: number;
  humidityPercent: number;
  precipitationMm: number;
  windSpeedKmh: number;
  windDirectionDeg: number;
  weatherCode: number;
  condition: string;
}

export interface WeatherDailyEntry {
  date: string;
  weatherCode: number;
  condition: string;
  tempMaxC: number;
  tempMinC: number;
  precipitationSumMm: number;
  precipitationProbabilityMax: number;
  windSpeedMaxKmh: number;
}

const MAX_FETCH_DAYS = 16; // fetch the max once, slice per-request — keeps one cache entry useful for any requested range

async function fetchFromOpenMeteo(lat: number, lng: number): Promise<{ current: WeatherCurrent; daily: WeatherDailyEntry[] }> {
  const params = new URLSearchParams({
    latitude: String(lat),
    longitude: String(lng),
    current: 'temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,weather_code,wind_speed_10m,wind_direction_10m',
    daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,wind_speed_10m_max',
    timezone: 'auto',
    forecast_days: String(MAX_FETCH_DAYS),
  });

  const url = `${env.weather.baseUrl}?${params.toString()}`;

  // Open-Meteo's free tier rate-limits shared cloud IPs (Render) and can be
  // slow, so use a timeout and retry once before giving up.
  let response: Response | undefined;
  let lastError = '';
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    try {
      // eslint-disable-next-line no-await-in-loop
      response = await fetch(url, { signal: AbortSignal.timeout(10_000) });
      if (response.ok) break;
      // eslint-disable-next-line no-await-in-loop
      const body = await response.text().catch(() => '');
      lastError = `status ${response.status}: ${body}`;
      logger.error(`Open-Meteo request failed (${lastError})`);
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
      logger.error(`Open-Meteo request error: ${lastError}`);
    }
    response = undefined;
    // eslint-disable-next-line no-await-in-loop
    if (attempt < 2) await new Promise((r) => setTimeout(r, 700));
  }

  if (!response) {
    throw ApiError.serviceUnavailable('Weather service is temporarily unavailable. Please try again shortly.');
  }

  const data = (await response.json()) as OpenMeteoResponse;

  const current: WeatherCurrent = {
    time: data.current.time,
    temperatureC: data.current.temperature_2m,
    feelsLikeC: data.current.apparent_temperature,
    humidityPercent: data.current.relative_humidity_2m,
    precipitationMm: data.current.precipitation,
    windSpeedKmh: data.current.wind_speed_10m,
    windDirectionDeg: data.current.wind_direction_10m,
    weatherCode: data.current.weather_code,
    condition: describeWeatherCode(data.current.weather_code),
  };

  const daily: WeatherDailyEntry[] = data.daily.time.map((date, i) => ({
    date,
    weatherCode: data.daily.weather_code[i],
    condition: describeWeatherCode(data.daily.weather_code[i]),
    tempMaxC: data.daily.temperature_2m_max[i],
    tempMinC: data.daily.temperature_2m_min[i],
    precipitationSumMm: data.daily.precipitation_sum[i],
    precipitationProbabilityMax: data.daily.precipitation_probability_max[i],
    windSpeedMaxKmh: data.daily.wind_speed_10m_max[i],
  }));

  return { current, daily };
}

export async function getWeather(lat: number, lng: number, days: number) {
  const locationKey = buildLocationKey(lat, lng);

  // The cache is only an optimisation: if the DB is asleep or the table is
  // missing, still serve live weather instead of failing the request.
  let cached: Awaited<ReturnType<typeof prisma.weatherCache.findUnique>> = null;
  try {
    cached = await prisma.weatherCache.findUnique({ where: { locationKey } });
  } catch (err) {
    logger.error('weather cache read failed:', err);
  }

  if (cached && cached.expiresAt > new Date()) {
    return {
      current: cached.currentData as unknown as WeatherCurrent,
      daily: (cached.dailyData as unknown as WeatherDailyEntry[]).slice(0, days),
      cached: true,
      fetchedAt: cached.fetchedAt,
    };
  }

  let fresh: { current: WeatherCurrent; daily: WeatherDailyEntry[] };
  try {
    fresh = await fetchFromOpenMeteo(lat, lng);
  } catch (err) {
    // Upstream failed — a stale cached forecast beats an error screen.
    if (cached) {
      logger.error('Open-Meteo failed, serving stale weather cache:', err);
      return {
        current: cached.currentData as unknown as WeatherCurrent,
        daily: (cached.dailyData as unknown as WeatherDailyEntry[]).slice(0, days),
        cached: true,
        fetchedAt: cached.fetchedAt,
      };
    }
    throw err;
  }
  const { current, daily } = fresh;
  const expiresAt = new Date(Date.now() + env.weather.cacheTtlMinutes * 60_000);

  try {
    await prisma.weatherCache.upsert({
      where: { locationKey },
      update: { latitude: lat, longitude: lng, currentData: current as any, dailyData: daily as any, fetchedAt: new Date(), expiresAt },
      create: { locationKey, latitude: lat, longitude: lng, currentData: current as any, dailyData: daily as any, expiresAt },
    });
  } catch (err) {
    logger.error('weather cache write failed:', err);
  }

  return { current, daily: daily.slice(0, days), cached: false, fetchedAt: new Date() };
}
