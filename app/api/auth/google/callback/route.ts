import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { appEnv, first, newId, nowISO, run } from "@/lib/db";
import { createSessionToken, sessionCookieOptions, SESSION_COOKIE } from "@/lib/auth";
import { handleApiError } from "@/lib/api";

export async function GET(req: Request) {
  const requestUrl = new URL(req.url);
  const origin = requestUrl.origin;
  try {
    const env = await appEnv();
    if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) {
      return NextResponse.redirect(`${origin}/login?error=google_not_configured`);
    }
    const code = requestUrl.searchParams.get("code");
    const state = requestUrl.searchParams.get("state");
    const store = await cookies();
    const expected = store.get("acadly_oauth_state")?.value;
    if (!code || !state || !expected || state !== expected) {
      return NextResponse.redirect(`${origin}/login?error=google_state`);
    }

    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: env.GOOGLE_CLIENT_ID,
        client_secret: env.GOOGLE_CLIENT_SECRET,
        redirect_uri: `${origin}/api/auth/google/callback`,
        grant_type: "authorization_code",
      }),
    });
    if (!tokenRes.ok) {
      return NextResponse.redirect(`${origin}/login?error=google_token`);
    }
    const tokens = (await tokenRes.json()) as { access_token?: string };
    if (!tokens.access_token) return NextResponse.redirect(`${origin}/login?error=google_token`);

    const infoRes = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
      headers: { Authorization: `Bearer ${tokens.access_token}` },
    });
    if (!infoRes.ok) return NextResponse.redirect(`${origin}/login?error=google_profile`);
    const info = (await infoRes.json()) as { sub: string; email?: string; name?: string };
    if (!info.email) return NextResponse.redirect(`${origin}/login?error=google_email`);

    const email = info.email.toLowerCase();
    const existing = await first<{ id: string; google_sub: string | null }>(
      `SELECT id, google_sub FROM users WHERE google_sub = ? OR email = ? LIMIT 1`,
      [info.sub, email],
    );
    let userId: string;
    if (existing) {
      userId = existing.id;
      if (!existing.google_sub) {
        await run(`UPDATE users SET google_sub = ? WHERE id = ?`, [info.sub, userId]);
      }
    } else {
      userId = newId("usr");
      await run(`INSERT INTO users (id, email, google_sub, created_at) VALUES (?, ?, ?, ?)`, [
        userId,
        email,
        info.sub,
        nowISO(),
      ]);
      await run(
        `INSERT INTO profiles (user_id, full_name, created_at) VALUES (?, ?, ?)`,
        [userId, info.name ?? "", nowISO()],
      );
    }

    const profile = await first<{ onboarded_at: string | null }>(
      `SELECT onboarded_at FROM profiles WHERE user_id = ?`,
      [userId],
    );
    const token = await createSessionToken(userId);
    const res = NextResponse.redirect(`${origin}${profile?.onboarded_at ? "/dashboard" : "/onboarding"}`);
    res.cookies.set(SESSION_COOKIE, token, sessionCookieOptions());
    res.cookies.set("acadly_oauth_state", "", { path: "/", maxAge: 0 });
    return res;
  } catch (err) {
    return handleApiError(err);
  }
}
