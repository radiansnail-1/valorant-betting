import type { DailyReport, Opportunity } from "./types";

export function buildDailyReport(
  reportDateIso: string,
  bankrollUsd: number,
  openExposureUsd: number,
  opportunities: Opportunity[],
): DailyReport {
  return {
    reportDateIso,
    bankrollUsd,
    openExposureUsd,
    opportunities,
  };
}

export function summarizeOpportunityCount(opportunities: Opportunity[]): string {
  const actionable = opportunities.filter((item) => item.decision === "buy").length;
  const manualReview = opportunities.filter((item) => item.decision === "manual_review").length;
  return `opportunities=${opportunities.length} actionable=${actionable} manual_review=${manualReview}`;
}

export function renderDailyReportMarkdown(report: DailyReport): string {
  const lines = [
    `# Valorant Betting Report`,
    ``,
    `- Date: ${report.reportDateIso}`,
    `- Bankroll: $${report.bankrollUsd.toFixed(2)}`,
    `- Open Exposure: $${report.openExposureUsd.toFixed(2)}`,
    ``,
    `## Opportunities`,
    ``,
  ];

  if (report.opportunities.length === 0) {
    lines.push(`No opportunities.`);
    return lines.join("\n");
  }

  for (const opportunity of report.opportunities) {
    const { matched } = opportunity;
    lines.push(
      `### ${matched.series.teamA.name} vs ${matched.series.teamB.name}`,
      `- Decision: ${opportunity.decision}`,
      `- Pick: ${matched.market.teamName}`,
      `- Event: ${matched.series.eventName}`,
      `- Confidence: ${matched.confidence} (${matched.confidenceReason})`,
      `- Model Probability: ${(opportunity.modelProbability * 100).toFixed(1)}%`,
      `- Market Probability: ${(matched.market.impliedProbability * 100).toFixed(1)}%`,
      `- Edge: ${(opportunity.edge * 100).toFixed(1)}%`,
      `- Odds: ${matched.market.decimalOdds.toFixed(3)}`,
      `- Stake: $${opportunity.finalStakeUsd.toFixed(2)}`,
      `- Notes: ${opportunity.notes.join("; ") || "none"}`,
      ``,
    );
  }

  return lines.join("\n");
}
