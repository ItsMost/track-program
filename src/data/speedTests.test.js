import { describe, it, expect } from 'vitest';
import { latestValidTests, bestValidTests, paceSources, describeSource } from './speedTests.js';

const T = (test_key, value, test_date, extra = {}) => ({ test_key, value, test_date, timing: 'hand', valid: true, ...extra });

describe('speed tests', () => {
  it('picks the latest valid test, skipping INVALID ones', () => {
    const tests = [
      T('m200', 22.6, '2026-10-01'),
      T('m200', 24.0, '2026-12-03', { valid: false, note: 'small knock' }),
      T('m200', 22.9, '2026-11-15'),
    ];
    expect(latestValidTests(tests).m200.value).toBe(22.9);
    expect(bestValidTests(tests).m200.value).toBe(22.6);
  });

  it('breaks a same-day tie by created_at', () => {
    const tests = [
      T('m100', 10.9, '2026-12-01', { created_at: '2026-12-01T10:00:00Z' }),
      T('m100', 10.8, '2026-12-01', { created_at: '2026-12-01T11:00:00Z' }),
    ];
    expect(latestValidTests(tests).m100.value).toBe(10.8);
  });

  it('uses tests first, profile PBs only where no valid test exists', () => {
    const athlete = { m100: '10.60', m200: '21.8', m400: '' };
    const src = paceSources(athlete, [T('m100', '10.75', '2026-12-02', { timing: 'laser' })], '2026-12-13');
    expect(src).toEqual([
      { dist: 100, time: 10.75, source: 'test', date: '2026-12-02', timing: 'laser', stale: false },
      { dist: 200, time: 21.8, source: 'profile', date: null, timing: null, stale: false },
    ]);
  });

  it('falls back to the profile PB when the only test is INVALID', () => {
    const src = paceSources({ m200: '22.6' }, [T('m200', 24.0, '2026-12-03', { valid: false })], '2026-12-13');
    expect(src).toEqual([{ dist: 200, time: 22.6, source: 'profile', date: null, timing: null, stale: false }]);
  });

  it('marks tests older than 12 months and describes the source', () => {
    const [s] = paceSources({}, [T('m400', 49, '2025-11-01')], '2026-12-13');
    expect(s.stale).toBe(true);
    expect(describeSource(s)).toBe('400 m 49.00 s (hand, test 2025-11-01, over 12 months old)');
  });

  it('ignores non-pace keys and empty values', () => {
    expect(paceSources({}, [T('fly_30m', 3.0, '2026-12-01'), T('m100', '', '2026-12-01')], '2026-12-13')).toEqual([]);
  });
});
