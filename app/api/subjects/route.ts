import { NextResponse } from "next/server";
import { first, newId, nowISO, run } from "@/lib/db";
import { listSubjects, resolveSubject } from "@/lib/queries";
import { handleApiError, jsonError, readJSON, requireApiUser, unauthorized } from "@/lib/api";

export async function GET() {
  try {
    const user = await requireApiUser();
    if (!user) return unauthorized();
    return NextResponse.json({ subjects: await listSubjects(user.id) });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: Request) {
  try {
    const user = await requireApiUser();
    if (!user) return unauthorized();
    const body = await readJSON<{ names?: string[]; name?: string }>(req);
    const names = body.names ?? (body.name ? [body.name] : []);
    const cleaned = names.map((n) => String(n).trim()).filter(Boolean);
    if (!cleaned.length) return jsonError("Add at least one subject name.");
    const created = [];
    for (const name of cleaned.slice(0, 30)) {
      created.push(await resolveSubject(user.id, name, true));
    }
    return NextResponse.json({ ok: true, subjects: await listSubjects(user.id), created });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(req: Request) {
  try {
    const user = await requireApiUser();
    if (!user) return unauthorized();
    const body = await readJSON<{ id?: string; name?: string }>(req);
    const name = String(body.name ?? "").trim();
    if (!body.id || !name) return jsonError("A subject id and a new name are required.");
    const existing = await first<{ id: string }>(
      `SELECT id FROM subjects WHERE user_id = ? AND LOWER(name) = LOWER(?) AND id <> ?`,
      [user.id, name, body.id],
    );
    if (existing) return jsonError("You already have a subject with that name.", 409);
    await run(`UPDATE subjects SET name = ? WHERE id = ? AND user_id = ?`, [name, body.id, user.id]);
    return NextResponse.json({ ok: true, subjects: await listSubjects(user.id) });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(req: Request) {
  try {
    const user = await requireApiUser();
    if (!user) return unauthorized();
    const id = new URL(req.url).searchParams.get("id");
    if (!id) return jsonError("A subject id is required.");
    const subject = await first<{ id: string }>(
      `SELECT id FROM subjects WHERE id = ? AND user_id = ?`,
      [id, user.id],
    );
    if (!subject) return jsonError("Subject not found.", 404);
    await run(`UPDATE notes SET subject_id = NULL WHERE subject_id = ? AND owner_id = ?`, [id, user.id]);
    await run(`UPDATE assignments SET subject_id = NULL WHERE subject_id = ? AND user_id = ?`, [id, user.id]);
    await run(`DELETE FROM subjects WHERE id = ? AND user_id = ?`, [id, user.id]);
    return NextResponse.json({ ok: true, subjects: await listSubjects(user.id) });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PUT(req: Request) {
  // Convenience alias used by the onboarding flow.
  try {
    const user = await requireApiUser();
    if (!user) return unauthorized();
    const body = await readJSON<{ names?: string[] }>(req);
    const names = (body.names ?? []).map((n) => String(n).trim()).filter(Boolean);
    if (!names.length) return jsonError("Add at least one subject name.");
    for (const name of names.slice(0, 30)) await resolveSubject(user.id, name, true);
    await run(`UPDATE profiles SET onboarded_at = ? WHERE user_id = ? AND onboarded_at IS NULL`, [
      nowISO(),
      user.id,
    ]);
    return NextResponse.json({ ok: true, subjects: await listSubjects(user.id) });
  } catch (err) {
    return handleApiError(err);
  }
}
