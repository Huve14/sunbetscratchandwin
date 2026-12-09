import type { AdminDashboardData } from './admin-types';

const dayFormat = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Africa/Johannesburg', year: 'numeric', month: '2-digit', day: '2-digit',
});

export function reportingDay(value: Date | string = new Date()) {
  return dayFormat.format(typeof value === 'string' ? new Date(value) : value);
}

export function validReportingDay(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + 'T00:00:00Z');
  return !Number.isNaN(+date) && date.toISOString().slice(0, 10) === value;
}

export function previousReportingDay(today: string) {
  const date = new Date(today + 'T00:00:00Z');
  date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString().slice(0, 10);
}

/** Report on the cohort of entries created during this Johannesburg calendar day. */
export function summarizeAdminDay(data: AdminDashboardData, date: string, exportMode = false): AdminDashboardData {
  const entries = data.recentEntries.filter((entry) => reportingDay(entry.createdAt) === date);
  const dailyCount = data.dailyEntries.find((point) => point.date === date)?.entries;
  const complete = data.summary.totalEntries === data.recentEntries.length
    || (dailyCount !== undefined && dailyCount === entries.length)
    || data.recentEntries.some((entry) => reportingDay(entry.createdAt) < date);
  if (!complete) throw new Error('The selected day exceeds the available reporting window.');

  const totals = (rows: typeof entries) => {
    const purchaseValue = Math.round(rows.reduce((sum, row) => sum + row.purchaseAmount, 0) * 100) / 100;
    return { entries: rows.length, purchaseValue };
  };
  const total = totals(entries);
  const today = reportingDay(data.generatedAt);
  const countTier = (rows: typeof entries, tier: string) => rows.filter((row) => row.prizeTier === tier).length;
  const stores = Array.from(new Map<string, { name: string; active: boolean }>([
    ...entries.map((row) => [row.store, {name: row.store, active: false}] as const),
    ...data.stores.map((row) => [row.name, {name: row.name, active: row.active}] as const),
  ]).values()).map((store) => {
    const rows = entries.filter((row) => row.store === store.name);
    return { ...store, ...totals(rows), gold: countTier(rows, 'gold'), silver: countTier(rows, 'silver'), bronze: countTier(rows, 'bronze') };
  }).sort((a, b) => b.entries - a.entries || a.name.localeCompare(b.name));
  const selected = entries.filter((row) => row.selectedAt).length;
  const revealed = entries.filter((row) => row.revealedAt).length;
  const claimed = entries.filter((row) => row.claimedAt).length;
  return {
    ...data,
    summary: {
      totalEntries: total.entries, entriesToday: date === today ? total.entries : 0,
      uniqueCustomers: new Set(entries.map((row) => row.mobile)).size,
      purchaseValue: total.purchaseValue, averagePurchase: total.entries ? total.purchaseValue / total.entries : 0,
      selected, revealed, claimed, claimRate: revealed ? Math.round(claimed / revealed * 1000) / 10 : 0,
    },
    stores,
    footTraffic: stores.map((store) => ({
      name: store.name, active: store.active, totalEntries: store.entries,
      entriesToday: date === today ? store.entries : 0, entriesLast7Days: 0,
      purchaseValue: store.purchaseValue, averagePurchase: store.entries ? store.purchaseValue / store.entries : 0,
      trafficShare: total.entries ? Math.round(store.entries / total.entries * 1000) / 10 : 0,
      dailyEntries: [{ date, entries: store.entries, purchaseValue: store.purchaseValue }],
    })),
    dailyEntries: [{ date, ...total }],
    prizeTiers: data.prizeTiers.map((tier) => ({
      ...tier, awardedQuantity: countTier(entries.filter((row) => row.selectedAt), tier.tier),
    })),
    recentEntries: exportMode ? entries : entries.slice(0, 100),
  };
}
