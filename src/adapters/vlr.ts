import { readFile } from "node:fs/promises";
import type { ValorantSeries } from "../core/types";
import { makeSeriesId } from "../core/ids";
import { fetchText } from "../core/http";
import { normalizeTeamName } from "../core/matching";

export interface VlrAdapter {
  fetchCompletedSeries(): Promise<ValorantSeries[]>;
  fetchUpcomingSeries(): Promise<ValorantSeries[]>;
}

export class UnimplementedVlrAdapter implements VlrAdapter {
  async fetchCompletedSeries(): Promise<ValorantSeries[]> {
    throw new Error("VLR adapter not implemented yet");
  }

  async fetchUpcomingSeries(): Promise<ValorantSeries[]> {
    throw new Error("VLR adapter not implemented yet");
  }
}

interface RawSeriesRow {
  sourceUrl: string;
  eventName: string;
  eventTier: string;
  stage?: string;
  scheduledStartIso: string;
  teamA: string;
  teamB: string;
  format: "bo3" | "bo5" | "unknown";
  status: "scheduled" | "live" | "completed" | "postponed" | "cancelled";
  scoreA?: number;
  scoreB?: number;
  rosterContinuity?: { label: "stable" | "uncertain" | "unknown"; reason?: string };
}

export class FixtureVlrAdapter implements VlrAdapter {
  constructor(
    private readonly completedPath: string,
    private readonly upcomingPath: string,
  ) {}

  async fetchCompletedSeries(): Promise<ValorantSeries[]> {
    return this.load(this.completedPath);
  }

  async fetchUpcomingSeries(): Promise<ValorantSeries[]> {
    return this.load(this.upcomingPath);
  }

  private async load(path: string): Promise<ValorantSeries[]> {
    const raw = JSON.parse(await readFile(path, "utf8")) as RawSeriesRow[];
    return raw.map((row) => {
      const identity = {
        eventName: row.eventName,
        scheduledDateIso: row.scheduledStartIso,
        teamA: row.teamA,
        teamB: row.teamB,
        ...(row.stage ? { stage: row.stage } : {}),
      };

      return {
        seriesId: makeSeriesId(identity),
        sourceUrl: row.sourceUrl,
        eventName: row.eventName,
        eventTier: row.eventTier,
        ...(row.stage ? { stage: row.stage } : {}),
        scheduledStartIso: row.scheduledStartIso,
        teamA: {
          name: row.teamA,
          normalizedName: normalizeTeamName(row.teamA),
        },
        teamB: {
          name: row.teamB,
          normalizedName: normalizeTeamName(row.teamB),
        },
        format: row.format,
        status: row.status,
        ...(row.scoreA !== undefined ? { scoreA: row.scoreA } : {}),
        ...(row.scoreB !== undefined ? { scoreB: row.scoreB } : {}),
        ...(row.rosterContinuity ? { rosterContinuity: row.rosterContinuity } : {}),
      };
    });
  }
}

export class LiveVlrAdapter implements VlrAdapter {
  constructor(
    private readonly upcomingUrl: string = "https://www.vlr.gg/matches",
    private readonly resultsUrl: string = "https://www.vlr.gg/matches/results",
    private readonly maxUpcomingPages: number = 4,
  ) {}

  async fetchCompletedSeries(): Promise<ValorantSeries[]> {
    return parseVlrMatches(await fetchText(this.resultsUrl), "completed");
  }

  async fetchUpcomingSeries(): Promise<ValorantSeries[]> {
    const rows: ValorantSeries[] = [];
    for (let page = 1; page <= this.maxUpcomingPages; page += 1) {
      const suffix = page === 1 ? "" : `?page=${page}`;
      rows.push(...parseVlrMatches(await fetchText(`${this.upcomingUrl}/${suffix}`.replace("/?", "?")), "scheduled"));
    }
    return dedupeSeries(rows);
  }
}

