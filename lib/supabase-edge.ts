export class ScratchApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'ScratchApiError';
    this.status = status;
  }
}

export async function callScratchApi<T>(payload: Record<string, unknown>): Promise<T> {
  const url = process.env.SUPABASE_URL;
  const anonKey = process.env.SUPABASE_ANON_KEY;

  if (!url || !anonKey) {
    throw new ScratchApiError('The campaign service is not configured yet.', 503);
  }

  const response = await fetch(`${url.replace(/\/$/, '')}/functions/v1/sunbet-scratch-api`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: anonKey,
      Authorization: `Bearer ${anonKey}`,
    },
    body: JSON.stringify(payload),
    cache: 'no-store',
  });

  const body = await response.json().catch(() => ({ error: 'The campaign service returned an invalid response.' })) as T & { error?: string };
  if (!response.ok) throw new ScratchApiError(body.error || 'The campaign service could not complete this request.', response.status);
  return body;
}
