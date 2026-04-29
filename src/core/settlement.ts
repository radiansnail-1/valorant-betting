import type { PaperTradeEntry, TradeResult, TradeStatus } from "./types";

export function settleTrade(
  trade: PaperTradeEntry,
  result: TradeResult,
): PaperTradeEntry {
  const nextStatus: TradeStatus = result === "void" ? "void" : "settled";
  return {
    ...trade,
    result,
    status: nextStatus,
  };
}

