import { all, first, newId, nowISO, run } from "./db";
import { addDays, diffDays, formatDayLong, todayKey } from "./dates";
import type { Profile } from "./types";

type Candidate = {
  key: string;
  title: string;
  message: string;
  type: string;
  relatedId?: string | null;
  link?: string | null;
};

function plural(n: number): string {
  return n === 1 ? "1 day" : `${n} days`;
}

/**
 * Builds reminder candidates from the SAME stored assignment/exam records the
 * rest of the app reads, then de-duplicates them via notifications.dedupe_key.
 * Deadline changes produce new keys, and completed assignments stop matching.
 */
export async function ensureReminders(userId: string, profile: Profile): Promise<number> {
  const today = todayKey();
  const candidates: Candidate[] = [];
  const now = Date.now();

  if (profile.notifyAssignments) {
    const rows = await all<Record<string, unknown>>(
      `SELECT a.*, s.name AS subject_name FROM assignments a
       LEFT JOIN subjects s ON s.id = a.subject_id
       WHERE a.user_id = ? AND a.status = 'pending'`,
      [userId],
    );
    for (const row of rows) {
      const id = String(row.id);
      const title = String(row.title);
      const deadline = String(row.deadline);
      const deadlineDate = String(row.deadline_date);
      const subject = row.subject_name ? ` (${String(row.subject_name)})` : "";
      const days = diffDays(today, deadlineDate);
      const past = new Date(deadline).getTime() < now;
      const base = `asg:${id}:${deadlineDate}`;

      if (past || days < 0) {
        candidates.push({
          key: `${base}:overdue`,
          title: "Assignment overdue",
          message: `Your ${title}${subject} is overdue and is still marked Pending.`,
          type: "assignment",
          relatedId: id,
          link: "/assignments",
        });
      } else if (days === 0) {
        candidates.push({
          key: `${base}:today`,
          title: "Due today",
          message: `Your ${title}${subject} is due today.`,
          type: "assignment",
          relatedId: id,
          link: "/assignments",
        });
      } else if (days === 1) {
        candidates.push({
          key: `${base}:tomorrow`,
          title: "Due tomorrow",
          message: `Your ${title}${subject} is due tomorrow.`,
          type: "assignment",
          relatedId: id,
          link: "/assignments",
        });
      } else if (days <= 6) {
        candidates.push({
          key: `${base}:soon`,
          title: "Assignment approaching",
          message: `Your ${title}${subject} is due in ${plural(days)}. Have you started it?`,
          type: "assignment",
          relatedId: id,
          link: "/assignments",
        });
      } else if (days <= 10) {
        candidates.push({
          key: `${base}:week`,
          title: "Assignment this week",
          message: `Your ${title}${subject} is due on ${formatDayLong(deadlineDate)}.`,
          type: "assignment",
          relatedId: id,
          link: "/assignments",
        });
      }
    }
  }

  if (profile.notifyExams) {
    const exams = await all<Record<string, unknown>>(
      `SELECT e.*, (SELECT COUNT(*) FROM exam_syllabus_items i WHERE i.examination_id = e.id) AS item_count
       FROM examinations e WHERE e.user_id = ? AND e.exam_date IS NOT NULL`,
      [userId],
    );
    for (const exam of exams) {
      const id = String(exam.id);
      const name = String(exam.exam_name);
      const examDate = String(exam.exam_date);
      const days = diffDays(today, examDate);
      if (days < 0 || days > 10) continue;
      const base = `exam:${id}:${examDate}`;
      const when = days === 0 ? "today" : days === 1 ? "tomorrow" : `in ${plural(days)}`;
      candidates.push({
        key: `${base}:date`,
        title: `${name} coming up`,
        message: `Your ${name} is ${when}.`,
        type: "exam",
        relatedId: id,
        link: "/exams",
      });
      const hasSyllabus = Boolean(exam.syllabus_note_id) || Number(exam.item_count ?? 0) > 0;
      if (!hasSyllabus && days <= 7) {
        candidates.push({
          key: `${base}:syllabus`,
          title: "Syllabus missing",
          message: `You haven't uploaded the syllabus for ${name} yet. Please upload it (or get a copy from a classmate) so I can organise your preparation.`,
          type: "exam",
          relatedId: id,
          link: "/exams",
        });
      }
    }
  }

  const pendingCount = Number(
    (await first<{ c: number }>(
      `SELECT COUNT(*) AS c FROM assignments WHERE user_id = ? AND status = 'pending'`,
      [userId],
    ))?.c ?? 0,
  );
  if (pendingCount > 0) {
    const target = addDays(today, 2);
    const holidays = await all<Record<string, unknown>>(
      `SELECT * FROM calendar_events WHERE user_id = ? AND event_type = 'holiday' AND event_date = ?`,
      [userId, target],
    );
    for (const h of holidays) {
      candidates.push({
        key: `hol:${String(h.id)}:${target}`,
        title: "Holiday coming up",
        message: `Day after tomorrow is a holiday (${String(h.title)}). You could use some of that time to work on your upcoming assignments.`,
        type: "holiday",
        relatedId: String(h.id),
        link: "/calendar",
      });
    }
  }

  let created = 0;
  for (const c of candidates) {
    const existing = await first<{ id: string }>(
      `SELECT id FROM notifications WHERE dedupe_key = ?`,
      [c.key],
    );
    if (existing) continue;
    try {
      await run(
        `INSERT INTO notifications (id, user_id, title, message, notification_type, related_record_id, link, is_read, dedupe_key, scheduled_at, sent_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?)`,
        [
          newId("ntf"),
          userId,
          c.title,
          c.message,
          c.type,
          c.relatedId ?? null,
          c.link ?? null,
          c.key,
          nowISO(),
          nowISO(),
          nowISO(),
        ],
      );
      if (profile.notifyChat) {
        await run(
          `INSERT INTO chat_messages (id, user_id, role, content, kind, created_at) VALUES (?, ?, 'assistant', ?, 'reminder', ?)`,
          [newId("msg"), userId, c.message, nowISO()],
        );
      }
      created += 1;
    } catch {
      // Unique dedupe key – already delivered, nothing to do.
    }
  }
  return created;
}
