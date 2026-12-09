import { NextResponse } from 'next/server';
import { ScratchApiError } from '@/lib/supabase-edge';
import { reportingDay, validReportingDay } from '@/lib/admin-day';
import { getAdminDashboard } from '@/lib/admin-session';

function csvCell(value: string | number | null) {
  const text = value === null ? '' : String(value);
  return `"${text.replaceAll('"', '""')}"`;
}

export async function GET(request: Request) {
  const day = new URL(request.url).searchParams.get('date');
  if (day !== null && !validReportingDay(day)) {
    return NextResponse.json({ error: 'Choose a valid date.' }, { status: 400 });
  }
  try {
    const dashboard = await getAdminDashboard(true, day ?? undefined);
    if (!dashboard) return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });

    const header = [
      'Entry Date', 'First Name', 'Last Name', 'Mobile', 'Email', 'Store', 'Deposit Amount',
      'Deposit Tier', 'Result', 'Claim Code', 'Status', 'Selected At', 'Revealed At', 'Claimed At',
    ];
    const rows = dashboard.recentEntries.map((entry) => [
      entry.createdAt, entry.firstName, entry.lastName, entry.mobile, entry.email, entry.store,
      entry.purchaseAmount, entry.prizeTier, entry.prizeName, entry.claimCode, entry.purchaseAmount === 0 ? 'visit_only' : entry.status,
      entry.selectedAt, entry.revealedAt, entry.claimedAt,
    ]);
    const csv = [header, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n');
    const date = day ?? reportingDay();
    return new NextResponse(`\uFEFF${csv}`, {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="sunbet-scratch-entries-${date}.csv"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (error) {
    const status = error instanceof ScratchApiError ? error.status : error instanceof Error && error.message === 'The selected day exceeds the available reporting window.' ? 422 : 500;
    return NextResponse.json({ error: status === 401 ? 'Your admin session has expired.' : status === 422 ? 'The selected day exceeds the available reporting window.' : 'Export could not be created.' }, { status });
  }
}
