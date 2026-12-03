import { NextResponse } from 'next/server';
import { callScratchApi, ScratchApiError } from '@/lib/supabase-edge';

type RevealResponse = {
  prize: {
    tier: 'gold' | 'silver' | 'bronze';
    name: string;
    description: string;
    isWinner: boolean;
    claimCode: string;
  };
};

export async function POST(_: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const result = await callScratchApi<RevealResponse>({ action: 'reveal', playId: id });
    return NextResponse.json(result);
  } catch (error) {
    const status = error instanceof ScratchApiError ? error.status : 500;
    const message = error instanceof Error ? error.message : 'Your result could not be revealed.';
    return NextResponse.json({ error: message }, { status });
  }
}
