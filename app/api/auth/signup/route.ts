import { NextResponse } from "next/server";
import { createSessionToken, hashPassword, sessionCookieOptions, SESSION_COOKIE } from "@/lib/auth";
import { first, newId, nowISO, run } from "@/lib/db";
import { handleApiError, jsonError, readJSON } from "@/lib/api";

type Body = {
  fullName?: string;
  rollNumber?: string;
  course?: string;
  collegeName?: string;
  currentSemester?: string;
  email?: string;
  password?: string;
};

export async function POST(req: Request) {
  try {
    const body = await readJSON<Body>(req);
    const email = String(body.email ?? "").trim().toLowerCase();
    const password = String(body.password ?? "");
    const fullName = String(body.fullName ?? "").trim();
    const rollNumber = String(body.rollNumber ?? "").trim();
    const course = String(body.course ?? "").trim();
    const collegeName = String(body.collegeName ?? "").trim();
    const currentSemester = String(body.currentSemester ?? "").trim();

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return jsonError("Enter a valid email address.");
    if (password.length < 8) return jsonError("Your password needs at least 8 characters.");
    if (!fullName) return jsonError("Please add your full name.");
    if (!rollNumber) return jsonError("Please add your roll number.");
    if (!course) return jsonError("Please add your course.");
    if (!collegeName) return jsonError("Please add your college or university.");
    if (!currentSemester) return jsonError("Please add your current year or semester.");

    const existing = await first<{ id: string }>(`SELECT id FROM users WHERE email = ?`, [email]);
    if (existing) return jsonError("An account already exists for this email. Try signing in.", 409);

    const userId = newId("usr");
    const passwordHash = await hashPassword(password);
    await run(`INSERT INTO users (id, email, password_hash, created_at) VALUES (?, ?, ?, ?)`, [
      userId,
      email,
      passwordHash,
      nowISO(),
    ]);
    await run(
      `INSERT INTO profiles (user_id, full_name, roll_number, course, college_name, current_year, current_semester, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        userId,
        fullName,
        rollNumber,
        course,
        collegeName,
        currentSemester,
        currentSemester,
        nowISO(),
      ],
    );

    const token = await createSessionToken(userId);
    const res = NextResponse.json({ ok: true, onboarded: false });
    res.cookies.set(SESSION_COOKIE, token, sessionCookieOptions());
    return res;
  } catch (err) {
    return handleApiError(err);
  }
}
