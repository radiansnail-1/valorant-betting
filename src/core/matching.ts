import type { MarketQuote, MatchConfidence, MatchedMarket, ValorantSeries } from "./types";

export interface MatchCandidate {
  series: ValorantSeries;
  market: MarketQuote;
  confidence: MatchConfidence;
  reason: string;
}

export function buildMatchCandidate(
  series: ValorantSeries,
  market: MarketQuote,
  confidence: MatchConfidence,
  reason: string,
): MatchCandidate {
  return {
    series,
    market,
    confidence,
    reason,
  };
}

export function toMatchedMarket(candidate: MatchCandidate): MatchedMarket {
  return {
    series: candidate.series,
    market: candidate.market,
    confidence: candidate.confidence,
    confidenceReason: candidate.reason,
  };
}

const ALIAS_MAP = new Map<string, string>([
  ["xlg gaming", "xi lai gaming"],
  ["fut academy", "fut esports academy"],
  ["alternate attax", "alternate attax"],
  ["leviatan", "leviatan"],
  ["gen.g esports", "gen g"],
  ["gen.g", "gen g"],
  ["paper rex", "paper rex"],
]);

export function normalizeTeamName(value: string): string {
  const normalized = value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

  return ALIAS_MAP.get(normalized) ?? normalized;
}

function teamNamesEquivalent(a: string, b: string): boolean {
  const left = normalizeTeamName(a);
  const right = normalizeTeamName(b);
  return left === right;
}

function inferConfidence(series: ValorantSeries, market: MarketQuote): MatchCandidate | undefined {
  const direct =
    teamNamesEquivalent(series.teamA.name, market.teamName) &&
    teamNamesEquivalent(series.teamB.name, market.opponentName);
  const reverse =
    teamNamesEquivalent(series.teamB.name, market.teamName) &&
    teamNamesEquivalent(series.teamA.name, market.opponentName);

  if (!direct && !reverse) {
    return undefined;
  }

  let confidence: MatchConfidence = "high";
  const reasons = ["team names aligned"];

  if (series.format !== "unknown" && market.format && series.format !== market.format) {
    confidence = "medium";
    reasons.push("format mismatch");
  }

  if (series.rosterContinuity?.label === "uncertain") {
    confidence = confidence === "high" ? "medium" : confidence;
    reasons.push("roster continuity uncertain");
  }

  return buildMatchCandidate(series, market, confidence, reasons.join(", "));
}

export function linkMarketsToSeries(
  upcomingSeries: ValorantSeries[],
  quotes: MarketQuote[],
): MatchCandidate[] {
  const candidates: MatchCandidate[] = [];

  for (const quote of quotes) {
    const matches = upcomingSeries
      .map((series) => inferConfidence(series, quote))
      .filter((candidate): candidate is MatchCandidate => Boolean(candidate));

    if (matches.length === 1) {
      const match = matches[0];
      if (match) {
        candidates.push(match);
      }
      continue;
    }

    if (matches.length > 1) {
      const match = matches[0];
      if (!match) {
        continue;
      }
      candidates.push({
        ...match,
        confidence: "low",
        reason: "multiple possible series matches",
      });
    }
  }

  return candidates;
}
