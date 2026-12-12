import { aiAnalyzeJSON } from "./ai";
import { all, first, newId, nowISO, run } from "./db";
import { findMatchingNote, mapSubject, resolveSubject } from "./queries";
import type { Subject } from "./types";

export type ParsedSyllabus = {
  subject: string;
  chapters: { name: string; number?: string }[];
};

export type SyllabusApplyResult = {
  subjects: number;
  chapters: number;
  linked: number;
  missing: string[];
  parsed: ParsedSyllabus[];
};

export async function parseSyllabusText(
  text: string,
  subjects: Subject[],
): Promise<ParsedSyllabus[]> {
  const known = subjects.map((s) => s.name).join(", ") || "(none saved yet)";
  const parsed = await aiAnalyzeJSON<{ subjects?: ParsedSyllabus[] }>({
    system:
      "You read an examination syllabus and return its structure as strict JSON. You never invent chapters. Only report chapters and units that literally appear in the document. Subjects must be matched to the student's known subjects when possible, otherwise keep the syllabus wording.",
    instruction: `The student's saved subjects are: ${known}.
Return JSON only, with this shape:
{"subjects":[{"subject":"Mathematics","chapters":[{"name":"Limits and continuity","number":"1"}]}]}
Include every subject that appears in the syllabus. If a chapter has no number, use an empty string for number. If the document is not a syllabus, return {"subjects":[]}.`,
    text,
  });
  const list = Array.isArray(parsed?.subjects) ? parsed.subjects : [];
  return list
    .filter((s) => s && typeof s.subject === "string" && s.subject.trim())
    .map((s) => ({
      subject: s.subject.trim(),
      chapters: (Array.isArray(s.chapters) ? s.chapters : [])
        .filter((c) => c && typeof c.name === "string" && c.name.trim())
        .map((c) => ({
          name: c.name.trim(),
          number: String(c.number ?? "").trim(),
        })),
    }))
    .filter((s) => s.chapters.length > 0);
}

