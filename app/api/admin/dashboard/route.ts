import { NextResponse } from 'next/server';
import { ScratchApiError } from '@/lib/supabase-edge';
import { validReportingDay } from '@/lib/admin-day';
import { getAdminDashboard } from '@/lib/admin-session';

export async function GET(request: Request) {
  const day = new URL(request.url).searchParams.get('date');
  if (day !== null && !validReportingDay(day)) {
    return NextResponse.json({ error: 'Choose a valid date.' }, { status: 400 });
  }
  try {
    const dashboard = await getAdminDashboard(false, day ?? undefined);
    if (!dashboard) return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
    return NextResponse.json({ dashboard }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    const status = error instanceof ScratchApiError ? error.status : error instanceof Error && error.message === 'The selected day exceeds the available reporting window.' ? 422 : 500;
    return NextResponse.json(
      { error: status === 401 ? 'Your admin session has expired.' : status === 422 ? 'The selected day exceeds the available reporting window.' : 'Dashboard data could not be loaded.' },
      { status },
    );
  }
}
