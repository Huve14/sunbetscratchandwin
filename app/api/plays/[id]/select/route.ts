import { NextResponse } from 'next/server';
import { callScratchApi, ScratchApiError } from '@/lib/supabase-edge';

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const { cardChoice } = await request.json() as { cardChoice?: number };
    const result = await callScratchApi<{ ok: boolean }>({ action: 'select', playId: id, cardChoice });
    return NextResponse.json(result);
  } catch (error) {
    const status = error instanceof ScratchApiError ? error.status : 500;
    const message = error instanceof Error ? error.message : 'That card could not be selected.';
    return NextResponse.json({ error: message }, { status });
  }
}
