import { NextResponse } from "next/server";
import { all, first, newId, nowISO, run } from "@/lib/db";
import { buildFileKey, putFile } from "@/lib/storage";
import { mapEvent } from "@/lib/queries";
import { handleApiError, jsonError, readJSON, requireApiUser, unauthorized } from "@/lib/api";

type IncomingEvent = {
  title?: string;
  type?: string;
  date?: string;
  description?: string;
  uncertain?: boolean;
};

const TYPES = ["in_sem_exam", "end_sem_exam", "holiday", "academic_event", "other"];

/**
 * Stores the uploaded academic calendar (the source document) and saves the
 * reviewed, AI-extracted dates as real calendar events. This is separate from
 * the interactive ACADLY calendar, which reads calendar_events + assignments.
 */
export async function POST(req: Request) {
  try {
    const user = await requireApiUser();
    if (!user) return unauthorized();
    const form = await req.formData();
    const file = form.get("file");
    if (!file || typeof file === "string" || typeof (file as Blob).arrayBuffer !== "function") {
      return jsonError("Attach the academic calendar as a PDF.");
    }
    const blob = file as File;
    if (blob.size > 15 * 1024 * 1024) return jsonError("That file is larger than 15 MB.");

    let events: IncomingEvent[] = [];
    const rawEvents = form.get("events");
    if (typeof rawEvents === "string" && rawEvents.trim()) {
      try {
        const parsed = JSON.parse(rawEvents);
        events = Array.isArray(parsed) ? parsed : [];
      } catch {
        return jsonError("The extracted events could not be read.");
      }
    }

    const bytes = await blob.arrayBuffer();
    const fileName = `Academic_Calendar_${new Date().getFullYear()}.pdf`;
    const key = buildFileKey(user.id, "calendar", fileName);
    await putFile(key, bytes, "application/pdf");

    const noteId = newId("doc");
    await run(
      `INSERT INTO notes (id, owner_id, subject_id, title, chapter_name, chapter_number, file_key, file_name, file_size, mime, doc_type, visibility, status, source_name, created_at, updated_at)
       VALUES (?, ?, NULL, ?, NULL, NULL, ?, ?, ?, 'application/pdf', 'calendar', 'private', 'ready', ?, ?, ?)`,
      [noteId, user.id, "Academic calendar (source document)", key, fileName, blob.size, String(form.get("sourceName") ?? blob.name ?? ""), nowISO(), nowISO()],
    );
    await run(
      `INSERT INTO academic_calendars (id, user_id, file_key, file_name, extracted_events, uploaded_at) VALUES (?, ?, ?, ?, ?, ?)`,
      [newId("cal"), user.id, key, fileName, JSON.stringify(events), nowISO()],
    );

    let created = 0;
    for (const ev of events.slice(0, 200)) {
      const title = String(ev.title ?? "").trim();
      const date = String(ev.date ?? "").trim();
      if (!title || !/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
      const type = TYPES.includes(String(ev.type)) ? String(ev.type) : "academic_event";
      const id = newId("evt");
      await run(
        `INSERT INTO calendar_events (id, user_id, title, event_type, event_date, description, source, uncertain, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 'academic_calendar', ?, ?)`,
        [id, user.id, title, type, date, ev.description ? String(ev.description) : null, ev.uncertain ? 1 : 0, nowISO()],
      );
      created += 1;
      if (type === "in_sem_exam" || type === "end_sem_exam") {
        const existing = await first<{ id: string }>(
          `SELECT id FROM examinations WHERE user_id = ? AND LOWER(exam_name) = LOWER(?)`,
          [user.id, title],
        );
        if (existing) {
          await run(`UPDATE examinations SET exam_date = ? WHERE id = ? AND user_id = ?`, [date, existing.id, user.id]);
        } else {
          await run(
            `INSERT INTO examinations (id, user_id, exam_name, exam_type, exam_date, calendar_event_id, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?)`,
            [newId("exm"), user.id, title, type, date, id, nowISO()],
          );
        }
      }
    }

    return NextResponse.json({ ok: true, noteId, eventsCreated: created, fileUrl: `/api/notes/file?id=${noteId}` });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function GET() {
  try {
    const user = await requireApiUser();
    if (!user) return unauthorized();
    const calendar = await first<Record<string, unknown>>(
      `SELECT c.*, n.id AS note_id, n.title AS note_title FROM academic_calendars c
       LEFT JOIN notes n ON n.file_key = c.file_key
       WHERE c.user_id = ? ORDER BY c.uploaded_at DESC LIMIT 1`,
      [user.id],
    );
    const events = await all<Record<string, unknown>>(
      `SELECT * FROM calendar_events WHERE user_id = ? ORDER BY event_date ASC`,
      [user.id],
    );
    return NextResponse.json({
      calendar: calendar
        ? {
            noteId: String(calendar.note_id ?? ""),
            fileName: String(calendar.file_name),
            uploadedAt: String(calendar.uploaded_at),
            fileUrl: calendar.note_id ? `/api/notes/file?id=${String(calendar.note_id)}` : null,
          }
        : null,
      events: events.map(mapEvent),
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE() {
  try {
    const user = await requireApiUser();
    if (!user) return unauthorized();
    await run(`DELETE FROM calendar_events WHERE user_id = ? AND source = 'academic_calendar'`, [user.id]);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(req: Request) {
  // Re-save a reviewed set of extracted events without re-uploading the file.
  try {
    const user = await requireApiUser();
    if (!user) return unauthorized();
    const body = await readJSON<{ events?: IncomingEvent[]; replace?: boolean }>(req);
    const events = Array.isArray(body.events) ? body.events : [];
    if (!events.length) return jsonError("No events were sent.");
    if (body.replace !== false) {
      await run(`DELETE FROM calendar_events WHERE user_id = ? AND source = 'academic_calendar'`, [user.id]);
    }
    let created = 0;
    for (const ev of events.slice(0, 200)) {
      const title = String(ev.title ?? "").trim();
      const date = String(ev.date ?? "").trim();
      if (!title || !/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
      const type = TYPES.includes(String(ev.type)) ? String(ev.type) : "academic_event";
      await run(
        `INSERT INTO calendar_events (id, user_id, title, event_type, event_date, description, source, uncertain, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 'academic_calendar', ?, ?)`,
        [newId("evt"), user.id, title, type, date, ev.description ? String(ev.description) : null, ev.uncertain ? 1 : 0, nowISO()],
      );
      created += 1;
    }
    return NextResponse.json({ ok: true, eventsCreated: created });
  } catch (err) {
    return handleApiError(err);
  }
}
