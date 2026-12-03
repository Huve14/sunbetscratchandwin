import { NextResponse } from 'next/server';
import { callScratchApi } from '@/lib/supabase-edge';

export async function GET() {
  try {
    const config = await callScratchApi({ action: 'config' });
    return NextResponse.json(config, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return NextResponse.json({ error: 'Campaign settings are unavailable.' }, { status: 503 });
  }
}
