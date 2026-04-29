export interface PortfolioPolicy {
  maxTotalExposureFraction: number;
  maxPerTradeFraction: number;
  minLiquidityUsd?: number;
}

export function capStake(
  bankrollUsd: number,
  rawKellyFraction: number,
  policy: PortfolioPolicy,
): number {
  if (bankrollUsd < 0) {
    throw new Error("bankroll must not be negative");
  }

  const cappedFraction = Math.min(
    rawKellyFraction,
    policy.maxPerTradeFraction,
    policy.maxTotalExposureFraction,
  );

  return bankrollUsd * Math.max(0, cappedFraction);
}

