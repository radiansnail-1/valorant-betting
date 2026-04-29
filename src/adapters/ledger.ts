import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import type { PaperTradeEntry } from "../core/types";

export interface LedgerAdapter {
  readAllTrades(): Promise<PaperTradeEntry[]>;
  readOpenTrades(): Promise<PaperTradeEntry[]>;
  appendTrades(entries: PaperTradeEntry[]): Promise<void>;
  replaceTrade(entry: PaperTradeEntry): Promise<void>;
}

export class InMemoryLedgerAdapter implements LedgerAdapter {
  private readonly entries = new Map<string, PaperTradeEntry>();

  async readAllTrades(): Promise<PaperTradeEntry[]> {
    return [...this.entries.values()];
  }

  async readOpenTrades(): Promise<PaperTradeEntry[]> {
    return [...this.entries.values()].filter((entry) => entry.status === "open");
  }

  async appendTrades(entries: PaperTradeEntry[]): Promise<void> {
    for (const entry of entries) {
      this.entries.set(entry.tradeId, entry);
    }
  }

  async replaceTrade(entry: PaperTradeEntry): Promise<void> {
    this.entries.set(entry.tradeId, entry);
  }
}

type LedgerEvent =
  | { kind: "upsert"; atIso: string; entry: PaperTradeEntry }
  | { kind: "replace"; atIso: string; entry: PaperTradeEntry };

export class FileLedgerAdapter implements LedgerAdapter {
  constructor(private readonly path: string) {}

  async readAllTrades(): Promise<PaperTradeEntry[]> {
    const events = await this.readEvents();
    const entries = new Map<string, PaperTradeEntry>();
    for (const event of events) {
      entries.set(event.entry.tradeId, event.entry);
    }
    return [...entries.values()];
  }

  async readOpenTrades(): Promise<PaperTradeEntry[]> {
    const all = await this.readAllTrades();
    return all.filter((entry) => entry.status === "open");
  }

  async appendTrades(entries: PaperTradeEntry[]): Promise<void> {
    await this.appendEvents(entries.map((entry) => ({ kind: "upsert", atIso: new Date().toISOString(), entry })));
  }

  async replaceTrade(entry: PaperTradeEntry): Promise<void> {
    await this.appendEvents([{ kind: "replace", atIso: new Date().toISOString(), entry }]);
  }

  private async readEvents(): Promise<LedgerEvent[]> {
    try {
      const contents = await readFile(this.path, "utf8");
      return contents
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line) => JSON.parse(line) as LedgerEvent);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") {
        return [];
      }
      throw error;
    }
  }

  private async appendEvents(events: LedgerEvent[]): Promise<void> {
    await mkdir(dirname(this.path), { recursive: true });
    const existing = await this.readEvents();
    const nextLines = [...existing, ...events].map((event) => JSON.stringify(event)).join("\n");
    await writeFile(this.path, nextLines.length > 0 ? `${nextLines}\n` : "", "utf8");
  }
}
