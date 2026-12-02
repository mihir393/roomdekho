import { isSharedCategory } from './constants.js';

const toInt = (n) => Math.round(Number(n) || 0);

/**
 * Pure rent estimate shared by client and server.
 * estimatedTotal = rent × months + monthlyExtras × months + oneTimeExtras + deposit
 */
export function calculateEstimate({
  rentPerMonth, durationMonths, securityDeposit = 0, additionalCharges = [], category,
}) {
  const rent = toInt(rentPerMonth);
  const months = toInt(durationMonths);
  const deposit = toInt(securityDeposit);
  const monthly = additionalCharges.filter((c) => c && c.frequency === 'monthly');
  const oneTime = additionalCharges.filter((c) => c && c.frequency === 'one_time');
  const monthlyExtras = monthly.reduce((s, c) => s + toInt(c.amount), 0);
  const oneTimeExtras = oneTime.reduce((s, c) => s + toInt(c.amount), 0);
  const rentTotal = rent * months;
  const monthlyExtrasTotal = monthlyExtras * months;
  const estimatedTotal = rentTotal + monthlyExtrasTotal + oneTimeExtras + deposit;
  return {
    rentPerMonth: rent,
    durationMonths: months,
    rentTotal,
    monthlyExtras,
    monthlyExtrasTotal,
    oneTimeExtras,
    securityDeposit: deposit,
    estimatedTotal,
    perPerson: category ? isSharedCategory(category) : false,
    lines: [
      ...monthly.map((c) => ({ label: `${c.label} (monthly × ${months})`, amount: toInt(c.amount) * months })),
      ...oneTime.map((c) => ({ label: `${c.label} (one-time)`, amount: toInt(c.amount) })),
    ],
  };
}

export const ESTIMATE_NOTE = 'Estimate only. Final amount is confirmed by the owner.';
