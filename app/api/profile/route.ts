import { NextResponse } from "next/server";
import { first, nowISO, run } from "@/lib/db";
import { handleApiError, jsonError, readJSON, requireApiUser, unauthorized } from "@/lib/api";

export async function PATCH(req: Request) {
  try {
    const user = await requireApiUser();
    if (!user) return unauthorized();
    const body = await readJSON<Record<string, unknown>>(req);

    const sets: string[] = [];
    const params: unknown[] = [];
    const map: Record<string, string> = {
      fullName: "full_name",
      rollNumber: "roll_number",
      course: "course",
      collegeName: "college_name",
      currentYear: "current_year",
      currentSemester: "current_semester",
    };
    for (const [key, column] of Object.entries(map)) {
      if (body[key] !== undefined) {
        const value = String(body[key]).trim();
        sets.push(`${column} = ?`);
        params.push(value);
      }
    }
    for (const key of ["notifyChat", "notifyBrowser", "notifyAssignments", "notifyExams"]) {
      if (body[key] !== undefined) {
        sets.push(`${key.replace(/[A-Z]/g, (m) => `_${m.toLowerCase()}`)} = ?`);
        params.push(body[key] ? 1 : 0);
      }
    }
    if (!sets.length) return jsonError("Nothing to update.");
    params.push(user.id);
    await run(`UPDATE profiles SET ${sets.join(", ")} WHERE user_id = ?`, params);

    if (body.fullName !== undefined && !String(body.fullName).trim()) {
      return jsonError("Your name can't be empty.");
    }
    const row = await first<Record<string, unknown>>(`SELECT * FROM profiles WHERE user_id = ?`, [user.id]);
    return NextResponse.json({ ok: true, profile: row, updatedAt: nowISO() });
  } catch (err) {
    return handleApiError(err);
  }
}
