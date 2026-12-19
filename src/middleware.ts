import { loginDestination } from '@/lib/apps';
import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Always allow public technical endpoints, OAuth callback & static assets
  if (
    pathname.startsWith('/api/health') ||
    pathname.startsWith('/api/admin/bootstrap') ||
    pathname.startsWith('/auth/callback') ||
    pathname.startsWith('/_next') ||
    pathname === '/favicon.ico'
  ) {
    return NextResponse.next();
  }

  // If Supabase redirected an OAuth callback (?code=...) to Site URL (/), forward it to /auth/callback
  if (pathname === '/' && request.nextUrl.searchParams.has('code')) {
    const url = request.nextUrl.clone();
    url.pathname = '/auth/callback';
    return NextResponse.redirect(url);
  }

  // Forward OAuth errors on / directly to /login so the user sees the exact reason
  if (
    pathname === '/' &&
    (request.nextUrl.searchParams.has('error') ||
      request.nextUrl.searchParams.has('error_description'))
  ) {
    const url = request.nextUrl.clone();
    url.pathname = '/login';
    return NextResponse.redirect(url);
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  // If Supabase env vars are not configured yet, redirect to /login setup screen
  if (!supabaseUrl || !supabaseAnonKey) {
    if (pathname !== '/login' && pathname !== '/') {
      const url = request.nextUrl.clone();
      url.pathname = '/login';
      return NextResponse.redirect(url);
    }
    return NextResponse.next();
  }

  let response = NextResponse.next({ request });

  const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet: { name: string; value: string; options: CookieOptions }[]) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, options)
        );
      },
    },
  });

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if ((!user && pathname !== '/login' && pathname !== '/') || (user && pathname === '/login')) {
    const target = loginDestination(user ? request.nextUrl.searchParams.get('next') : pathname);
    const url = new URL(user ? target : '/login', request.url);
    if (!user && target !== '/') url.searchParams.set('next', target);
    const redirect = NextResponse.redirect(url);
    // Preserve refreshed or cleared session cookies on redirects as well.
    for (const cookie of response.cookies.getAll()) redirect.cookies.set(cookie);
    return redirect;
  }

  return response;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)'],
};
