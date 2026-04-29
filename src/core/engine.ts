import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { LedgerAdapter } from "../adapters/ledger";
import type { NotionAdapter } from "../adapters/notion";
import type { PolymarketAdapter } from "../adapters/polymarket";
import type { VlrAdapter } from "../adapters/vlr";
import { makeTradeId } from "./ids";
import { kellyFraction } from "./kelly";
import { linkMarketsToSeries, normalizeTeamName } from "./matching";
import { BaselineValorantModel } from "./model";
import { capStake } from "./portfolio";
import { buildDailyReport, renderDailyReportMarkdown, summarizeOpportunityCount } from "./report";
import { settleTrade } from "./settlement";
import type {
  DailyReport,
  Opportunity,
  PaperTradeEntry,
  SeriesStatus,
  ValorantSeries,
} from "./types";

export interface DailyRunDependencies {
  vlr: VlrAdapter;
  polymarket: PolymarketAdapter;
  ledger: LedgerAdapter;
  notion?: NotionAdapter;
  processedDir: string;
  tmpDir: string;
}

export interface DailyRunOptions {
  dateIso: string;
  bankrollUsd: number;
  syncNotion: boolean;
}

export interface DailyRunResult {
  report: DailyReport;
  reportJsonPath: string;
  reportMarkdownPath: string;
  settledCount: number;
  writtenTrades: number;
  summary: string;
}

interface TeamRatingState {
  rating: number;
  wins: number;
  losses: number;
}

const STARTING_ELO = 1500;
const ELO_K = 24;

export async function runDaily(
  deps: DailyRunDependencies,
  options: DailyRunOptions,
): Promise<DailyRunResult> {
  const completed = await deps.vlr.fetchCompletedSeries();
  const upcoming = await deps.vlr.fetchUpcomingSeries();
  const quotes = await deps.polymarket.fetchOpenValorantMarkets();

  await syncHistoryArtifacts(deps.processedDir, completed, upcoming);
  await syncMarketArtifacts(deps.processedDir, quotes);
  await mkdir(deps.tmpDir, { recursive: true });

  const settledCount = await settleOpenTrades(deps.ledger, completed);
  const openBefore = await deps.ledger.readOpenTrades();
  const openExposureBefore = openBefore.reduce((sum, trade) => sum + trade.stakeUsd, 0);

  const opportunities = evaluateSlate(completed, upcoming, quotes, options.bankrollUsd);
  const entries = opportunities
    .filter((opportunity) => opportunity.decision === "buy")
    .map((opportunity) => toPaperTrade(opportunity, options.dateIso));

  const existingTrades = new Set((await deps.ledger.readAllTrades()).map((entry) => entry.tradeId));
  const newEntries = entries.filter((entry) => !existingTrades.has(entry.tradeId));

  if (newEntries.length > 0) {
    await deps.ledger.appendTrades(newEntries);
  }

  if (options.syncNotion) {
    if (!deps.notion) {
      throw new Error("sync-notion requested but no Notion adapter was provided");
    }
    await deps.notion.upsertTrades(newEntries);
  }

  const openAfter = await deps.ledger.readOpenTrades();
  const openExposureAfter = openAfter.reduce((sum, trade) => sum + trade.stakeUsd, 0);
  const report = buildDailyReport(options.dateIso, options.bankrollUsd, openExposureAfter, opportunities);
  const stamp = options.dateIso.replace(/[^0-9]/g, "").slice(0, 8);
  const reportJsonPath = join(deps.tmpDir, `today_valorant_betting_${stamp}.json`);
  const reportMarkdownPath = join(deps.tmpDir, `today_valorant_betting_${stamp}.md`);

  await writeJson(reportJsonPath, report);
  await writeFile(reportMarkdownPath, renderDailyReportMarkdown(report), "utf8");

  return {
    report,
    reportJsonPath,
    reportMarkdownPath,
    settledCount,
    writtenTrades: newEntries.length,
    summary: `${summarizeOpportunityCount(opportunities)} settled=${settledCount} open_exposure_before=${openExposureBefore.toFixed(2)} open_exposure_after=${openExposureAfter.toFixed(2)}`,
  };
}

