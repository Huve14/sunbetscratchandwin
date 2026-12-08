import { cookies } from 'next/headers';
import { callScratchApi } from '@/lib/supabase-edge';
import type { AdminDashboardData } from '@/lib/admin-types';
import { venueLabel } from '@/lib/venue-label';

export const ADMIN_COOKIE = 'sunbet_admin_session';

export async function getAdminDashboard(exportMode = false) {
  const cookieStore = await cookies();
  const session = cookieStore.get(ADMIN_COOKIE)?.value;
  if (!session) return null;

  const { dashboard } = await callScratchApi<{ dashboard: AdminDashboardData }>({
    action: exportMode ? 'admin-export' : 'admin-dashboard',
    session,
  });
  return {
    ...dashboard,
    stores: dashboard.stores.map((store) => ({ ...store, name: venueLabel(store.name) })),
    footTraffic: dashboard.footTraffic.map((store) => ({ ...store, name: venueLabel(store.name) })),
    recentEntries: dashboard.recentEntries.map((entry) => ({ ...entry, store: venueLabel(entry.store) })),
  };
}
