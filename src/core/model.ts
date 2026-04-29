import type { MatchConfidence, ValorantSeries } from "./types";

export interface SeriesFeatures {
  teamAElo: number;
  teamBElo: number;
  recentFormDelta: number;
  opponentAdjustedFormDelta: number;
  isBestOfFive: boolean;
  eventTier: string;
  rosterContinuity: MatchConfidence;
}

export interface ModelScore {
  teamAProbability: number;
  rationale: string[];
}

export interface ValorantModel {
  score(series: ValorantSeries, features: SeriesFeatures): ModelScore;
}

export class BaselineValorantModel implements ValorantModel {
  score(series: ValorantSeries, features: SeriesFeatures): ModelScore {
    const eloDelta = features.teamAElo - features.teamBElo;
    const formDelta = features.recentFormDelta + features.opponentAdjustedFormDelta;
    const bo5Adjustment = features.isBestOfFive ? 0.015 : 0;
    const raw = (eloDelta / 800) + (formDelta / 20) + bo5Adjustment;
    const teamAProbability = 1 / (1 + Math.exp(-raw));

    return {
      teamAProbability,
      rationale: [
        `event=${series.eventName}`,
        `format=${series.format}`,
        `elo_delta=${eloDelta.toFixed(2)}`,
        `form_delta=${formDelta.toFixed(2)}`,
      ],
    };
  }
}

