// The maths of the project. Nothing here touches the network, so everything is easy to test.
// Rates are fractions: 0.05 means 5%. Dates are in seconds.

export const DAY = 86400;
export const YEAR = 365.25 * DAY;

/** (1 + r)^n - 1: interest earns interest too. */
export const compound = (rate, periodsPerYear) => (1 + rate) ** periodsPerYear - 1;

/** What is left of a yield once the currency's inflation is taken out. */
export const realYield = (apy, inflation) => (1 + apy) / (1 + inflation) - 1;

/** What a staked amount becomes after a number of years. */
export const futureValue = (amount, apy, years) => amount * (1 + apy) ** years;

/** What an amount earns every second. */
export const perSecond = (amount, apy) => (amount * Math.log(1 + apy)) / YEAR;

export function median(numbers) {
  const sorted = [...numbers].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

/**
 * Yearly yield of a token whose value grows, from its [[date, rate], ...].
 * If rate(t) = rate(0) · e^(k·t), its logarithm is a straight line of slope k: the least squares
 * method finds k.
 */
export function measuredApy(points) {
  if (points.length < 2) return null;
  const x = points.map(([date]) => (date - points[0][0]) / YEAR);
  const y = points.map(([, rate]) => Math.log(rate));
  const mean = (list) => list.reduce((sum, n) => sum + n, 0) / list.length;
  const [mx, my] = [mean(x), mean(y)];
  const variance = x.reduce((sum, a) => sum + (a - mx) ** 2, 0);
  if (!variance) return null;
  return Math.exp(x.reduce((sum, a, i) => sum + (a - mx) * (y[i] - my), 0) / variance) - 1;
}

/** The rewards of a token whose value rises: [{ date, amount }], for a quantity that doesn't change. */
export function rewardsFromRates(quantity, points) {
  return points.slice(1).map(([date, rate], i) => ({ date, amount: quantity * (rate - points[i][1]) }));
}

/** Adds up the rewards that fell on the same day, whatever account or token they come from. */
export function groupByDay(rewards) {
  const days = new Map();
  for (const { date, amount } of rewards) {
    const day = Math.floor(date / DAY);
    const before = days.get(day);
    days.set(day, { date: Math.max(date, before?.date ?? 0), amount: amount + (before?.amount ?? 0) });
  }
  return [...days.values()].filter((r) => r.amount > 0).sort((a, b) => a.date - b.date);
}

/**
 * The radii of a pearl's layers, from the core (the stake) to the surface (1).
 * A layer's thickness follows its reward, but the gaps are softened so that every layer can be seen.
 */
export function layerRadii(rewards, core = .42) {
  const weights = rewards.map((r) => Math.sqrt(r.amount));
  const total = weights.reduce((sum, w) => sum + w, 0);
  let radius = core;
  return [core, ...weights.map((w) => (radius += ((1 - core) * w) / total))];
}
