import { NextResponse } from 'next/server';
import { ScratchApiError } from '@/lib/supabase-edge';
import { getAdminDashboard } from '@/lib/admin-session';

function csvCell(value: string | number | null) {
  const text = value === null ? '' : String(value);
  return `"${text.replaceAll('"', '""')}"`;
}

export async function GET() {
  try {
    const dashboard = await getAdminDashboard(true);
    if (!dashboard) return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });

    const header = [
      'Entry Date', 'First Name', 'Last Name', 'Mobile', 'Email', 'Store', 'Deposit Amount',
      'Deposit Tier', 'Result', 'Claim Code', 'Status', 'Selected At', 'Revealed At', 'Claimed At',
    ];
    const rows = dashboard.recentEntries.map((entry) => [
      entry.createdAt, entry.firstName, entry.lastName, entry.mobile, entry.email, entry.store,
      entry.purchaseAmount, entry.prizeTier, entry.prizeName, entry.claimCode, entry.status,
      entry.selectedAt, entry.revealedAt, entry.claimedAt,
    ]);
    const csv = [header, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n');
    const date = new Date().toISOString().slice(0, 10);
    return new NextResponse(`\uFEFF${csv}`, {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="sunbet-scratch-entries-${date}.csv"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (error) {
    const status = error instanceof ScratchApiError ? error.status : 500;
    return NextResponse.json({ error: status === 401 ? 'Your admin session has expired.' : 'Export could not be created.' }, { status });
  }
}