export async function runSettlement(ledger: LedgerAdapter, completed: ValorantSeries[]): Promise<number> {
  return settleOpenTrades(ledger, completed);
}

export async function syncHistoryArtifacts(
  processedDir: string,
  completed: ValorantSeries[],
  upcoming: ValorantSeries[],
): Promise<void> {
  await mkdir(processedDir, { recursive: true });
  await writeJson(join(processedDir, "completed-series.json"), completed);
  await writeJson(join(processedDir, "upcoming-series.json"), upcoming);
}

export async function syncMarketArtifacts(
  processedDir: string,
  quotes: Awaited<ReturnType<PolymarketAdapter["fetchOpenValorantMarkets"]>>,
): Promise<void> {
  await mkdir(processedDir, { recursive: true });
  await writeJson(join(processedDir, "market-quotes.json"), quotes);
}

function evaluateSlate(
  completed: ValorantSeries[],
  upcoming: ValorantSeries[],
  quotes: Awaited<ReturnType<PolymarketAdapter["fetchOpenValorantMarkets"]>>,
  bankrollUsd: number,
): Opportunity[] {
  const linked = linkMarketsToSeries(filterTierOneUpcoming(upcoming), filterTierOneQuotes(quotes));
  const ratings = buildRatings(completed);
  const model = new BaselineValorantModel();

  return linked.map((candidate) => {
    const matched = {
      series: candidate.series,
      market: candidate.market,
      confidence: candidate.confidence,
      confidenceReason: candidate.reason,
    };

    const teamARating = ratings.get(normalizeTeamName(candidate.series.teamA.name)) ?? STARTING_ELO;
    const teamBRating = ratings.get(normalizeTeamName(candidate.series.teamB.name)) ?? STARTING_ELO;
    const modelScore = model.score(candidate.series, {
      teamAElo: teamARating,
      teamBElo: teamBRating,
      recentFormDelta: 0,
      opponentAdjustedFormDelta: 0,
      isBestOfFive: candidate.series.format === "bo5",
      eventTier: candidate.series.eventTier,
      rosterContinuity: candidate.series.rosterContinuity?.label === "stable" ? "high" : "medium",
    });

    const teamASelected = normalizeTeamName(candidate.market.teamName) === normalizeTeamName(candidate.series.teamA.name);
    const modelProbability = teamASelected ? modelScore.teamAProbability : 1 - modelScore.teamAProbability;
    const edge = modelProbability - candidate.market.impliedProbability;
    const expectedValuePerUnit = (modelProbability * (candidate.market.decimalOdds - 1)) - (1 - modelProbability);
    const rawKellyFraction = kellyFraction(modelProbability, candidate.market.decimalOdds);
    const notes = [...modelScore.rationale];

    let decision: Opportunity["decision"] = "skip";
    if (candidate.confidence === "low" || Math.abs(edge) >= 0.2) {
      decision = "manual_review";
      notes.push("manual review required");
    } else if (candidate.confidence === "medium" && edge >= 0.03) {
      decision = "manual_review";
      notes.push("positive edge but medium confidence");
    } else if (edge >= 0.03 && (candidate.market.liquidityUsd ?? 0) >= 1000) {
      decision = "buy";
      notes.push("meets edge and liquidity threshold");
    } else {
      notes.push("below edge or liquidity threshold");
    }

    const finalStakeUsd =
      decision === "buy"
        ? capStake(bankrollUsd, rawKellyFraction, {
            maxTotalExposureFraction: 0.2,
            maxPerTradeFraction: 0.05,
          })
        : 0;

    return {
      tradeId: makeTradeId(candidate.series.seriesId, candidate.market.venue, candidate.market.teamName),
      matched,
      modelProbability,
      edge,
      expectedValuePerUnit,
      rawKellyFraction,
      finalStakeUsd,
      decision,
      notes,
    };
  });
}

