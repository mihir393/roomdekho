import { describe, it, expect } from 'vitest';
import { calculateEstimate, durationsFor } from '../src/index.js';

describe('calculateEstimate', () => {
  it('matches the spec example (double sharing, 6 months)', () => {
    const e = calculateEstimate({ rentPerMonth: 5500, durationMonths: 6, securityDeposit: 5500, category: 'double' });
    expect(e.rentTotal).toBe(33000);
    expect(e.estimatedTotal).toBe(38500);
    expect(e.perPerson).toBe(true);
  });

  it('adds monthly extras per month and one-time extras once', () => {
    const e = calculateEstimate({
      rentPerMonth: 8000, durationMonths: 3, securityDeposit: 10000, category: 'single',
      additionalCharges: [
        { label: 'Electricity', amount: 500, frequency: 'monthly' },
        { label: 'Maintenance', amount: 300, frequency: 'monthly' },
        { label: 'Registration', amount: 1000, frequency: 'one_time' },
      ],
    });
    expect(e.rentTotal).toBe(24000);
    expect(e.monthlyExtras).toBe(800);
    expect(e.monthlyExtrasTotal).toBe(2400);
    expect(e.oneTimeExtras).toBe(1000);
    expect(e.estimatedTotal).toBe(24000 + 2400 + 1000 + 10000);
    expect(e.perPerson).toBe(false);
    expect(e.lines).toHaveLength(3);
  });

  it('defaults deposit to 0 and ignores unknown frequencies', () => {
    const e = calculateEstimate({
      rentPerMonth: 4000, durationMonths: 1,
      additionalCharges: [{ label: 'x', amount: 100, frequency: 'weekly' }],
    });
    expect(e.estimatedTotal).toBe(4000);
  });

  it.each([1, 3, 5, 6, 12])('is consistent for %i months', (m) => {
    const e = calculateEstimate({ rentPerMonth: 4000, durationMonths: m, securityDeposit: 2000,
      additionalCharges: [{ label: 'E', amount: 250, frequency: 'monthly' }, { label: 'K', amount: 700, frequency: 'one_time' }] });
    expect(e.estimatedTotal).toBe(4000 * m + 250 * m + 700 + 2000);
  });
});

describe('durationsFor', () => {
  it('filters options below the minimum stay', () => {
    expect(durationsFor(1)).toEqual([1, 3, 5, 6, 12]);
    expect(durationsFor(4)).toEqual([5, 6, 12]);
    expect(durationsFor(12)).toEqual([12]);
  });
});
