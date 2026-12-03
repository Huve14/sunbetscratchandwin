import { NextResponse } from 'next/server';
import { callScratchApi, ScratchApiError } from '@/lib/supabase-edge';

type EntryResponse = { playId: string };

export async function POST(request: Request) {
  try {
    const entry = await request.json() as Record<string, unknown>;
    const result = await callScratchApi<EntryResponse>({
      action: 'entry',
      firstName: entry.firstName,
      lastName: entry.lastName,
      mobile: entry.mobile,
      email: entry.email,
      store: entry.store,
      purchaseAmount: entry.purchaseAmount,
      consent: entry.consent,
      requestId: entry.requestId,
    });
    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    const status = error instanceof ScratchApiError ? error.status : 500;
    const message = error instanceof Error ? error.message : 'We could not start this entry.';
    return NextResponse.json({ error: message }, { status });
  }
}
