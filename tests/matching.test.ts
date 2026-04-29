import { describe, expect, test } from "bun:test";
import { makeSeriesId } from "../src/core/ids";
import { linkMarketsToSeries, normalizeTeamName } from "../src/core/matching";
import type { MarketQuote, ValorantSeries } from "../src/core/types";

describe("matching", () => {
  test("normalizes aliases", () => {
    expect(normalizeTeamName("LEVIATAN")).toBe("leviatan");
    expect(normalizeTeamName("XLG Gaming")).toBe("xi lai gaming");
  });

  test("links a market to one upcoming series", () => {
    const series: ValorantSeries = {
      seriesId: makeSeriesId({
        eventName: "VCT 2026: Americas Stage 1",
        scheduledDateIso: "2026-04-13T07:00:00Z",
        teamA: "Cloud9",
        teamB: "LEVIATAN",
      }),
      sourceUrl: "https://example.com",
      eventName: "VCT 2026: Americas Stage 1",
      eventTier: "VCT",
      scheduledStartIso: "2026-04-13T07:00:00Z",
      teamA: { name: "Cloud9", normalizedName: "cloud9" },
      teamB: { name: "LEVIATAN", normalizedName: "leviatan" },
      format: "bo3",
      status: "scheduled",
      rosterContinuity: { label: "stable" },
    };

    const quote: MarketQuote = {
      marketId: "m1",
      venue: "polymarket",
      marketUrl: "https://polymarket.com/event/cloud9-vs-leviatan",
      closeTimeIso: "2026-04-13T06:55:00Z",
      side: "team_a",
      teamName: "Cloud9",
      opponentName: "LEVIATAN",
      eventName: "VCT Americas",
      format: "bo3",
      decimalOdds: 2.1,
      impliedProbability: 0.41,
      liquidityUsd: 10000,
    };

    const linked = linkMarketsToSeries([series], [quote]);
    expect(linked).toHaveLength(1);
    expect(linked[0]?.confidence).toBe("high");
  });

  test("does not match unrelated substring names", () => {
    const series: ValorantSeries = {
      seriesId: makeSeriesId({
        eventName: "VCT 2026: Americas Stage 1",
        scheduledDateIso: "2026-05-11T18:00:00Z",
        teamA: "LOUD",
        teamB: "LEVIATAN",
      }),
      sourceUrl: "https://example.com",
      eventName: "VCT 2026: Americas Stage 1",
      eventTier: "VCT",
      scheduledStartIso: "2026-05-11T18:00:00Z",
      teamA: { name: "LOUD", normalizedName: "loud" },
      teamB: { name: "LEVIATAN", normalizedName: "leviatan" },
      format: "bo3",
      status: "scheduled",
      rosterContinuity: { label: "stable" },
    };

    const quote: MarketQuote = {
      marketId: "m2",
      venue: "polymarket",
      marketUrl: "https://polymarket.com/event/cloud9-vs-leviatan",
      closeTimeIso: "2026-05-11T17:55:00Z",
      side: "team_a",
      teamName: "Cloud9",
      opponentName: "LEVIATAN",
      eventName: "VCT Americas",
      format: "bo3",
      decimalOdds: 2.1,
      impliedProbability: 0.41,
      liquidityUsd: 10000,
    };

    const linked = linkMarketsToSeries([series], [quote]);
    expect(linked).toHaveLength(0);
  });
});
