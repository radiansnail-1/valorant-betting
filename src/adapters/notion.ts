import type { PaperTradeEntry } from "../core/types";

export interface NotionAdapter {
  upsertTrades(entries: PaperTradeEntry[]): Promise<void>;
}

export class UnimplementedNotionAdapter implements NotionAdapter {
  async upsertTrades(_entries: PaperTradeEntry[]): Promise<void> {
    throw new Error("Notion adapter not implemented yet");
  }
}

