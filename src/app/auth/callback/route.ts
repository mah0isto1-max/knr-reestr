import { NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get('code');

  if (!code) {
    return NextResponse.redirect(`${origin}/login?error=discord_no_code`);
  }

  const supabase = await createServerSupabaseClient();
  const { error } = await supabase.auth.exchangeCodeForSession(code);

  if (error) {
    return NextResponse.redirect(`${origin}/login?error=discord_auth_failed`);
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.redirect(`${origin}/login?error=discord_no_user`);
  }

  const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
  const discordId = String(meta.provider_id || meta.sub || '').trim();
  const discordUsername = String(
    meta.full_name || meta.user_name || meta.name || meta.preferred_username || ''
  ).trim();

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
      return NextResponse.redirect(`${origin}/`);
    }
  } catch {
    // Fallback to pending screen
  }

  return NextResponse.redirect(`${origin}/pending`);
}
