const VENUE_LABELS: ReadonlyMap<string, string> = new Map([
  ['The Glen / Southgate', 'Southgate Mall'],
  ['Phoenix Plaza', 'Cornubia'],
]);

// Display names can change while the stored venue keys stay stable.
export function venueLabel(venue: string): string {
  return VENUE_LABELS.get(venue) ?? venue;
}
