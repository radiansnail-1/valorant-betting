import { describe, expect, test } from "bun:test";
import { makeMarketId, makeSeriesId, makeTradeId } from "../src/core/ids";

describe("stable IDs", () => {
  test("series id is deterministic", () => {
    const seriesId = makeSeriesId({
      eventName: "VCT Masters Toronto",
      scheduledDateIso: "2026-06-14T18:00:00Z",
      teamA: "Sentinels",
      teamB: "Paper Rex",
      stage: "Upper Final",
    });

    expect(seriesId).toBe("vct-masters-toronto__2026-06-14__sentinels__vs__paper-rex__upper-final");
  });

  test("trade id composes series and venue deterministically", () => {
    const tradeId = makeTradeId("masters__2026-06-14__a__vs__b", "polymarket", "team_a");
    expect(tradeId).toBe("masters__2026-06-14__a__vs__b__polymarket__team-a");
  });

  test("market id includes side and venue", () => {
    const marketId = makeMarketId("polymarket", "https://polymarket.com/event/sentinels-vs-paper-rex", "team_b");
    expect(marketId).toContain("polymarket");
    expect(marketId).toContain("team-b");
  });
});

