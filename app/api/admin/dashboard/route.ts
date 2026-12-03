import { NextResponse } from 'next/server';
import { ScratchApiError } from '@/lib/supabase-edge';
import { getAdminDashboard } from '@/lib/admin-session';

export async function GET() {
  try {
    const dashboard = await getAdminDashboard();
    if (!dashboard) return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
    return NextResponse.json({ dashboard }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    const status = error instanceof ScratchApiError ? error.status : 500;
    return NextResponse.json(
      { error: status === 401 ? 'Your admin session has expired.' : 'Dashboard data could not be loaded.' },
      { status },
    );
  }
}
