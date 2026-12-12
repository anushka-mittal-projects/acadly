import { NextResponse } from "next/server";
import { all, first, newId, nowISO, run } from "@/lib/db";
import { listEvents, mapAssignment, mapEvent } from "@/lib/queries";
import { monthRange } from "@/lib/dates";
import { handleApiError, jsonError, readJSON, requireApiUser, unauthorized } from "@/lib/api";

const TYPES = ["in_sem_exam", "end_sem_exam", "holiday", "academic_event", "other"];

export async function GET(req: Request) {
  try {
    const user = await requireApiUser();
    if (!user) return unauthorized();
    const url = new URL(req.url);
    const now = new Date();
    const year = Number(url.searchParams.get("year") ?? now.getFullYear());
    const month = Number(url.searchParams.get("month") ?? now.getMonth());
    const { from, to } = monthRange(year, month);
    const events = await listEvents(user.id, from, to);
    const rows = await all<Record<string, unknown>>(
      `SELECT a.*, s.name AS subject_name, n.id AS file_note_id FROM assignments a
       LEFT JOIN subjects s ON s.id = a.subject_id
       LEFT JOIN notes n ON n.file_key = a.file_key AND n.owner_id = a.user_id
       WHERE a.user_id = ? AND a.deadline_date >= ? AND a.deadline_date <= ?
       ORDER BY a.deadline ASC`,
      [user.id, from, to],
    );
    return NextResponse.json({ from, to, events, assignments: rows.map(mapAssignment) });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: Request) {
  try {
    const user = await requireApiUser();
    if (!user) return unauthorized();
    const body = await readJSON<Record<string, unknown>>(req);
    const title = String(body.title ?? "").trim();
    const eventDate = String(body.eventDate ?? "").trim();
    const eventType = TYPES.includes(String(body.eventType)) ? String(body.eventType) : "academic_event";
    if (!title) return jsonError("Give the event a title.");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(eventDate)) return jsonError("Pick a valid date.");

    const id = newId("evt");
    await run(
      `INSERT INTO calendar_events (id, user_id, title, event_type, event_date, description, source, uncertain, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'manual', 0, ?)`,
      [id, user.id, title, eventType, eventDate, body.description ? String(body.description) : null, nowISO()],
    );
    if (eventType === "in_sem_exam" || eventType === "end_sem_exam") {
      const existing = await first<{ id: string }>(
        `SELECT id FROM examinations WHERE user_id = ? AND LOWER(exam_name) = LOWER(?)`,
        [user.id, title],
      );
      if (existing) {
        await run(`UPDATE examinations SET exam_date = ?, exam_type = ? WHERE id = ? AND user_id = ?`, [
          eventDate,
          eventType,
          existing.id,
          user.id,
        ]);
      } else {
        await run(
          `INSERT INTO examinations (id, user_id, exam_name, exam_type, exam_date, calendar_event_id, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [newId("exm"), user.id, title, eventType, eventDate, id, nowISO()],
        );
      }
    }
    const row = await first<Record<string, unknown>>(
      `SELECT * FROM calendar_events WHERE id = ? AND user_id = ?`,
      [id, user.id],
    );
    return NextResponse.json({ ok: true, event: row ? mapEvent(row) : null });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(req: Request) {
  try {
    const user = await requireApiUser();
    if (!user) return unauthorized();
    const body = await readJSON<Record<string, unknown>>(req);
    const id = String(body.id ?? "");
    if (!id) return jsonError("Event id is required.");
    const sets: string[] = [];
    const params: unknown[] = [];
    if (body.title !== undefined) {
      const title = String(body.title).trim();
      if (!title) return jsonError("The title can't be empty.");
      sets.push("title = ?");
      params.push(title);
    }
    if (body.eventType !== undefined && TYPES.includes(String(body.eventType))) {
      sets.push("event_type = ?");
      params.push(String(body.eventType));
    }
    if (body.eventDate !== undefined) {
      const date = String(body.eventDate);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return jsonError("Pick a valid date.");
      sets.push("event_date = ?");
      params.push(date);
    }
    if (body.description !== undefined) {
      sets.push("description = ?");
      params.push(body.description ? String(body.description) : null);
    }
    if (body.uncertain !== undefined) {
      sets.push("uncertain = ?");
      params.push(body.uncertain ? 1 : 0);
    }
    if (!sets.length) return jsonError("Nothing to update.");
    params.push(id, user.id);
    await run(`UPDATE calendar_events SET ${sets.join(", ")} WHERE id = ? AND user_id = ?`, params);
    await run(
      `UPDATE examinations SET exam_date = COALESCE(?, exam_date), exam_name = COALESCE(?, exam_name)
       WHERE calendar_event_id = ? AND user_id = ?`,
      [body.eventDate !== undefined ? String(body.eventDate) : null, body.title !== undefined ? String(body.title) : null, id, user.id],
    );
    const row = await first<Record<string, unknown>>(
      `SELECT * FROM calendar_events WHERE id = ? AND user_id = ?`,
      [id, user.id],
    );
    return NextResponse.json({ ok: true, event: row ? mapEvent(row) : null });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(req: Request) {
  try {
    const user = await requireApiUser();
    if (!user) return unauthorized();
    const id = new URL(req.url).searchParams.get("id");
    if (!id) return jsonError("Event id is required.");
    const event = await first<{ id: string }>(
      `SELECT id FROM calendar_events WHERE id = ? AND user_id = ?`,
      [id, user.id],
    );
    if (!event) return jsonError("Event not found.", 404);
    await run(`DELETE FROM calendar_events WHERE id = ? AND user_id = ?`, [id, user.id]);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
}
