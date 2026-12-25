import { revalidatePath } from 'next/cache';
import { type NextRequest, NextResponse } from 'next/server';
import { GUEST_COOKIE_NAME } from '@/lib/demo-data';

function enterGuestMode(request: NextRequest) {
  revalidatePath('/', 'layout');
  const response = NextResponse.redirect(new URL('/', request.url), {
    status: 302,
  });
  response.cookies.set(GUEST_COOKIE_NAME, '1', {
    path: '/',
    httpOnly: true,
    sameSite: 'lax',
    maxAge: 60 * 60 * 24, // 24h
  });
  return response;
}

export async function GET(request: NextRequest) {
  return enterGuestMode(request);
}

export async function POST(request: NextRequest) {
  return enterGuestMode(request);
}
