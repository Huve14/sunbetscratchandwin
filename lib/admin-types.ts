export type AdminSummary = {
  totalEntries: number;
  entriesToday: number;
  uniqueCustomers: number;
  purchaseValue: number;
  averagePurchase: number;
  selected: number;
  revealed: number;
  claimed: number;
  claimRate: number;
};

export type AdminPrizeTier = {
  prizeCode: string;
  tier: 'gold' | 'silver' | 'bronze';
  name: string;
  totalQuantity: number;
  remainingQuantity: number;
  awardedQuantity: number;
  weekendLimit: number;
  weekendAwarded: number;
};

export type AdminStore = {
  name: string;
  active: boolean;
  entries: number;
  purchaseValue: number;
  gold: number;
  silver: number;
  bronze: number;
};

export type AdminDailyEntry = {
  date: string;
  entries: number;
  purchaseValue: number;
};

export type AdminStoreTraffic = {
  name: string;
  active: boolean;
  totalEntries: number;
  entriesToday: number;
  entriesLast7Days: number;
  purchaseValue: number;
  averagePurchase: number;
  trafficShare: number;
  dailyEntries: AdminDailyEntry[];
};

export type AdminEntry = {
  id: string;
  firstName: string;
  lastName: string;
  mobile: string;
  email: string | null;
  store: string;
  purchaseAmount: number;
  prizeName: string | null;
  prizeTier: 'gold' | 'silver' | 'bronze' | null;
  claimCode: string | null;
  createdAt: string;
  selectedAt: string | null;
  revealedAt: string | null;
  claimedAt: string | null;
  status: 'entered' | 'selected' | 'revealed' | 'claimed';
};

export type AdminDashboardData = {
  generatedAt: string;
  campaign: {
    name: string;
    campaignKey: string;
    status: 'draft' | 'active' | 'paused' | 'closed';
    startsAt: string | null;
    endsAt: string | null;
    inventoryFinal: boolean;
    minimumPurchaseAmount: number;
  };
  summary: AdminSummary;
  prizeTiers: AdminPrizeTier[];
  stores: AdminStore[];
  dailyEntries: AdminDailyEntry[];
  footTraffic: AdminStoreTraffic[];
  recentEntries: AdminEntry[];
};
