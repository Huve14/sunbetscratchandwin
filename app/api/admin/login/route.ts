import { NextResponse } from 'next/server';
import { callScratchApi, ScratchApiError } from '@/lib/supabase-edge';
import { ADMIN_COOKIE } from '@/lib/admin-session';

type LoginResponse = { session: string; expiresIn: number };

export async function POST(request: Request) {
  try {
    const body = await request.json() as { password?: unknown };
    const password = typeof body.password === 'string' ? body.password : '';
    if (password.length > 256) return NextResponse.json({ error: 'Invalid password.' }, { status: 400 });

    const result = await callScratchApi<LoginResponse>({ action: 'admin-login', password });
    const response = NextResponse.json({ ok: true });
    response.cookies.set(ADMIN_COOKIE, result.session, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'strict',
      path: '/',
      maxAge: result.expiresIn,
    });
    response.headers.set('Cache-Control', 'no-store');
    return response;
  } catch (error) {
    const status = error instanceof ScratchApiError ? error.status : 500;
    const message = status === 401 ? 'Incorrect admin password.' : 'Admin sign-in is temporarily unavailable.';
    return NextResponse.json({ error: message }, { status });
  }
}
