# Valorant Betting

Paper-trading engine for Valorant series winner markets.

V1 is intentionally narrow:

- paper trading only
- tier-1 VCT / major events only
- series winner only
- VLR-style match history and schedule ingestion
- Polymarket market discovery

This is not financial advice and does not place real-money trades.

## What It Does

The CLI loads completed and upcoming Valorant series, normalizes Polymarket market quotes, links markets to scheduled matches, scores baseline win probabilities, and writes local paper-trading reports.

It supports fixture mode by default and an experimental live mode using public VLR and Polymarket endpoints.

## Setup

Install Bun, then install dependencies:

```bash
bun install
```

## Commands

```bash
bun run history
bun run markets
bun run report --date 2026-04-12 --bankroll 100
bun run settle --date 2026-04-13
bun run daily --date 2026-04-12 --bankroll 100 --sync-notion false
bun run daily --date 2026-04-13 --bankroll 100 --sync-notion false --live true
```

Quality checks:

```bash
bun run check
bun test
bun run build
```

## Repo Shape

- `src/core`: domain types, IDs, model interfaces, Kelly/risk/report logic
- `src/adapters`: external-system boundaries for VLR, Polymarket, Notion, ledger
- `src/cli`: operator-facing commands
- `tests`: invariant-heavy unit tests
- `data/raw`: committed sample fixtures
- `data/processed`: generated canonical artifacts
- `tmp`: generated reports and investigation output
- `scripts`: operator wrapper scripts

## Generated Data

`data/processed`, `tmp`, and `dist` are generated locally and ignored by Git. The committed sample fixtures in `data/raw/*.sample.json` are enough to run the default fixture workflow.

## Current Limitations

- Notion sync is represented by an adapter boundary but is not implemented.
- Live Polymarket discovery depends on current market naming and coverage.
- Live VLR parsing is best-effort HTML parsing and should be verified before relying on outputs.
