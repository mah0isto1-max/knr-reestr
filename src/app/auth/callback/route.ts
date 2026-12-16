import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';

export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get('code');
  const nextParam = searchParams.get('next') || '';
  const safeNext =
    nextParam.startsWith('/') && !nextParam.startsWith('//') ? nextParam : '';
  const oauthError = searchParams.get('error_description') || searchParams.get('error');

  if (oauthError) {
    return NextResponse.redirect(
      `${origin}/login?error=${encodeURIComponent(oauthError)}`
    );
  }

  if (!code) {
    return NextResponse.redirect(
      `${origin}/login?error=${encodeURIComponent('Discord не вернул код авторизации')}`
    );
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;

  const cookiesToApply: { name: string; value: string; options: CookieOptions }[] = [];

  const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet: { name: string; value: string; options: CookieOptions }[]) {
        cookiesToApply.push(...cookiesToSet);
      },
    },
  });

  const { error } = await supabase.auth.exchangeCodeForSession(code);

  if (error) {
    return NextResponse.redirect(
      `${origin}/login?error=${encodeURIComponent(error.message)}`
    );
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.redirect(
      `${origin}/login?error=${encodeURIComponent('Не удалось получить сессию Discord')}`
    );
  }

  const discordIdentity = user.identities?.find((i) => i.provider === 'discord');
  const idData = (discordIdentity?.identity_data ?? {}) as Record<string, unknown>;
  const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
  const discordId = String(
    idData.provider_id || idData.sub || discordIdentity?.id || meta.provider_id || meta.sub || ''
  ).trim();
  const discordUsername = String(
    idData.full_name ||
      idData.user_name ||
      idData.name ||
      idData.preferred_username ||
      meta.full_name ||
      meta.user_name ||
      meta.name ||
      meta.preferred_username ||
      ''
  ).trim();

  let redirectPath = '/pending';

  try {
    const admin = createAdminClient();
    const { data: existingProfile } = await admin
      .from('profiles')
      .select('id, discord_id, discord_username')
      .eq('id', user.id)
      .maybeSingle();

    if (existingProfile) {
      if (
        (discordId && existingProfile.discord_id !== discordId) ||
        (discordUsername && existingProfile.discord_username !== discordUsername)
      ) {
        await admin
          .from('profiles')
          .update({
            discord_id: discordId || existingProfile.discord_id,
            discord_username: discordUsername || existingProfile.discord_username,
          })
          .eq('id', user.id);
      }
      redirectPath = safeNext || '/';
    }
  } catch {
    redirectPath = '/pending';
  }

  const response = NextResponse.redirect(`${origin}${redirectPath}`);
  for (const { name, value, options } of cookiesToApply) {
    response.cookies.set(name, value, options);
  }
  return response;
}
