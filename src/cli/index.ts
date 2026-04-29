import { join } from "node:path";
import { FileLedgerAdapter } from "../adapters/ledger";
import { UnimplementedNotionAdapter } from "../adapters/notion";
import { FixturePolymarketAdapter, LivePolymarketAdapter } from "../adapters/polymarket";
import { FixtureVlrAdapter, LiveVlrAdapter } from "../adapters/vlr";
import { runDaily, runSettlement, syncHistoryArtifacts, syncMarketArtifacts } from "../core/engine";

const HELP = `valorant-betting commands:
  history   update completed and upcoming canonical series data
  markets   fetch and normalize open Polymarket Valorant markets
  report    evaluate today's slate and write local artifacts
  settle    settle previously open paper trades
  daily     run settle -> update -> fetch -> evaluate -> report -> optional notion sync
`;

type Command = "history" | "markets" | "report" | "settle" | "daily";

const ROOT = process.cwd();
const RAW_DIR = join(ROOT, "data", "raw");
const PROCESSED_DIR = join(ROOT, "data", "processed");
const TMP_DIR = join(ROOT, "tmp");

function parseArgs(argv: string[]): Record<string, string> {
  const parsed: Record<string, string> = {};
  for (let index = 0; index < argv.length; index += 1) {
    const value = argv[index];
    if (!value) {
      continue;
    }
    if (!value.startsWith("--")) {
      continue;
    }
    const key = value.slice(2);
    const next = argv[index + 1];
    parsed[key] = next && !next.startsWith("--") ? next : "true";
  }
  return parsed;
}

function buildDeps(useLive: boolean) {
  const fixtureVlr = new FixtureVlrAdapter(
    join(RAW_DIR, "vlr-completed.sample.json"),
    join(RAW_DIR, "vlr-upcoming.sample.json"),
  );
  const fixturePolymarket = new FixturePolymarketAdapter(join(RAW_DIR, "polymarket-valorant.sample.json"));
  const liveVlr = new LiveVlrAdapter();
  const livePolymarket = new LivePolymarketAdapter();

  return {
    vlr: useLive
      ? {
          async fetchCompletedSeries() {
            try {
              return await liveVlr.fetchCompletedSeries();
            } catch {
              return fixtureVlr.fetchCompletedSeries();
            }
          },
          async fetchUpcomingSeries() {
            try {
              return await liveVlr.fetchUpcomingSeries();
            } catch {
              return fixtureVlr.fetchUpcomingSeries();
            }
          },
        }
      : fixtureVlr,
    fallbackVlr: fixtureVlr,
    polymarket: useLive
      ? {
          async fetchOpenValorantMarkets() {
            try {
              const live = await livePolymarket.fetchOpenValorantMarkets();
              return live.length > 0 ? live : fixturePolymarket.fetchOpenValorantMarkets();
            } catch {
              return fixturePolymarket.fetchOpenValorantMarkets();
            }
          },
        }
      : fixturePolymarket,
    fallbackPolymarket: fixturePolymarket,
    ledger: new FileLedgerAdapter(join(PROCESSED_DIR, "paper-trade-ledger.jsonl")),
    notion: new UnimplementedNotionAdapter(),
    processedDir: PROCESSED_DIR,
    tmpDir: TMP_DIR,
  };
}

async function fetchSeriesWithFallback(useLive: boolean) {
  const deps = buildDeps(useLive);
  try {
    const completed = await deps.vlr.fetchCompletedSeries();
    const upcoming = await deps.vlr.fetchUpcomingSeries();
    return { deps, completed, upcoming, liveUsed: useLive };
  } catch {
    const completed = await deps.fallbackVlr.fetchCompletedSeries();
    const upcoming = await deps.fallbackVlr.fetchUpcomingSeries();
    return { deps, completed, upcoming, liveUsed: false };
  }
}

async function fetchMarketsWithFallback(useLive: boolean) {
  const deps = buildDeps(useLive);
  try {
    const quotes = await deps.polymarket.fetchOpenValorantMarkets();
    if (quotes.length > 0) {
      return { deps, quotes, liveUsed: useLive };
    }
  } catch {}

  return { deps, quotes: await deps.fallbackPolymarket.fetchOpenValorantMarkets(), liveUsed: false };
}

export async function runCommand(command?: string, argv: string[] = []): Promise<string> {
  const normalized = command as Command | undefined;
  const args = parseArgs(argv);
  const dateIso = args.date ?? new Date().toISOString().slice(0, 10);
  const bankrollUsd = Number(args.bankroll ?? 100);
  const syncNotion = args["sync-notion"] === "true";
  const useLive = args.live === "true";

  switch (normalized) {
    case "history": {
      const { deps, completed, upcoming, liveUsed } = await fetchSeriesWithFallback(useLive);
      await syncHistoryArtifacts(deps.processedDir, completed, upcoming);
      return `history: wrote canonical completed/upcoming series into data/processed (live=${liveUsed})`;
    }
    case "markets": {
      const { deps, quotes, liveUsed } = await fetchMarketsWithFallback(useLive);
      await syncMarketArtifacts(deps.processedDir, quotes);
      return `markets: wrote normalized market quotes into data/processed (live=${liveUsed}, count=${quotes.length})`;
    }
    case "report":
    case "daily": {
      const deps = buildDeps(useLive);
      const result = await runDaily(deps, { dateIso, bankrollUsd, syncNotion });
      return `${normalized}: ${result.summary}\nmode=${useLive ? "live" : "fixture"}\njson=${result.reportJsonPath}\nmd=${result.reportMarkdownPath}`;
    }
    case "settle":
      return `settle: settled ${await runSettlement(buildDeps(useLive).ledger, await buildDeps(useLive).vlr.fetchCompletedSeries())} trades`;
    default:
      return HELP;
  }
}

if (import.meta.main) {
  const [, , command, ...argv] = process.argv;
  const output = await runCommand(command, argv);
  console.log(output);
}
