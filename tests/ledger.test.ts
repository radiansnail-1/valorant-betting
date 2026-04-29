import { describe, expect, test } from "bun:test";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { FileLedgerAdapter } from "../src/adapters/ledger";
import type { PaperTradeEntry } from "../src/core/types";

describe("file ledger", () => {
  test("persists and reloads the latest trade state", async () => {
    const dir = await mkdtemp(join(tmpdir(), "valorant-ledger-"));
    const ledger = new FileLedgerAdapter(join(dir, "ledger.jsonl"));

    const entry: PaperTradeEntry = {
      tradeId: "trade-1",
      seriesId: "series-1",
      marketId: "market-1",
      venue: "polymarket",
      dateIso: "2026-04-12",
      eventName: "VCT Americas",
      matchLabel: "Cloud9 vs LEVIATAN",
      pick: "Cloud9",
      odds: 2.1,
      modelProbability: 0.55,
      marketProbability: 0.41,
      edge: 0.14,
      stakeUsd: 5,
      potentialPayoutUsd: 10.5,
      status: "open",
      result: "pending",
    };

    await ledger.appendTrades([entry]);
    await ledger.replaceTrade({ ...entry, status: "settled", result: "win" });

    const all = await ledger.readAllTrades();
    expect(all).toHaveLength(1);
    expect(all[0]?.status).toBe("settled");

    const raw = await readFile(join(dir, "ledger.jsonl"), "utf8");
    expect(raw.trim().split("\n")).toHaveLength(2);
  });
});
