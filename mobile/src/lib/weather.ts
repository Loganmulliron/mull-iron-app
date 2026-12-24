import { SITE_PLANS } from '../../../content/sitePlans';
import { DEFAULT_WIND, type WindLimits } from '../../../shared/compliance';
import { meteoUrl, parseForecast, type JobForecast, type JobPoint } from '../../../shared/weather';

const ALL_TTL_MS = 10 * 60 * 1000;
const JOB_TTL_MS = 10 * 60 * 1000;
const CONCURRENCY = 6;
const TIMEOUT_MS = 4000;

type PlanLike = {
  kind?: string;
  jobNumber: string;
  name: string;
  latitude?: number | null;
  longitude?: number | null;
};

type CacheRow<T> = { at: number; value: T };

const jobCache = new Map<string, CacheRow<JobForecast | null>>();
const jobInflight = new Map<string, Promise<JobForecast | null>>();
let allCache: CacheRow<JobForecast[] | null> & { key: string } | null = null;
let allInflight: { key: string; promise: Promise<JobForecast[] | null> } | null = null;

export function validForecastCoords(latitude: unknown, longitude: unknown): boolean {
  if (typeof latitude !== 'number' || typeof longitude !== 'number') return false;
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return false;
  if (latitude === 0 && longitude === 0) return false;
  if (latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) return false;
  return true;
}

export function jobsFromPlans(plans: PlanLike[] = SITE_PLANS): JobPoint[] {
  return plans
    .filter((plan) => (plan.kind == null || plan.kind === 'job') && validForecastCoords(plan.latitude, plan.longitude))
    .map((plan) => ({
      jobNumber: plan.jobNumber,
      jobName: plan.name,
      latitude: plan.latitude as number,
      longitude: plan.longitude as number,
    }));
}

export function activeJobs(): JobPoint[] {
  return jobsFromPlans(SITE_PLANS);
}

export function clearWeatherCache(): void {
  jobCache.clear();
  jobInflight.clear();
  allCache = null;
  allInflight = null;
}

function limitsKey(limits: WindLimits): string {
  return `${limits.cautionMph}:${limits.stopMph}`;
}

function jobKey(job: JobPoint, limits: WindLimits): string {
  return `${job.jobNumber}:${job.latitude}:${job.longitude}:${limitsKey(limits)}`;
}

function fresh<T>(row: CacheRow<T> | undefined, ttl: number): row is CacheRow<T> {
  return Boolean(row && Date.now() - row.at < ttl);
}

async function fetchForecast(job: JobPoint, limits: WindLimits): Promise<JobForecast | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(meteoUrl(job.latitude, job.longitude), { signal: controller.signal });
    if (!response.ok) return null;
    const body = await response.json();
    return parseForecast(job, body, limits);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function loadForecast(job: JobPoint, limits: WindLimits = DEFAULT_WIND): Promise<JobForecast | null> {
  if (!validForecastCoords(job.latitude, job.longitude)) return null;
  const key = jobKey(job, limits);
  const cached = jobCache.get(key);
  if (fresh(cached, JOB_TTL_MS)) return cached.value;
  const pending = jobInflight.get(key);
  if (pending) return pending;
  const promise = fetchForecast(job, limits).then((value) => {
    jobCache.set(key, { at: Date.now(), value });
    jobInflight.delete(key);
    return value;
  });
  jobInflight.set(key, promise);
  return promise;
}

async function mapPool<T, R>(items: T[], limit: number, work: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const index = next;
      next += 1;
      out[index] = await work(items[index]);
    }
  }
  const workers = Array.from({ length: Math.min(limit, items.length) }, () => worker());
  await Promise.all(workers);
  return out;
}

export async function loadAllForecasts(limits: WindLimits = DEFAULT_WIND, plans?: PlanLike[]): Promise<JobForecast[] | null> {
  const jobs = jobsFromPlans(plans ?? SITE_PLANS);
  const key = `${limitsKey(limits)}:${jobs.map((job) => `${job.jobNumber}@${job.latitude},${job.longitude}`).join('|')}`;
  if (allCache && allCache.key === key && Date.now() - allCache.at < ALL_TTL_MS) return allCache.value;
  if (allInflight && allInflight.key === key) return allInflight.promise;
  const promise = (async () => {
    try {
      if (!jobs.length) return [];
      const rows = await mapPool(jobs, CONCURRENCY, (job) => loadForecast(job, limits));
      if (rows.every((row) => row == null)) return null;
      return rows.filter((row): row is JobForecast => row != null);
    } catch {
      return null;
    }
  })().then((value) => {
    if (value) allCache = { key, at: Date.now(), value };
    if (allInflight?.key === key) allInflight = null;
    return value;
  });
  allInflight = { key, promise };
  return promise;
}
