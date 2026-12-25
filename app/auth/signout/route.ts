import { revalidatePath } from 'next/cache';
import { type NextRequest, NextResponse } from 'next/server';
import { GUEST_COOKIE_NAME } from '@/lib/demo-data';
import { createClient } from '@/utils/supabase/server';

export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();

  if (data?.claims) {
    await supabase.auth.signOut();
  }

  revalidatePath('/', 'layout');
  const response = NextResponse.redirect(new URL('/login', request.url), {
    status: 302,
  });
  response.cookies.delete(GUEST_COOKIE_NAME);
  return response;
}
