import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_WIND } from './compliance';
import { parseForecast, rainLabel } from './weather';

const job = { jobNumber: '260149', jobName: 'North yard steel (example)', latitude: 41.5, longitude: -81.7 };

test('rain chance uses the daily max for the day beside the wind', () => {
  const body = {
    current: { temperature_2m: 45, wind_speed_10m: 8, wind_gusts_10m: 9 },
    hourly: {
      time: ['2026-12-15T10:00', '2026-12-16T11:00'],
      wind_speed_10m: [10, 22],
      wind_gusts_10m: [12, 28],
    },
    daily: {
      time: ['2026-12-15', '2026-12-16'],
      temperature_2m_max: [50, 48],
      temperature_2m_min: [30, 29],
      precipitation_probability_max: [40, 70],
    },
  };
  const today = parseForecast(job, body, DEFAULT_WIND, '2026-12-15');
  const tomorrow = parseForecast(job, body, DEFAULT_WIND, '2026-12-16');
  assert.equal(today.precipChance, 40);
  assert.equal(today.sustainedMph, 10);
  assert.equal(rainLabel(today.precipChance), 'Rain 40%');
  assert.equal(tomorrow.precipChance, 70);
  assert.equal(tomorrow.sustainedMph, 22);
  assert.equal(rainLabel(tomorrow.precipChance), 'Rain 70%');
  assert.equal(rainLabel(null), 'Rain —');
  assert.equal(rainLabel(undefined), 'Rain —');
});
