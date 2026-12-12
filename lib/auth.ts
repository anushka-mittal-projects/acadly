import { cookies } from "next/headers";
import { first, newId, nowISO, run } from "./db";
import type { Profile, SessionUser } from "./types";

export const SESSION_COOKIE = "acadly_session";
const SESSION_DAYS = 30;

function b64(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}

function fromB64(value: string): Uint8Array {
  const raw = atob(value);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

async function pbkdf2(password: string, salt: Uint8Array, iterations: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt: salt as unknown as BufferSource, iterations, hash: "SHA-256" },
    key,
    256,
  );
  return new Uint8Array(bits);
}

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iterations = 120000;
  const hash = await pbkdf2(password, salt, iterations);
  return `pbkdf2$${iterations}$${b64(salt)}$${b64(hash)}`;
}

export async function verifyPassword(password: string, stored: string | null): Promise<boolean> {
  if (!stored) return false;
  const [algo, iterStr, saltB64, hashB64] = stored.split("$");
  if (algo !== "pbkdf2") return false;
  const iterations = Number(iterStr) || 120000;
  const expected = fromB64(hashB64);
  const actual = await pbkdf2(password, fromB64(saltB64), iterations);
  if (actual.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < actual.length; i++) diff |= actual[i] ^ expected[i];
  return diff === 0;
}

export async function hashOpaqueToken(value: string): Promise<string> { return sha256Hex(value); }

async function sha256Hex(value: string): Promise<string> {
  const bits = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(bits))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export async function createSessionToken(userId: string): Promise<string> {
  const tokenBytes = crypto.getRandomValues(new Uint8Array(32));
  const token = Array.from(tokenBytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  const expires = new Date(Date.now() + SESSION_DAYS * 86400000).toISOString();
  await run(
    `INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?)`,
    [newId("ses"), userId, await sha256Hex(token), expires, nowISO()],
  );
  return token;
}

export function sessionCookieOptions() {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_DAYS * 86400,
  };
}

function mapProfile(row: Record<string, unknown>, userId: string): Profile {
  return {
    userId,
    fullName: String(row.full_name ?? ""),
    rollNumber: String(row.roll_number ?? ""),
    course: String(row.course ?? ""),
    collegeName: String(row.college_name ?? ""),
    currentYear: String(row.current_year ?? ""),
    currentSemester: String(row.current_semester ?? ""),
    onboardedAt: (row.onboarded_at as string | null) ?? null,
    notifyChat: Number(row.notify_chat ?? 1) === 1,
    notifyBrowser: Number(row.notify_browser ?? 1) === 1,
    notifyAssignments: Number(row.notify_assignments ?? 1) === 1,
    notifyExams: Number(row.notify_exams ?? 1) === 1,
  };
}

export async function getUserBySessionToken(token: string | undefined): Promise<SessionUser | null> {
  if (!token) return null;
  const hash = await sha256Hex(token);
  const session = await first<{ user_id: string; expires_at: string }>(
    `SELECT user_id, expires_at FROM sessions WHERE token_hash = ?`,
    [hash],
  );
  if (!session) return null;
  if (new Date(session.expires_at).getTime() < Date.now()) {
    await run(`DELETE FROM sessions WHERE token_hash = ?`, [hash]);
    return null;
  }
  const user = await first<{ id: string; email: string }>(
    `SELECT id, email FROM users WHERE id = ?`,
    [session.user_id],
  );
  if (!user) return null;
  const profileRow = await first<Record<string, unknown>>(
    `SELECT * FROM profiles WHERE user_id = ?`,
    [user.id],
  );
  return {
    id: user.id,
    email: user.email,
    profile: profileRow
      ? mapProfile(profileRow, user.id)
      : mapProfile({}, user.id),
  };
}

export async function currentUser(): Promise<SessionUser | null> {
  const store = await cookies();
  return getUserBySessionToken(store.get(SESSION_COOKIE)?.value);
}

export async function destroyCurrentSession(): Promise<void> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (!token) return;
  await run(`DELETE FROM sessions WHERE token_hash = ?`, [await sha256Hex(token)]);
}

export async function destroyAllSessionsForUser(userId: string): Promise<void> {
  await run(`DELETE FROM sessions WHERE user_id = ?`, [userId]);
}

export function isOnboarded(user: SessionUser): boolean {
  return Boolean(user.profile.onboardedAt) && user.profile.fullName.length > 0;
}
