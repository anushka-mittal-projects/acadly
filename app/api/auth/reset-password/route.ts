import { NextResponse } from "next/server";
import {
  createSessionToken,
  destroyAllSessionsForUser,
  hashOpaqueToken,
  hashPassword,
  sessionCookieOptions,
  SESSION_COOKIE,
} from "@/lib/auth";
import { first, nowISO, run } from "@/lib/db";
import { handleApiError, jsonError, readJSON } from "@/lib/api";

export async function POST(req: Request) {
  try {
    const body = await readJSON<{ token?: string; password?: string }>(req);
    const token = String(body.token ?? "").trim();
    const password = String(body.password ?? "");
    if (!/^[a-f0-9]{64}$/i.test(token)) {
      return jsonError("This reset link is incomplete. Request a new one.", 400);
    }
    if (password.length < 8) return jsonError("Your new password needs at least 8 characters.");

    const reset = await first<{
      id: string;
      user_id: string;
      expires_at: string;
      used_at: string | null;
    }>(
      `SELECT id, user_id, expires_at, used_at FROM password_resets WHERE token_hash = ?`,
      [await hashOpaqueToken(token)],
    );
    if (!reset || reset.used_at) {
      return jsonError("This reset link has already been used. Request a new one.", 400);
    }
    if (new Date(reset.expires_at).getTime() < Date.now()) {
      await run(`UPDATE password_resets SET used_at = ? WHERE id = ?`, [nowISO(), reset.id]);
      return jsonError("This reset link has expired. Request a new one.", 400);
    }

    await run(`UPDATE users SET password_hash = ? WHERE id = ?`, [
      await hashPassword(password),
      reset.user_id,
    ]);
    await run(`UPDATE password_resets SET used_at = ? WHERE id = ?`, [nowISO(), reset.id]);
    // A reset revokes every existing session: whoever had the old password is
    // signed out everywhere.
    await destroyAllSessionsForUser(reset.user_id);

    const profile = await first<{ onboarded_at: string | null }>(
      `SELECT onboarded_at FROM profiles WHERE user_id = ?`,
      [reset.user_id],
    );
    const sessionToken = await createSessionToken(reset.user_id);
    const res = NextResponse.json({ ok: true, onboarded: Boolean(profile?.onboarded_at) });
    res.cookies.set(SESSION_COOKIE, sessionToken, sessionCookieOptions());
    return res;
  } catch (err) {
    return handleApiError(err);
  }
}
