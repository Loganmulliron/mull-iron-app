import { SITE_PLANS } from '../../../content/sitePlans';
import { DEFAULT_WIND, type WindLimits } from '../../../shared/compliance';
import { meteoUrl, parseForecast, type JobForecast, type JobPoint } from '../../../shared/weather';

export function activeJobs(): JobPoint[] {
  return SITE_PLANS.filter((plan) => plan.kind === 'job' && plan.latitude != null && plan.longitude != null).map((plan) => ({
    jobNumber: plan.jobNumber,
    jobName: plan.name,
    latitude: plan.latitude as number,
    longitude: plan.longitude as number,
  }));
}

export async function loadForecast(job: JobPoint, limits: WindLimits = DEFAULT_WIND): Promise<JobForecast | null> {
  try {
    const response = await fetch(meteoUrl(job.latitude, job.longitude));
    if (!response.ok) return null;
    const body = await response.json();
    return parseForecast(job, body, limits);
  } catch {
    return null;
  }
}

export async function loadAllForecasts(limits: WindLimits = DEFAULT_WIND): Promise<JobForecast[] | null> {
  try {
    const rows = await Promise.all(activeJobs().map((job) => loadForecast(job, limits)));
    if (rows.every((row) => row == null)) return null;
    return rows.filter((row): row is JobForecast => row != null);
  } catch {
    return null;
  }
}
