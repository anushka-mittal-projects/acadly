import { all, first, newId, nowISO, run } from "./db";
import type {
  Assignment,
  CalendarEvent,
  Examination,
  NoteDoc,
  PublicNote,
  RevisionPlan,
  RevisionTask,
  Subject,
  SyllabusItem,
} from "./types";

type Row = Record<string, unknown>;

export function mapSubject(row: Row): Subject {
  return {
    id: String(row.id),
    name: String(row.name),
    noteCount: row.note_count === undefined ? undefined : Number(row.note_count),
  };
}

export async function listSubjects(userId: string): Promise<Subject[]> {
  const rows = await all<Row>(
    `SELECT s.id, s.name, (SELECT COUNT(*) FROM notes n WHERE n.subject_id = s.id AND n.status = 'ready' AND n.doc_type = 'notes') AS note_count
     FROM subjects s WHERE s.user_id = ? ORDER BY s.name ASC`,
    [userId],
  );
  return rows.map(mapSubject);
}

/** Case-insensitive subject lookup; creates the subject when missing (only when asked). */
export async function resolveSubject(
  userId: string,
  name: string,
  create: boolean,
): Promise<Subject | null> {
  const clean = name.trim();
  if (!clean) return null;
  const existing = await first<Row>(
    `SELECT id, name FROM subjects WHERE user_id = ? AND LOWER(name) = LOWER(?) LIMIT 1`,
    [userId, clean],
  );
  if (existing) return mapSubject(existing);
  const loose = await first<Row>(
    `SELECT id, name FROM subjects WHERE user_id = ? AND (LOWER(name) LIKE LOWER(?) OR LOWER(?) LIKE '%' || LOWER(name) || '%') LIMIT 1`,
    [userId, `%${clean}%`, clean],
  );
  if (loose) return mapSubject(loose);
  if (!create) return null;
  const id = newId("sub");
  await run(`INSERT INTO subjects (id, user_id, name, created_at) VALUES (?, ?, ?, ?)`, [
    id,
    userId,
    clean,
    nowISO(),
  ]);
  return { id, name: clean, noteCount: 0 };
}

