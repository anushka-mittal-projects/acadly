import { NextResponse } from "next/server";
import { createSessionToken, sessionCookieOptions, SESSION_COOKIE, verifyPassword } from "@/lib/auth";
import { first } from "@/lib/db";
import { handleApiError, jsonError, readJSON } from "@/lib/api";

export async function POST(req: Request) {
  try {
    const body = await readJSON<{ email?: string; password?: string }>(req);
    const email = String(body.email ?? "").trim().toLowerCase();
    const password = String(body.password ?? "");
    if (!email || !password) return jsonError("Enter your email and password.");

    const user = await first<{ id: string; password_hash: string | null }>(
      `SELECT id, password_hash FROM users WHERE email = ?`,
      [email],
    );
    if (!user || !(await verifyPassword(password, user.password_hash))) {
      return jsonError("That email and password don't match. Please try again.", 401);
    }

    const profile = await first<{ onboarded_at: string | null }>(
      `SELECT onboarded_at FROM profiles WHERE user_id = ?`,
      [user.id],
    );
    const token = await createSessionToken(user.id);
    const res = NextResponse.json({ ok: true, onboarded: Boolean(profile?.onboarded_at) });
    res.cookies.set(SESSION_COOKIE, token, sessionCookieOptions());
    return res;
  } catch (err) {
    return handleApiError(err);
  }
}
