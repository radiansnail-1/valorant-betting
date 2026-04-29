export type SeriesFormat = "bo3" | "bo5" | "unknown";

export type SeriesStatus = "scheduled" | "live" | "completed" | "postponed" | "cancelled";

export type MarketVenue = "polymarket";

export type MatchConfidence = "high" | "medium" | "low";

export type OpportunityDecision = "buy" | "skip" | "manual_review";

export type TradeStatus = "open" | "settled" | "void" | "cancelled";

export type TradeResult = "win" | "loss" | "push" | "void" | "pending";

export interface TeamRef {
  name: string;
  normalizedName: string;
  region?: string;
}

export interface RosterContinuity {
  label: "stable" | "uncertain" | "unknown";
  reason?: string;
}

export interface ValorantSeries {
  seriesId: string;
  sourceUrl: string;
  eventName: string;
  eventTier: string;
  stage?: string;
  scheduledStartIso: string;
  teamA: TeamRef;
  teamB: TeamRef;
  format: SeriesFormat;
  status: SeriesStatus;
  scoreA?: number;
  scoreB?: number;
  rosterContinuity?: RosterContinuity;
}

export interface MarketQuote {
  marketId: string;
  venue: MarketVenue;
  marketUrl: string;
  closeTimeIso?: string;
  side: "team_a" | "team_b";
  teamName: string;
  opponentName: string;
  eventName?: string;
  format?: SeriesFormat;
  decimalOdds: number;
  impliedProbability: number;
  liquidityUsd?: number;
  resolutionText?: string;
}

export interface MatchedMarket {
  series: ValorantSeries;
  market: MarketQuote;
  confidence: MatchConfidence;
  confidenceReason: string;
}

export interface Opportunity {
  tradeId: string;
  matched: MatchedMarket;
  modelProbability: number;
  edge: number;
  expectedValuePerUnit: number;
  rawKellyFraction: number;
  finalStakeUsd: number;
  decision: OpportunityDecision;
  notes: string[];
}

export interface PaperTradeEntry {
  tradeId: string;
  seriesId: string;
  marketId: string;
  venue: MarketVenue;
  dateIso: string;
  eventName: string;
  matchLabel: string;
  pick: string;
  odds: number;
  modelProbability: number;
  marketProbability: number;
  edge: number;
  stakeUsd: number;
  potentialPayoutUsd: number;
  status: TradeStatus;
  result: TradeResult;
  notionPageId?: string;
}

export interface DailyReport {
  reportDateIso: string;
  bankrollUsd: number;
  openExposureUsd: number;
  opportunities: Opportunity[];
}
