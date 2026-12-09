import { NextResponse } from 'next/server';
import { callScratchApi, ScratchApiError } from '@/lib/supabase-edge';
import { MINIMUM_DEPOSIT } from '@/lib/deposit-tiers';

type EntryResponse = { playId: string };

export async function POST(request: Request) {
  try {
    const entry = await request.json() as Record<string, unknown>;
    const amount = entry.depositAmount ?? entry.purchaseAmount;
    if ((typeof amount !== 'number' && typeof amount !== 'string') || !/^\d{1,10}(\.\d{1,2})?$/.test(String(amount).trim())) {
      return NextResponse.json({ error: 'Enter a valid deposit amount in rand.' }, { status: 400 });
    }
    const depositAmount = Number(amount);
    if (depositAmount !== 0 && depositAmount < MINIMUM_DEPOSIT) {
      return NextResponse.json({ error: 'Enter R0 for a recorded visit, or R50 or more to play.' }, { status: 400 });
    }
    const result = await callScratchApi<EntryResponse>({
      action: 'entry',
      firstName: entry.firstName,
      lastName: entry.lastName,
      mobile: entry.mobile,
      email: entry.email,
      store: entry.store,
      purchaseAmount: depositAmount,
      consent: entry.consent,
      requestId: entry.requestId,
    });
    return NextResponse.json({ ...result, eligibleToPlay: depositAmount > 0 }, { status: 201 });
  } catch (error) {
    const status = error instanceof ScratchApiError ? error.status : 500;
    const message = error instanceof Error ? error.message : 'We could not start this entry.';
    return NextResponse.json({ error: message }, { status });
  }
}
