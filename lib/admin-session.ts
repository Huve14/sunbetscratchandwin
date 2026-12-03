import { cookies } from 'next/headers';
import { callScratchApi } from '@/lib/supabase-edge';
import type { AdminDashboardData } from '@/lib/admin-types';

export const ADMIN_COOKIE = 'sunbet_admin_session';

export async function getAdminDashboard(exportMode = false) {
  const cookieStore = await cookies();
  const session = cookieStore.get(ADMIN_COOKIE)?.value;
  if (!session) return null;

  const result = await callScratchApi<{ dashboard: AdminDashboardData }>({
    action: exportMode ? 'admin-export' : 'admin-dashboard',
    session,
  });
  return result.dashboard;
}