export function mapAssignment(row: Row): Assignment {
  return {
    id: String(row.id),
    subjectId: (row.subject_id as string | null) ?? null,
    subjectName: (row.subject_name as string | null) ?? null,
    title: String(row.title),
    description: (row.description as string | null) ?? null,
    fileKey: (row.file_key as string | null) ?? null,
    fileName: (row.file_name as string | null) ?? null,
    fileNoteId: (row.file_note_id as string | null) ?? null,
    deadline: String(row.deadline),
    deadlineDate: String(row.deadline_date),
    status: (row.status === "done" ? "done" : "pending") as Assignment["status"],
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

const ASSIGNMENT_SELECT = `SELECT a.*, s.name AS subject_name, n.id AS file_note_id FROM assignments a
  LEFT JOIN subjects s ON s.id = a.subject_id
  LEFT JOIN notes n ON n.file_key = a.file_key AND n.owner_id = a.user_id`;

export async function listAssignments(userId: string): Promise<Assignment[]> {
  const rows = await all<Row>(
    `${ASSIGNMENT_SELECT}
     WHERE a.user_id = ? AND a.status = 'pending'
     ORDER BY a.deadline ASC`,
    [userId],
  );
  const done = await all<Row>(
    `${ASSIGNMENT_SELECT}
     WHERE a.user_id = ? AND a.status = 'done'
     ORDER BY a.updated_at DESC LIMIT 200`,
    [userId],
  );
  return [...rows, ...done].map(mapAssignment);
}

export async function getAssignment(userId: string, id: string): Promise<Assignment | null> {
  const row = await first<Row>(
    `${ASSIGNMENT_SELECT}
     WHERE a.user_id = ? AND a.id = ?`,
    [userId, id],
  );
  return row ? mapAssignment(row) : null;
}

export async function pendingAssignments(userId: string): Promise<Assignment[]> {
  const rows = await all<Row>(
    `${ASSIGNMENT_SELECT}
     WHERE a.user_id = ? AND a.status = 'pending' ORDER BY a.deadline ASC`,
    [userId],
  );
  return rows.map(mapAssignment);
}

export async function pendingAssignmentCount(userId: string): Promise<number> {
  const row = await first<{ c: number }>(
    `SELECT COUNT(*) AS c FROM assignments WHERE user_id = ? AND status = 'pending'`,
    [userId],
  );
  return Number(row?.c ?? 0);
}

export function mapEvent(row: Row): CalendarEvent {
  return {
    id: String(row.id),
    title: String(row.title),
    eventType: row.event_type as CalendarEvent["eventType"],
    eventDate: String(row.event_date),
    endDate: (row.end_date as string | null) ?? null,
    description: (row.description as string | null) ?? null,
    source: (row.source as CalendarEvent["source"]) ?? "manual",
    uncertain: Number(row.uncertain ?? 0) === 1,
    createdAt: String(row.created_at),
  };
}

export async function listEvents(
  userId: string,
  from?: string,
  to?: string,
): Promise<CalendarEvent[]> {
  const params: unknown[] = [userId];
  let sql = `SELECT * FROM calendar_events WHERE user_id = ?`;
  if (from) {
    sql += ` AND event_date >= ?`;
    params.push(from);
  }
  if (to) {
    sql += ` AND event_date <= ?`;
    params.push(to);
  }
  sql += ` ORDER BY event_date ASC`;
  const rows = await all<Row>(sql, params);
  return rows.map(mapEvent);
}

export function mapNote(row: Row): NoteDoc {
  return {
    id: String(row.id),
    ownerId: String(row.owner_id),
    subjectId: (row.subject_id as string | null) ?? null,
    subjectName: (row.subject_name as string | null) ?? null,
    title: String(row.title),
    chapterName: (row.chapter_name as string | null) ?? null,
    chapterNumber: (row.chapter_number as string | null) ?? null,
    fileName: String(row.file_name),
    fileSize: Number(row.file_size ?? 0),
    mime: String(row.mime ?? "application/pdf"),
    docType: (row.doc_type as NoteDoc["docType"]) ?? "notes",
    visibility: (row.visibility === "public" ? "public" : "private") as NoteDoc["visibility"],
    status: (row.status === "staged" ? "staged" : "ready") as NoteDoc["status"],
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

const NOTE_SELECT = `SELECT n.*, s.name AS subject_name FROM notes n
  LEFT JOIN subjects s ON s.id = n.subject_id`;

export async function listNotes(
  userId: string,
  opts: { docType?: string; status?: string; subjectId?: string; visibility?: string } = {},
): Promise<NoteDoc[]> {
  const params: unknown[] = [userId];
  let sql = `${NOTE_SELECT} WHERE n.owner_id = ?`;
  sql += ` AND n.doc_type = ?`;
  params.push(opts.docType ?? "notes");
  sql += ` AND n.status = ?`;
  params.push(opts.status ?? "ready");
  if (opts.subjectId) {
    sql += ` AND n.subject_id = ?`;
    params.push(opts.subjectId);
  }
  if (opts.visibility) {
    sql += ` AND n.visibility = ?`;
    params.push(opts.visibility);
  }
  sql += ` ORDER BY n.created_at DESC`;
  const rows = await all<Row>(sql, params);
  return rows.map(mapNote);
}

export async function getNoteRow(id: string): Promise<Row | null> {
  return first<Row>(`SELECT * FROM notes WHERE id = ?`, [id]);
}

export async function getNote(userId: string, id: string): Promise<NoteDoc | null> {
  const row = await first<Row>(`${NOTE_SELECT} WHERE n.id = ? AND n.owner_id = ?`, [id, userId]);
  return row ? mapNote(row) : null;
}

export async function listPublicNotes(query = "", limit = 120): Promise<PublicNote[]> {
  const params: unknown[] = [];
  let sql = `SELECT n.*, s.name AS subject_name, p.full_name AS full_name, p.course AS course, p.college_name AS college_name
    FROM notes n
    LEFT JOIN subjects s ON s.id = n.subject_id
    LEFT JOIN profiles p ON p.user_id = n.owner_id
    WHERE n.visibility = 'public' AND n.doc_type = 'notes' AND n.status = 'ready'`;
  if (query.trim()) {
    sql += ` AND (LOWER(n.title) LIKE ? OR LOWER(COALESCE(n.chapter_name,'')) LIKE ? OR LOWER(COALESCE(s.name,'')) LIKE ? OR LOWER(COALESCE(p.course,'')) LIKE ? OR LOWER(COALESCE(p.college_name,'')) LIKE ?)`;
    const like = `%${query.trim().toLowerCase()}%`;
    params.push(like, like, like, like, like);
  }
  sql += ` ORDER BY n.created_at DESC LIMIT ?`;
  params.push(limit);
  const rows = await all<Row>(sql, params);
  return rows.map((row) => ({
    ...mapNote(row),
    uploaderName: String(row.full_name ?? "A student"),
    uploaderCourse: String(row.course ?? ""),
    uploaderCollege: String(row.college_name ?? ""),
  }));
}

export async function listExams(userId: string): Promise<Examination[]> {
  const exams = await all<Row>(
    `SELECT * FROM examinations WHERE user_id = ? ORDER BY COALESCE(exam_date, '9999-12-31') ASC, created_at ASC`,
    [userId],
  );
  if (!exams.length) return [];
  const items = await all<Row>(
    `SELECT i.*, n.title AS note_title, n.file_key AS note_file_key
     FROM exam_syllabus_items i
     LEFT JOIN notes n ON n.id = i.linked_note_id
     WHERE i.examination_id IN (${exams.map(() => "?").join(",")})
     ORDER BY i.subject_label ASC, i.chapter_number ASC`,
    exams.map((e) => e.id),
  );
  const byExam = new Map<string, SyllabusItem[]>();
  for (const row of items) {
    const list = byExam.get(String(row.examination_id)) ?? [];
    list.push({
      id: String(row.id),
      examinationId: String(row.examination_id),
      subjectId: (row.subject_id as string | null) ?? null,
      subjectLabel: String(row.subject_label),
      chapterName: String(row.chapter_name),
      chapterNumber: (row.chapter_number as string | null) ?? null,
      linkedNoteId: (row.linked_note_id as string | null) ?? null,
      linkedNoteTitle: (row.note_title as string | null) ?? null,
      linkedNoteFileKey: (row.note_file_key as string | null) ?? null,
    });
    byExam.set(String(row.examination_id), list);
  }
  return exams.map((e) => ({
    id: String(e.id),
    examName: String(e.exam_name),
    examType: e.exam_type as Examination["examType"],
    examDate: (e.exam_date as string | null) ?? null,
    syllabusNoteId: (e.syllabus_note_id as string | null) ?? null,
    syllabusFileName: (e.syllabus_file_name as string | null) ?? null,
    items: byExam.get(String(e.id)) ?? [],
  }));
}

export async function listRevisionPlans(userId: string): Promise<RevisionPlan[]> {
  const plans = await all<Row>(
    `SELECT p.*, e.exam_name, e.exam_date FROM revision_plans p
     JOIN examinations e ON e.id = p.examination_id
     WHERE p.user_id = ? ORDER BY p.created_at DESC`,
    [userId],
  );
  if (!plans.length) return [];
  const tasks = await all<Row>(
    `SELECT * FROM revision_tasks WHERE plan_id IN (${plans.map(() => "?").join(",")}) ORDER BY scheduled_date ASC`,
    plans.map((p) => p.id),
  );
  const byPlan = new Map<string, RevisionTask[]>();
  for (const t of tasks) {
    const list = byPlan.get(String(t.plan_id)) ?? [];
    list.push({
      id: String(t.id),
      planId: String(t.plan_id),
      subjectLabel: String(t.subject_label),
      chapterName: String(t.chapter_name),
      scheduledDate: String(t.scheduled_date),
      minutes: Number(t.minutes ?? 60),
      status: t.status === "done" ? "done" : "pending",
    });
    byPlan.set(String(t.plan_id), list);
  }
  return plans.map((p) => ({
    id: String(p.id),
    examinationId: String(p.examination_id),
    examName: String(p.exam_name),
    examDate: (p.exam_date as string | null) ?? null,
    dailyMinutes: Number(p.daily_minutes ?? 60),
    startDate: String(p.start_date),
    tasks: byPlan.get(String(p.id)) ?? [],
  }));
}

/** Finds an existing note in the student's library matching a syllabus chapter. */
export async function findMatchingNote(
  userId: string,
  subjectId: string | null,
  subjectLabel: string,
  chapterName: string,
  chapterNumber: string | null,
): Promise<NoteDoc | null> {
  const rows = await all<Row>(
    `${NOTE_SELECT} WHERE n.owner_id = ? AND n.doc_type = 'notes' AND n.status = 'ready'
     AND (n.subject_id = ? OR s.name = ?)
     ORDER BY n.created_at DESC`,
    [userId, subjectId, subjectLabel],
  );
  const notes = rows.map(mapNote);
  const wantNum = (chapterNumber ?? "").replace(/[^0-9]/g, "");
  const wantName = chapterName.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const scored = notes
    .map((note) => {
      const num = (note.chapterNumber ?? "").replace(/[^0-9]/g, "");
      const name = `${note.chapterName ?? ""} ${note.title}`.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
      let score = 0;
      if (wantNum && num && Number(wantNum) === Number(num)) score += 3;
      if (wantName && name.includes(wantName)) score += 3;
      if (wantName && name.split(" ").some((w) => w.length > 3 && wantName.includes(w))) score += 1;
      return { note, score };
    })
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score);
  return scored.length ? scored[0].note : null;
}