/** Writes syllabus items for an exam and links existing notes (never duplicates files). */
export async function applySyllabus(opts: {
  userId: string;
  examId: string;
  noteId: string;
  fileKey: string;
  fileName: string;
  parsed?: ParsedSyllabus[];
  text?: string;
}): Promise<SyllabusApplyResult> {
  let parsed = opts.parsed;
  if (!parsed || !parsed.length) {
    if (!opts.text || opts.text.trim().length < 20) {
      throw new Error(
        "This syllabus has no readable text layer. Upload a typed PDF of the syllabus so I can read the chapter list.",
      );
    }
    const subjects = (await all<Record<string, unknown>>(
      `SELECT id, name FROM subjects WHERE user_id = ?`,
      [opts.userId],
    )).map(mapSubject);
    parsed = await parseSyllabusText(opts.text, subjects);
  }
  if (!parsed.length) {
    throw new Error("I could not find any subject or chapter list in that document.");
  }

  await run(`DELETE FROM exam_syllabus_items WHERE examination_id = ?`, [opts.examId]);
  await run(
    `UPDATE examinations SET syllabus_file_key = ?, syllabus_file_name = ?, syllabus_note_id = ? WHERE id = ? AND user_id = ?`,
    [opts.fileKey, opts.fileName, opts.noteId, opts.examId, opts.userId],
  );
  await run(
    `UPDATE notes SET doc_type = 'syllabus', title = ?, file_name = ?, updated_at = ? WHERE id = ? AND owner_id = ?`,
    [`${opts.fileName.replace(/\.pdf$/i, "")}`, opts.fileName, nowISO(), opts.noteId, opts.userId],
  );

  let chapters = 0;
  let linked = 0;
  const missing: string[] = [];
  for (const group of parsed) {
    const subject = await resolveSubject(opts.userId, group.subject, true);
    for (const chapter of group.chapters) {
      const match = await findMatchingNote(
        opts.userId,
        subject?.id ?? null,
        subject?.name ?? group.subject,
        chapter.name,
        chapter.number ?? "",
      );
      await run(
        `INSERT INTO exam_syllabus_items (id, examination_id, subject_id, subject_label, chapter_name, chapter_number, linked_note_id, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          newId("syl"),
          opts.examId,
          subject?.id ?? null,
          subject?.name ?? group.subject,
          chapter.name,
          chapter.number ?? "",
          match?.id ?? null,
          nowISO(),
        ],
      );
      chapters += 1;
      if (match) linked += 1;
      else missing.push(`${subject?.name ?? group.subject} — ${chapter.name}`);
    }
  }

  return { subjects: parsed.length, chapters, linked, missing, parsed };
}

export async function createRevisionPlan(opts: {
  userId: string;
  examId: string;
  dailyMinutes?: number;
  startDate: string;
}): Promise<{ planId: string; tasks: number; chapters: number; days: number }> {
  const exam = await first<{ id: string; exam_name: string; exam_date: string | null }>(
    `SELECT id, exam_name, exam_date FROM examinations WHERE id = ? AND user_id = ?`,
    [opts.examId, opts.userId],
  );
  if (!exam) throw new Error("That examination was not found in your workspace.");
  if (!exam.exam_date) throw new Error("This examination has no date yet, so a timetable cannot be built.");

  const items = await all<{ subject_label: string; subject_id: string | null; chapter_name: string; chapter_number: string | null }>(
    `SELECT subject_label, subject_id, chapter_name, chapter_number FROM exam_syllabus_items WHERE examination_id = ? ORDER BY subject_label ASC, chapter_number ASC`,
    [exam.id],
  );
  if (!items.length) {
    throw new Error("The syllabus for this exam is not organised yet, so there are no chapters to schedule.");
  }

  // Chapters already completed in a previous plan for this exam stay completed.
  const completed = await all<{ subject_label: string; chapter_name: string }>(
    `SELECT t.subject_label, t.chapter_name FROM revision_tasks t
     JOIN revision_plans p ON p.id = t.plan_id
     WHERE p.user_id = ? AND p.examination_id = ? AND t.status = 'done'`,
    [opts.userId, exam.id],
  );
  const completedKeys = new Set(completed.map((c) => `${c.subject_label}::${c.chapter_name.toLowerCase()}`));

  const start = opts.startDate;
  const days: string[] = [];
  const examTime = new Date(`${exam.exam_date}T12:00:00`).getTime();
  const startTime = new Date(`${start}T12:00:00`).getTime();
  for (let t = startTime; t < examTime; t += 86400000) {
    const d = new Date(t);
    days.push(
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`,
    );
    if (days.length > 120) break;
  }
  const usableDays = days.length ? days : [start];

  await run(
    `DELETE FROM revision_tasks WHERE plan_id IN (SELECT id FROM revision_plans WHERE user_id = ? AND examination_id = ?)`,
    [opts.userId, exam.id],
  );
  await run(`DELETE FROM revision_plans WHERE user_id = ? AND examination_id = ?`, [
    opts.userId,
    exam.id,
  ]);

  const planId = newId("plan");
  const daily = Math.max(15, Math.min(600, opts.dailyMinutes ?? 60));
  await run(
    `INSERT INTO revision_plans (id, user_id, examination_id, daily_minutes, start_date, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [planId, opts.userId, exam.id, daily, start, nowISO(), nowISO()],
  );

  const perDay = Math.ceil(items.length / usableDays.length);
  let chaptersPlanned = 0;
  for (let dayIndex = 0; dayIndex < usableDays.length; dayIndex++) {
    const slice = items.slice(dayIndex * perDay, dayIndex * perDay + perDay);
    for (const item of slice) {
      const key = `${item.subject_label}::${item.chapter_name.toLowerCase()}`;
      const isDone = completedKeys.has(key);
      await run(
        `INSERT INTO revision_tasks (id, plan_id, user_id, subject_id, subject_label, chapter_name, scheduled_date, minutes, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          newId("task"),
          planId,
          opts.userId,
          item.subject_id,
          item.subject_label,
          item.chapter_name,
          usableDays[dayIndex],
          Math.max(15, Math.round(daily / Math.max(1, slice.length))),
          isDone ? "done" : "pending",
          nowISO(),
        ],
      );
      chaptersPlanned += 1;
    }
  }

  return { planId, tasks: chaptersPlanned, chapters: items.length, days: usableDays.length };
}
