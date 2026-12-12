import { NextResponse } from "next/server";
import { hashOpaqueToken } from "@/lib/auth";
import { first, newId, nowISO, run } from "@/lib/db";
import { emailConfigured, sendPasswordResetEmail } from "@/lib/email";
import { handleApiError, jsonError, readJSON } from "@/lib/api";

const TOKEN_MINUTES = 60;
const MAX_PER_HOUR = 5;

/** Absolute origin used inside the emailed link. */
function originFor(req: Request): string {
  const configured = process.env.APP_ORIGIN?.trim();
  if (configured) return configured.replace(/\/+$/, "");
  const origin = req.headers.get("origin");
  if (origin) return origin.replace(/\/+$/, "");
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  if (host) {
    const proto = req.headers.get("x-forwarded-proto") ?? (host.startsWith("localhost") || host.startsWith("127.") ? "http" : "https");
    return `${proto}://${host}`;
  }
  return new URL(req.url).origin;
}

export async function POST(req: Request) {
  try {
    const body = await readJSON<{ email?: string }>(req);
    const email = String(body.email ?? "").trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return jsonError("Enter a valid email address.");

    // Same answer whether or not the account exists, so this can't be used to
    // discover which emails are registered.
    const generic = "If an account exists for that email, a reset link is on its way.";

    const user = await first<{ id: string }>(`SELECT id FROM users WHERE email = ?`, [email]);
    if (!user) return NextResponse.json({ ok: true, message: generic });

    const hourAgo = new Date(Date.now() - 3600_000).toISOString();
    const recent = await first<{ c: number }>(
      `SELECT COUNT(*) AS c FROM password_resets WHERE user_id = ? AND created_at > ?`,
      [user.id, hourAgo],
    );
    if (Number(recent?.c ?? 0) >= MAX_PER_HOUR) {
      return NextResponse.json({
        ok: true,
        message: "You've already asked for several reset links. Please wait an hour, then try again.",
      });
    }

    const tokenBytes = crypto.getRandomValues(new Uint8Array(32));
    const token = Array.from(tokenBytes)
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
    const expires = new Date(Date.now() + TOKEN_MINUTES * 60000).toISOString();

    // Any earlier unused link stops working as soon as a new one is requested.
    await run(`UPDATE password_resets SET used_at = ? WHERE user_id = ? AND used_at IS NULL`, [
      nowISO(),
      user.id,
    ]);
    await run(
      `INSERT INTO password_resets (id, user_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?)`,
      [newId("rst"), user.id, await hashOpaqueToken(token), expires, nowISO()],
    );

    const resetUrl = `${originFor(req)}/reset-password?token=${token}`;
    let delivered = false;
    if (emailConfigured()) {
      try {
        delivered = await sendPasswordResetEmail(email, resetUrl);
      } catch (err) {
        console.error("password reset email failed", err);
        return NextResponse.json(
          { error: "We couldn't send the reset email just now. Please try again in a minute." },
          { status: 502 },
        );
      }
    }

    // Without an email provider there is no way to deliver the link. In local
    // development we hand the link straight back so recovery still works; a
    // production deployment never echoes the token and says so plainly.
    const exposeLink = !emailConfigured() && process.env.NODE_ENV !== "production";

    return NextResponse.json({
      ok: true,
      message: exposeLink
        ? "Email delivery isn't configured here, so here's your reset link directly."
        : generic,
      delivered,
      emailConfigured: emailConfigured(),
      resetUrl: exposeLink ? resetUrl : undefined,
      expiresInMinutes: TOKEN_MINUTES,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
