export function impliedProbabilityFromDecimalOdds(decimalOdds: number): number {
  if (decimalOdds <= 1) {
    throw new Error("decimal odds must be greater than 1");
  }

  return 1 / decimalOdds;
}

export function kellyFraction(probability: number, decimalOdds: number): number {
  if (probability < 0 || probability > 1) {
    throw new Error("probability must be between 0 and 1");
  }

  if (decimalOdds <= 1) {
    throw new Error("decimal odds must be greater than 1");
  }

  const b = decimalOdds - 1;
  const q = 1 - probability;
  const fraction = ((b * probability) - q) / b;
  return Math.max(0, fraction);
}

