import { erectionHeadsUp, windLevel, type WindLevel, type WindLimits, DEFAULT_WIND } from './compliance';

export type JobPoint = { jobNumber: string; jobName: string; latitude: number; longitude: number };

export type JobForecast = JobPoint & {
  tempF: number | null;
  highF: number | null;
  lowF: number | null;
  precipChance: number | null;
  sustainedMph: number | null;
  gustMph: number | null;
  sustainedAt: string | null;
  gustAt: string | null;
  level: WindLevel;
  headsUp: string;
};

type Meteo = {
  current?: { temperature_2m?: number; wind_speed_10m?: number; wind_gusts_10m?: number };
  hourly?: {
    time?: string[];
    wind_speed_10m?: number[];
    wind_gusts_10m?: number[];
    precipitation_probability?: number[];
  };
  daily?: {
    time?: string[];
    temperature_2m_max?: number[];
    temperature_2m_min?: number[];
    precipitation_probability_max?: number[];
  };
};

function hourLabel(stamp: string | undefined): string | null {
  if (!stamp) return null;
  const time = stamp.slice(11, 16);
  return time || null;
}

function dayIndex(times: string[] | undefined, day: string): number {
  if (!times?.length || !day) return 0;
  const index = times.findIndex((stamp) => stamp.slice(0, 10) === day);
  return index < 0 ? 0 : index;
}

/** Daily precipitation probability beside a wind reading. Unknown or offline stays blank. */
export function rainLabel(chance: number | null | undefined): string {
  if (chance == null || Number.isNaN(Number(chance))) return 'Rain —';
  return `Rain ${Math.round(Number(chance))}%`;
}

function peak(times: string[] = [], values: number[] = [], day: string) {
  let best = -1;
  let at: string | null = null;
  times.forEach((stamp, index) => {
    if (!stamp.startsWith(day)) return;
    const value = values[index];
    if (value == null || Number.isNaN(value)) return;
    if (value > best) {
      best = value;
      at = hourLabel(stamp);
    }
  });
  return { value: best < 0 ? null : Math.round(best), at };
}

export function parseForecast(job: JobPoint, body: Meteo, limits: WindLimits = DEFAULT_WIND, today?: string): JobForecast {
  const day = today || (body.hourly?.time?.[0] ?? body.daily?.time?.[0] ?? '').slice(0, 10);
  const index = dayIndex(body.daily?.time, day);
  const sustained = peak(body.hourly?.time, body.hourly?.wind_speed_10m, day);
  const gust = peak(body.hourly?.time, body.hourly?.wind_gusts_10m, day);
  const sustainedMph = sustained.value ?? (body.current?.wind_speed_10m != null ? Math.round(body.current.wind_speed_10m) : null);
  const gustMph = gust.value ?? (body.current?.wind_gusts_10m != null ? Math.round(body.current.wind_gusts_10m) : null);
  const level = windLevel(sustainedMph ?? 0, gustMph ?? 0, limits);
  const high = body.daily?.temperature_2m_max?.[index];
  const low = body.daily?.temperature_2m_min?.[index];
  const precip = body.daily?.precipitation_probability_max?.[index];
  return {
    ...job,
    tempF: body.current?.temperature_2m != null ? Math.round(body.current.temperature_2m) : null,
    highF: high != null ? Math.round(high) : null,
    lowF: low != null ? Math.round(low) : null,
    precipChance: precip == null ? null : Math.round(precip),
    sustainedMph,
    gustMph,
    sustainedAt: sustained.at,
    gustAt: gust.at,
    level,
    headsUp: erectionHeadsUp(level),
  };
}

export function meteoUrl(latitude: number, longitude: number): string {
  const query = new URLSearchParams({
    latitude: String(latitude),
    longitude: String(longitude),
    current: 'temperature_2m,wind_speed_10m,wind_gusts_10m',
    hourly: 'temperature_2m,precipitation_probability,wind_speed_10m,wind_gusts_10m',
    daily: 'temperature_2m_max,temperature_2m_min,precipitation_probability_max',
    temperature_unit: 'fahrenheit',
    wind_speed_unit: 'mph',
    timezone: 'America/New_York',
    forecast_days: '1',
  });
  return `https://api.open-meteo.com/v1/forecast?${query.toString()}`;
}