function parseVlrMatches(html: string, expectedStatus: "scheduled" | "completed"): ValorantSeries[] {
  const datedSections = [...html.matchAll(/<div class="wf-label mod-large">\s*(?<label>[^<]+?)\s*<\/div>[\s\S]*?<div class="wf-card"[\s\S]*?>(?<body>[\s\S]*?)(?=<div class="wf-label mod-large">|$)/g)];
  const rows: ValorantSeries[] = [];

  for (const section of datedSections) {
    const label = decodeHtml(section.groups?.label?.trim() ?? "");
    const body = section.groups?.body ?? "";
    const matches = [...body.matchAll(/<a href="(?<href>\/\d+\/[^"]+)" class="wf-module-item match-item[\s\S]*?<\/a>/g)];

    for (const match of matches) {
      const block = match[0];
      const href = match.groups?.href;
      if (!href) {
        continue;
      }

      const teamNames = [...block.matchAll(/<div class="match-item-vs-team-name">[\s\S]*?<div class="text-of">\s*(?:<span class="flag[^"]*"><\/span>)?\s*([^<]+?)\s*<\/div>/g)]
        .map((entry) => decodeHtml(entry[1]?.trim() ?? ""))
        .filter(Boolean);
      if (teamNames.length !== 2 || teamNames.some((name) => name.toUpperCase() === "TBD")) {
        continue;
      }
      const [teamAName, teamBName] = teamNames as [string, string];

      const eventSeries = decodeHtml(firstMatch(block, /<div class="match-item-event-series text-of">\s*([\s\S]*?)\s*<\/div>/)?.trim() ?? "");
      const eventBody = firstMatch(block, /<div class="match-item-event text-of">([\s\S]*?)<div class="match-item-icon">/) ?? "";
      const eventName = decodeHtml(
        eventBody
          .replace(/<div class="match-item-event-series text-of">[\s\S]*?<\/div>/, "")
          .replace(/<[^>]+>/g, " ")
          .replace(/\s+/g, " ")
          .trim(),
      );
      const timeText = decodeHtml(firstMatch(block, /<div class="match-item-time">\s*([\s\S]*?)\s*<\/div>/)?.trim() ?? "");
      const statusText = decodeHtml(firstMatch(block, /<div class="ml-status">([^<]+)<\/div>/)?.trim() ?? "");
      const scoreValues = [...block.matchAll(/<div class="match-item-vs-team-score[^"]*">\s*([^<\s]+)\s*<\/div>/g)]
        .map((entry) => (entry[1] ?? "").trim())
        .filter(Boolean);

      const status = inferStatus(statusText, expectedStatus);
      const scheduledStartIso = inferScheduledIso(label, timeText);
      const format = inferFormat(`${eventSeries} ${eventName}`);
      const identity = {
        eventName,
        scheduledDateIso: scheduledStartIso,
        teamA: teamAName,
        teamB: teamBName,
        ...(eventSeries ? { stage: eventSeries } : {}),
      };

      const row: ValorantSeries = {
        seriesId: makeSeriesId(identity),
        sourceUrl: `https://www.vlr.gg${href}`,
        eventName,
        eventTier: inferEventTier(eventName),
        ...(eventSeries ? { stage: eventSeries } : {}),
        scheduledStartIso,
        teamA: {
          name: teamAName,
          normalizedName: normalizeTeamName(teamAName),
        },
        teamB: {
          name: teamBName,
          normalizedName: normalizeTeamName(teamBName),
        },
        format,
        status,
        rosterContinuity: { label: "unknown" },
      };
      const scoreA = parseScore(scoreValues[0]);
      const scoreB = parseScore(scoreValues[1]);
      if (scoreA !== undefined) {
        row.scoreA = scoreA;
      }
      if (scoreB !== undefined) {
        row.scoreB = scoreB;
      }

      rows.push(row);
    }
  }

  return rows;
}

function dedupeSeries(rows: ValorantSeries[]): ValorantSeries[] {
  const seen = new Map<string, ValorantSeries>();
  for (const row of rows) {
    seen.set(row.seriesId, row);
  }
  return [...seen.values()];
}

function firstMatch(value: string, regex: RegExp): string | undefined {
  return regex.exec(value)?.[1];
}

function decodeHtml(value: string): string {
  return value
    .replace(/&ndash;/g, "-")
    .replace(/&amp;/g, "&")
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&nbsp;/g, " ")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .trim();
}

function inferStatus(statusText: string, fallback: "scheduled" | "completed"): "scheduled" | "live" | "completed" | "postponed" | "cancelled" {
  const normalized = statusText.toLowerCase();
  if (normalized.includes("live")) {
    return "live";
  }
  if (normalized.includes("completed") || normalized.includes("final")) {
    return "completed";
  }
  if (normalized.includes("postponed")) {
    return "postponed";
  }
  if (normalized.includes("cancel")) {
    return "cancelled";
  }
  return fallback;
}

function inferScheduledIso(label: string, timeText: string): string {
  const date = parseLabelDate(label) ?? new Date();
  const match = /(\d{1,2}):(\d{2})\s*(AM|PM)/i.exec(timeText);
  if (!match) {
    return date.toISOString();
  }

  let hour = Number(match[1]) % 12;
  if ((match[3] ?? "").toUpperCase() === "PM") {
    hour += 12;
  }

  date.setUTCHours(hour, Number(match[2] ?? 0), 0, 0);
  return date.toISOString();
}

function parseLabelDate(label: string): Date | undefined {
  const cleaned = label.replace(/\s+/g, " ").trim();
  const match = /([A-Za-z]{3}), ([A-Za-z]+) (\d{1,2}), (\d{4})/.exec(cleaned);
  if (!match) {
    return undefined;
  }

  const parsed = new Date(`${match[2]} ${match[3]}, ${match[4]} 00:00:00 UTC`);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed;
}

function inferFormat(value: string): "bo3" | "bo5" | "unknown" {
  const normalized = value.toLowerCase();
  if (normalized.includes("bo5")) {
    return "bo5";
  }
  if (normalized.includes("bo3")) {
    return "bo3";
  }
  return "unknown";
}

function inferEventTier(eventName: string): string {
  const normalized = eventName.toUpperCase();
  if (normalized.includes("VCT") || normalized.includes("MASTERS") || normalized.includes("CHAMPIONS")) {
    return "VCT";
  }
  if (normalized.includes("CHALLENGERS")) {
    return "VCL";
  }
  return "OTHER";
}

function parseScore(value: string | undefined): number | undefined {
  if (!value || value === "-" || value === "\u2013") {
    return undefined;
  }

  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}