function filterTierOneUpcoming(series: ValorantSeries[]): ValorantSeries[] {
  return series.filter((item) => item.eventTier.toUpperCase() === "VCT" && item.status === "scheduled");
}

function filterTierOneQuotes<T extends { eventName?: string }>(quotes: T[]): T[] {
  return quotes.filter((item) => (item.eventName ?? "").toUpperCase().includes("VCT"));
}

function buildRatings(completed: ValorantSeries[]): Map<string, number> {
  const states = new Map<string, TeamRatingState>();

  const ordered = [...completed]
    .filter((series) => series.status === "completed")
    .sort((a, b) => a.scheduledStartIso.localeCompare(b.scheduledStartIso));

  for (const series of ordered) {
    if (series.scoreA === undefined || series.scoreB === undefined || series.scoreA === series.scoreB) {
      continue;
    }

    const aKey = normalizeTeamName(series.teamA.name);
    const bKey = normalizeTeamName(series.teamB.name);
    const aState = states.get(aKey) ?? { rating: STARTING_ELO, wins: 0, losses: 0 };
    const bState = states.get(bKey) ?? { rating: STARTING_ELO, wins: 0, losses: 0 };

    const expectedA = 1 / (1 + 10 ** ((bState.rating - aState.rating) / 400));
    const actualA = series.scoreA > series.scoreB ? 1 : 0;
    const formatMultiplier = series.format === "bo5" ? 1.15 : 1;

    aState.rating += ELO_K * formatMultiplier * (actualA - expectedA);
    bState.rating += ELO_K * formatMultiplier * ((1 - actualA) - (1 - expectedA));
    if (actualA === 1) {
      aState.wins += 1;
      bState.losses += 1;
    } else {
      bState.wins += 1;
      aState.losses += 1;
    }

    states.set(aKey, aState);
    states.set(bKey, bState);
  }

  return new Map([...states.entries()].map(([key, value]) => [key, value.rating]));
}

async function settleOpenTrades(ledger: LedgerAdapter, completed: ValorantSeries[]): Promise<number> {
  const completedBySeries = new Map(completed.filter(isCompleted).map((series) => [series.seriesId, series]));
  const openTrades = await ledger.readOpenTrades();
  let settledCount = 0;

  for (const trade of openTrades) {
    const series = completedBySeries.get(trade.seriesId);
    if (!series || series.scoreA === undefined || series.scoreB === undefined) {
      continue;
    }

    const winningTeam = series.scoreA > series.scoreB ? series.teamA.name : series.teamB.name;
    const result = normalizeTeamName(trade.pick) === normalizeTeamName(winningTeam) ? "win" : "loss";
    await ledger.replaceTrade(settleTrade(trade, result));
    settledCount += 1;
  }

  return settledCount;
}

function toPaperTrade(opportunity: Opportunity, dateIso: string): PaperTradeEntry {
  const { matched } = opportunity;
  return {
    tradeId: opportunity.tradeId,
    seriesId: matched.series.seriesId,
    marketId: matched.market.marketId,
    venue: matched.market.venue,
    dateIso,
    eventName: matched.series.eventName,
    matchLabel: `${matched.series.teamA.name} vs ${matched.series.teamB.name}`,
    pick: matched.market.teamName,
    odds: matched.market.decimalOdds,
    modelProbability: opportunity.modelProbability,
    marketProbability: matched.market.impliedProbability,
    edge: opportunity.edge,
    stakeUsd: opportunity.finalStakeUsd,
    potentialPayoutUsd: opportunity.finalStakeUsd * matched.market.decimalOdds,
    status: "open",
    result: "pending",
  };
}

function isCompleted(series: ValorantSeries): series is ValorantSeries & { status: SeriesStatus } {
  return series.status === "completed";
}

async function writeJson(path: string, value: unknown): Promise<void> {
  await writeFile(path, `${JSON.stringify(value, null, 2)}\n`, "utf8");
}
