/**
 * Returns a -log10 function for a set of p-values. A p-value can underflow to
 * 0, which has no logarithm, so zeros are placed just above the smallest
 * non-zero value: they stay on top without squashing the rest.
 */
export function makeNegLog10(pValues: number[]): (p: number) => number {
  const smallest = pValues.reduce((min, p) => (p > 0 ? Math.min(min, p) : min), 1);
  return (p) => (p > 0 ? -Math.log10(p) : 1 - Math.log10(smallest));
}

/** P(at least k successes) for a binomial(n, x), summed on the log scale. */
function binomialTail(n: number, k: number, x: number): number {
  let logTerm = n * Math.log1p(-x);
  let below = Math.exp(logTerm);
  const logOdds = Math.log(x) - Math.log1p(-x);
  for (let j = 1; j < k; j++) {
    logTerm += Math.log((n - j + 1) / j) + logOdds;
    below += Math.exp(logTerm);
  }
  return 1 - below;
}

/**
 * The q-quantile of the k-th smallest of n uniform p-values. It follows a
 * Beta(k, n - k + 1) distribution, whose CDF equals a binomial tail.
 */
export function orderStatisticQuantile(n: number, k: number, q: number): number {
  // Bisect on log10(x), because the smallest p-values span orders of magnitude.
  let low = -12;
  let high = 0;
  for (let i = 0; i < 50; i++) {
    const mid = (low + high) / 2;
    if (binomialTail(n, k, 10 ** mid) < q) low = mid;
    else high = mid;
  }
  return 10 ** ((low + high) / 2);
}
