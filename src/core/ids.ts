const NON_ALPHANUMERIC = /[^a-z0-9]+/g;

export function slugifyPart(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(NON_ALPHANUMERIC, "-")
    .replace(/^-+|-+$/g, "");
}

export interface SeriesIdentityInput {
  eventName: string;
  scheduledDateIso: string;
  teamA: string;
  teamB: string;
  stage?: string;
}

export function makeSeriesId(input: SeriesIdentityInput): string {
  const parts = [
    slugifyPart(input.eventName),
    input.scheduledDateIso.slice(0, 10),
    slugifyPart(input.teamA),
    "vs",
    slugifyPart(input.teamB),
  ];

  if (input.stage) {
    parts.push(slugifyPart(input.stage));
  }

  return parts.filter(Boolean).join("__");
}

export function makeMarketId(venue: string, marketUrl: string, side: string): string {
  return [slugifyPart(venue), slugifyPart(marketUrl), slugifyPart(side)].join("__");
}

export function makeTradeId(seriesId: string, venue: string, side: string): string {
  return [seriesId, slugifyPart(venue), slugifyPart(side)].join("__");
}
