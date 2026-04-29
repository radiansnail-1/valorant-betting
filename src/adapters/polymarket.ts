import { readFile } from "node:fs/promises";
import type { MarketQuote } from "../core/types";
import { makeMarketId } from "../core/ids";
import { fetchJson } from "../core/http";
import { normalizeTeamName } from "../core/matching";

export interface PolymarketAdapter {
  fetchOpenValorantMarkets(): Promise<MarketQuote[]>;
}

export class UnimplementedPolymarketAdapter implements PolymarketAdapter {
  async fetchOpenValorantMarkets(): Promise<MarketQuote[]> {
    throw new Error("Polymarket adapter not implemented yet");
  }
}

interface RawMarketRow {
  marketUrl: string;
  closeTimeIso: string;
  eventName: string;
  format: "bo3" | "bo5" | "unknown";
  liquidityUsd: number;
  teamA: string;
  teamB: string;
  priceTeamA: number;
  priceTeamB: number;
  resolutionText?: string;
}

export class FixturePolymarketAdapter implements PolymarketAdapter {
  constructor(private readonly path: string) {}

  async fetchOpenValorantMarkets(): Promise<MarketQuote[]> {
    const rows = JSON.parse(await readFile(this.path, "utf8")) as RawMarketRow[];
    return rows.flatMap((row) => {
      const teamA = normalizeTeamName(row.teamA);
      const teamB = normalizeTeamName(row.teamB);
      const shared = {
        venue: "polymarket" as const,
        marketUrl: row.marketUrl,
        closeTimeIso: row.closeTimeIso,
        eventName: row.eventName,
        format: row.format,
        liquidityUsd: row.liquidityUsd,
        ...(row.resolutionText ? { resolutionText: row.resolutionText } : {}),
      };

      return [
        {
          ...shared,
          marketId: makeMarketId("polymarket", row.marketUrl, teamA),
          side: "team_a",
          teamName: row.teamA,
          opponentName: row.teamB,
          decimalOdds: centsToDecimalOdds(row.priceTeamA),
          impliedProbability: row.priceTeamA,
        },
        {
          ...shared,
          marketId: makeMarketId("polymarket", row.marketUrl, teamB),
          side: "team_b",
          teamName: row.teamB,
          opponentName: row.teamA,
          decimalOdds: centsToDecimalOdds(row.priceTeamB),
          impliedProbability: row.priceTeamB,
        },
      ];
    });
  }
}

interface GammaMarket {
  id: string;
  question?: string;
  slug?: string;
  endDate?: string;
  liquidity?: string;
  liquidityNum?: number;
  active?: boolean;
  closed?: boolean;
  outcomes?: string;
  outcomePrices?: string;
  events?: Array<{ title?: string; slug?: string }>;
  groupItemTitle?: string;
}

export class LivePolymarketAdapter implements PolymarketAdapter {
  constructor(
    private readonly baseUrl: string = "https://gamma-api.polymarket.com/markets?limit=200&active=true&closed=false",
  ) {}

  async fetchOpenValorantMarkets(): Promise<MarketQuote[]> {
    const rows = await fetchJson<GammaMarket[]>(this.baseUrl);
    return rows.flatMap((row) => mapGammaMarket(row)).filter(Boolean) as MarketQuote[];
  }
}

function mapGammaMarket(row: GammaMarket): MarketQuote[] | undefined {
  if (!row.active || row.closed) {
    return undefined;
  }

  const eventTitle = row.events?.[0]?.title ?? "";
  const question = row.question ?? "";
  const title = `${eventTitle} ${question}`.toLowerCase();
  if (!title.includes("valorant") && !title.includes("vct")) {
    return undefined;
  }

  const matchup = parseMatchup(question);
  if (!matchup) {
    return undefined;
  }

  const outcomePrices = safeParseStringArray(row.outcomePrices);
  const outcomes = safeParseStringArray(row.outcomes);
  const yesIndex = outcomes.findIndex((value) => value.toLowerCase() === "yes");
  if (yesIndex === -1 || outcomePrices.length <= yesIndex) {
    return undefined;
  }

  const yesPrice = Number(outcomePrices[yesIndex]);
  if (!Number.isFinite(yesPrice) || yesPrice <= 0 || yesPrice >= 1) {
    return undefined;
  }

  const teamName = matchup.subject;
  const opponentName = matchup.opponent;
  const marketUrl = row.slug ? `https://polymarket.com/event/${row.slug}` : `https://polymarket.com/market/${row.id}`;
  const liquidity = row.liquidityNum ?? Number(row.liquidity ?? 0);
  const normalizedTeam = normalizeTeamName(teamName);

  return [
    {
      marketId: makeMarketId("polymarket", marketUrl, normalizedTeam),
      venue: "polymarket",
      marketUrl,
      ...(row.endDate ? { closeTimeIso: row.endDate } : {}),
      side: "team_a",
      teamName,
      opponentName,
      eventName: eventTitle || "Polymarket Valorant",
      format: "unknown",
      decimalOdds: centsToDecimalOdds(yesPrice),
      impliedProbability: yesPrice,
      ...(Number.isFinite(liquidity) ? { liquidityUsd: liquidity } : {}),
      resolutionText: question,
    },
  ];
}

function parseMatchup(question: string): { subject: string; opponent: string } | undefined {
  const match = /will\s+(.+?)\s+beat\s+(.+?)\??$/i.exec(question.trim());
  if (match?.[1] && match[2]) {
    return {
      subject: cleanupTeam(match[1]),
      opponent: cleanupTeam(match[2]),
    };
  }

  const versus = /(.+?)\s+vs\.?\s+(.+)/i.exec(question.trim());
  if (versus?.[1] && versus[2]) {
    return {
      subject: cleanupTeam(versus[1]),
      opponent: cleanupTeam(versus[2]),
    };
  }

  return undefined;
}

function cleanupTeam(value: string): string {
  return value
    .replace(/\b(match|series|valorant)\b/gi, "")
    .replace(/[?]/g, "")
    .trim();
}

function safeParseStringArray(value: string | undefined): string[] {
  if (!value) {
    return [];
  }

  try {
    return JSON.parse(value) as string[];
  } catch {
    return [];
  }
}

function centsToDecimalOdds(probability: number): number {
  if (probability <= 0 || probability >= 1) {
    throw new Error(`probability must be between 0 and 1, received ${probability}`);
  }

  return 1 / probability;
}
