import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_WIND } from '../../shared/compliance';
import { clearWeatherCache, jobsFromPlans, loadAllForecasts, validForecastCoords } from '../../mobile/src/lib/weather';

test('forecast jobs skip missing or zero coordinates', () => {
  assert.equal(validForecastCoords(null, -81), false);
  assert.equal(validForecastCoords(0, 0), false);
  assert.equal(validForecastCoords(41.5, -81.7), true);
  const jobs = jobsFromPlans([
    { kind: 'job', jobNumber: '260149', name: 'North yard', latitude: 41.5, longitude: -81.7 },
    { kind: 'job', jobNumber: '260000', name: 'No pin', latitude: 0, longitude: 0 },
    { kind: 'job', jobNumber: '260001', name: 'Missing', latitude: null, longitude: null },
    { kind: 'shop', jobNumber: 'shop', name: 'Shop', latitude: 41.5, longitude: -81.7 },
  ]);
  assert.deepEqual(jobs.map((job) => job.jobNumber), ['260149']);
});

test('loadAllForecasts caches results and caps concurrent Open-Meteo calls', async () => {
  clearWeatherCache();
  const original = globalThis.fetch;
  let calls = 0;
  let inflight = 0;
  let peak = 0;
  globalThis.fetch = (async () => {
    calls += 1;
    inflight += 1;
    peak = Math.max(peak, inflight);
    await new Promise((resolve) => setTimeout(resolve, 20));
    inflight -= 1;
    return {
      ok: true,
      json: async () => ({
        current: { temperature_2m: 40, wind_speed_10m: 8, wind_gusts_10m: 10 },
        hourly: { time: ['2026-12-24T10:00'], wind_speed_10m: [8], wind_gusts_10m: [10], precipitation_probability: [20] },
        daily: { time: ['2026-12-24'], temperature_2m_max: [45], temperature_2m_min: [30], precipitation_probability_max: [20] },
      }),
    } as Response;
  }) as typeof fetch;
  try {
    const plans = Array.from({ length: 12 }, (_, index) => ({
      kind: 'job',
      jobNumber: `27${String(index).padStart(4, '0')}`,
      name: `Job ${index}`,
      latitude: 41 + index / 100,
      longitude: -81,
    }));
    const first = await loadAllForecasts(DEFAULT_WIND, plans);
    const second = await loadAllForecasts(DEFAULT_WIND, plans);
    assert.equal(first?.length, 12);
    assert.equal(second?.length, 12);
    assert.equal(calls, 12);
    assert.equal(peak <= 6, true);
  } finally {
    globalThis.fetch = original;
    clearWeatherCache();
  }
});
