import { all, first, newId, nowISO, run } from "./db";
import { formatDayLong, isoFromLocal, localDayFromISO, todayKey } from "./dates";
import {
  assignmentFileName,
  humanTitle,
  noteFileName,
  syllabusFileName,
} from "./naming";
import {
  findMatchingNote,
  getAssignment,
  getNoteRow,
  listAssignments,
  listNotes,
  resolveSubject,
} from "./queries";
import { deleteFile } from "./storage";
import { applySyllabus, createRevisionPlan } from "./syllabus";
import type { Assignment, Profile } from "./types";

export type ToolContext = { userId: string; profile: Profile; tzOffset: number; today: string };

export type ToolResult = {
  ok: boolean;
  message: string;
  data?: unknown;
  changed?: boolean;
};

const EVENT_TYPES = ["in_sem_exam", "end_sem_exam", "holiday", "academic_event", "other"];

export const CHAT_TOOLS = [
  {
    type: "function",
    function: {
      name: "create_assignment",
      description:
        "Create a real assignment record with its deadline (also appears on the calendar). Requires a title and an explicit deadline date from the student. Optionally attach an already-uploaded staged document by id.",
      parameters: {
        type: "object",
        properties: {
          title: { type: "string", description: "Assignment name, e.g. 'Assignment 1' or 'Lab report'" },
          subject: { type: "string", description: "Subject name exactly as the student said it" },
          deadline_date: { type: "string", description: "Deadline date in YYYY-MM-DD (the student's local date)" },
          deadline_time: { type: "string", description: "Deadline time in HH:mm (24h). Optional." },
          details: { type: "string", description: "Extra details or instructions" },
          document_id: { type: "string", description: "Id of an uploaded document to attach" },
        },
        required: ["title", "deadline_date"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "update_assignment",
      description:
        "Edit an existing assignment: title, subject, details, deadline, or status. Changing the deadline updates the calendar immediately.",
      parameters: {
        type: "object",
        properties: {
          assignment_id: { type: "string" },
          assignment_title: { type: "string", description: "Used to find the assignment when the id is unknown" },
          new_title: { type: "string" },
          subject: { type: "string" },
          details: { type: "string" },
          deadline_date: { type: "string", description: "YYYY-MM-DD" },
          deadline_time: { type: "string", description: "HH:mm, optional" },
          status: { type: "string", enum: ["pending", "done"] },
        },
        required: [],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "delete_assignment",
      description: "Permanently delete an assignment. Only call this after the student has explicitly confirmed.",
      parameters: {
        type: "object",
        properties: {
          assignment_id: { type: "string" },
          assignment_title: { type: "string" },
        },
        required: [],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "create_event",
      description:
        "Add an academic calendar event: an in-semester exam, end-semester exam, holiday or other academic event.",
      parameters: {
        type: "object",
        properties: {
          title: { type: "string" },
          event_type: {
            type: "string",
            enum: EVENT_TYPES,
            description: "in_sem_exam, end_sem_exam, holiday, academic_event or other",
          },
          event_date: { type: "string", description: "YYYY-MM-DD" },
          description: { type: "string" },
        },
        required: ["title", "event_type", "event_date"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "update_event",
      description: "Edit a calendar event's title, type, date or description.",
      parameters: {
        type: "object",
        properties: {
          event_id: { type: "string" },
          event_title: { type: "string" },
          new_title: { type: "string" },
          event_type: { type: "string", enum: EVENT_TYPES },
          event_date: { type: "string", description: "YYYY-MM-DD" },
          description: { type: "string" },
        },
        required: [],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "delete_event",
      description: "Delete a calendar event. Only after explicit confirmation from the student.",
      parameters: {
        type: "object",
        properties: { event_id: { type: "string" }, event_title: { type: "string" } },
        required: [],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "organize_document",
      description:
        "File an uploaded document that is waiting in staging. Use doc_type 'notes' for class notes (requires subject and a unit/chapter), or 'syllabus' to attach a syllabus to an exam (parses chapters and links existing notes).",
      parameters: {
        type: "object",
        properties: {
          document_id: { type: "string" },
          doc_type: { type: "string", enum: ["notes", "syllabus", "other"] },
          subject: { type: "string" },
          chapter_name: { type: "string" },
          chapter_number: { type: "string" },
          title: { type: "string" },
          visibility: { type: "string", enum: ["private", "public"] },
          exam_id: { type: "string" },
          exam_name: { type: "string" },
        },
        required: ["document_id", "doc_type"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "set_note_visibility",
      description: "Make one of the student's notes public (shared in Browse Notes) or private.",
      parameters: {
        type: "object",
        properties: {
          note_id: { type: "string" },
          note_title: { type: "string", description: "Used when the id is unknown" },
          visibility: { type: "string", enum: ["public", "private"] },
        },
        required: ["visibility"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "rename_document",
      description: "Change the display title of one of the student's documents.",
      parameters: {
        type: "object",
        properties: {
          document_id: { type: "string" },
          document_title: { type: "string" },
          new_title: { type: "string" },
        },
        required: ["new_title"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "list_documents",
      description: "List the student's stored documents (notes, syllabi, assignment files) with their ids.",
      parameters: {
        type: "object",
        properties: {
          subject: { type: "string" },
          doc_type: { type: "string", enum: ["notes", "syllabus", "assignment", "other"] },
        },
        required: [],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_document_link",
      description: "Get a secure download/view link for one stored document so the reply can link to it.",
      parameters: {
        type: "object",
        properties: { note_id: { type: "string" }, note_title: { type: "string" } },
        required: [],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "delete_document",
      description: "Delete a stored document. Only after explicit confirmation from the student.",
      parameters: {
        type: "object",
        properties: { document_id: { type: "string" }, document_title: { type: "string" } },
        required: [],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "add_subject",
      description: "Add a subject to the student's workspace (creates its Notes folder).",
      parameters: {
        type: "object",
        properties: { name: { type: "string" } },
        required: ["name"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "create_exam",
      description: "Create an examination entry (exam section in Exam Details).",
      parameters: {
        type: "object",
        properties: {
          exam_name: { type: "string", description: "e.g. In-Semester Exam 2" },
          exam_type: { type: "string", enum: ["in_sem_exam", "end_sem_exam"] },
          exam_date: { type: "string", description: "YYYY-MM-DD" },
        },
        required: ["exam_name", "exam_type", "exam_date"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "create_revision_plan",
      description:
        "Build a day-wise revision timetable for an exam from its syllabus chapters. Only call after the student agrees.",
      parameters: {
        type: "object",
        properties: {
          exam_id: { type: "string" },
          exam_name: { type: "string" },
          daily_minutes: { type: "number", description: "Study minutes per day, default 60" },
        },
        required: [],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "mark_chapter_complete",
      description: "Mark a revision timetable chapter as completed (or not completed).",
      parameters: {
        type: "object",
        properties: {
          task_id: { type: "string" },
          chapter_name: { type: "string" },
          status: { type: "string", enum: ["done", "pending"] },
        },
        required: [],
      },
    },
  },
];

function bad(message: string): ToolResult {
  return { ok: false, message };
}

function isDay(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

async function locateAssignment(ctx: ToolContext, args: Record<string, unknown>): Promise<{ match?: Assignment; error?: string }> {
  if (args.assignment_id) {
    const a = await getAssignment(ctx.userId, String(args.assignment_id));
    return a ? { match: a } : { error: "I couldn't find that assignment id in your workspace." };
  }
  const title = String(args.assignment_title ?? args.title ?? "").trim();
  if (!title) return { error: "Which assignment do you mean? Please give me its title." };
  const list = await listAssignments(ctx.userId);
  const t = title.toLowerCase();
  const exact = list.filter((a) => a.title.toLowerCase() === t);
  if (exact.length === 1) return { match: exact[0] };
  const partial = list.filter(
    (a) => a.title.toLowerCase().includes(t) || t.includes(a.title.toLowerCase()),
  );
  if (partial.length === 1) return { match: partial[0] };
  if (partial.length > 1)
    return {
      error: `I found ${partial.length} assignments that could match: ${partial
        .map((a) => a.title)
        .join(", ")}. Which one did you mean?`,
    };
  return { error: `I couldn't find an assignment called "${title}".` };
}

async function locateOwnedNote(ctx: ToolContext, id: unknown, title: unknown) {
  if (id) {
    const row = await getNoteRow(String(id));
    if (!row || String(row.owner_id) !== ctx.userId) return { error: "That document isn't in your workspace." };
    return { row };
  }
  const wanted = String(title ?? "").trim().toLowerCase();
  if (!wanted) return { error: "Which document do you mean?" };
  const notes = await all<Record<string, unknown>>(
    `SELECT * FROM notes WHERE owner_id = ? AND status = 'ready' ORDER BY created_at DESC`,
    [ctx.userId],
  );
  const matches = notes.filter((n) => {
    const hay = `${String(n.title)} ${String(n.file_name)} ${String(n.chapter_name ?? "")}`.toLowerCase();
    return hay.includes(wanted) || wanted.includes(String(n.title).toLowerCase());
  });
  if (matches.length === 1) return { row: matches[0] };
  if (matches.length > 1)
    return {
      error: `Several documents match: ${matches.map((n) => String(n.title)).join("; ")}. Which one?`,
    };
  return { error: `I couldn't find a document called "${title}".` };
}

async function ensureExam(ctx: ToolContext, id: unknown, name: unknown) {
  if (id) {
    const exam = await first<Record<string, unknown>>(
      `SELECT * FROM examinations WHERE id = ? AND user_id = ?`,
      [String(id), ctx.userId],
    );
    if (exam) return { exam };
    return { error: "I couldn't find that examination." };
  }
  const wanted = String(name ?? "").trim().toLowerCase();
  if (!wanted) return { error: "Which exam is this? Please give me its name." };
  const exams = await all<Record<string, unknown>>(
    `SELECT * FROM examinations WHERE user_id = ? ORDER BY created_at ASC`,
    [ctx.userId],
  );
  const matches = exams.filter((e) => String(e.exam_name).toLowerCase().includes(wanted));
  if (matches.length === 1) return { exam: matches[0] };
  if (matches.length > 1)
    return {
      error: `There are several exams matching that: ${matches.map((e) => String(e.exam_name)).join(", ")}. Which one?`,
    };
  return { error: `I couldn't find an exam called "${name}".` };
}

export async function executeTool(
  name: string,
  args: Record<string, unknown>,
  ctx: ToolContext,
): Promise<ToolResult> {
  switch (name) {
    case "create_assignment": {
      const title = String(args.title ?? "").trim();
      if (!title) return bad("I need the assignment name before I can save it.");
      if (!isDay(args.deadline_date))
        return bad("I need the deadline date (YYYY-MM-DD) before I can add this assignment.");
      const subjectName = String(args.subject ?? "").trim();
      const subject = subjectName ? await resolveSubject(ctx.userId, subjectName, true) : null;
      const time = typeof args.deadline_time === "string" && /^\d{2}:\d{2}$/.test(args.deadline_time)
        ? args.deadline_time
        : "23:59";
      const iso = isoFromLocal(args.deadline_date, time, ctx.tzOffset);
      const deadlineDate = localDayFromISO(iso, ctx.tzOffset);

      let fileKey: string | null = null;
      let fileName: string | null = null;
      let document: Record<string, unknown> | null = null;
      if (args.document_id) {
        const row = await getNoteRow(String(args.document_id));
        if (!row || String(row.owner_id) !== ctx.userId)
          return bad("The uploaded file isn't in your workspace, so I didn't create the assignment.");
        document = row;
        fileKey = String(row.file_key);
        fileName = assignmentFileName(subject?.name ?? subjectName ?? "General", title);
      }

      const id = newId("asg");
      await run(
        `INSERT INTO assignments (id, user_id, subject_id, title, description, file_key, file_name, deadline, deadline_date, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)`,
        [
          id,
          ctx.userId,
          subject?.id ?? null,
          title,
          args.details ? String(args.details) : null,
          fileKey,
          fileName,
          iso,
          deadlineDate,
          nowISO(),
          nowISO(),
        ],
      );
      if (document) {
        await run(
          `UPDATE notes SET doc_type = 'assignment', status = 'ready', subject_id = ?, title = ?, file_name = ?, updated_at = ? WHERE id = ?`,
          [subject?.id ?? null, title, fileName, nowISO(), String(document.id)],
        );
      }
      return {
        ok: true,
        changed: true,
        message: `Added "${title}"${subject ? ` for ${subject.name}` : ""}, due ${formatDayLong(deadlineDate)}. It's on your calendar now.`,
        data: { assignmentId: id },
      };
    }

    case "update_assignment": {
      const found = await locateAssignment(ctx, args);
      if (!found.match) return bad(found.error ?? "Assignment not found.");
      const a = found.match;
      const sets: string[] = [];
      const params: unknown[] = [];

      if (args.new_title) {
        sets.push("title = ?");
        params.push(String(args.new_title).trim());
      }
      if (args.subject) {
        const subject = await resolveSubject(ctx.userId, String(args.subject), true);
        sets.push("subject_id = ?");
        params.push(subject?.id ?? null);
      }
      if (args.details !== undefined) {
        sets.push("description = ?");
        params.push(args.details ? String(args.details) : null);
      }
      if (args.deadline_date !== undefined) {
        if (!isDay(args.deadline_date)) return bad("The deadline must be a valid date (YYYY-MM-DD).");
        const time =
          typeof args.deadline_time === "string" && /^\d{2}:\d{2}$/.test(args.deadline_time)
            ? args.deadline_time
            : "23:59";
        const iso = isoFromLocal(args.deadline_date, time, ctx.tzOffset);
        sets.push("deadline = ?", "deadline_date = ?");
        params.push(iso, localDayFromISO(iso, ctx.tzOffset));
      }
      if (args.status) {
        const status = args.status === "done" ? "done" : "pending";
        sets.push("status = ?");
        params.push(status);
      }
      if (!sets.length) return bad("I didn't catch what should change on this assignment.");
      sets.push("updated_at = ?");
      params.push(nowISO());
      params.push(a.id, ctx.userId);
      await run(`UPDATE assignments SET ${sets.join(", ")} WHERE id = ? AND user_id = ?`, params);

      const changed: string[] = [];
      if (args.status === "done") changed.push("marked Done");
      if (args.status === "pending") changed.push("moved back to Pending");
      if (args.deadline_date) changed.push(`new deadline ${formatDayLong(String(args.deadline_date))}`);
      if (args.new_title) changed.push(`renamed to "${String(args.new_title)}"`);
      if (args.subject) changed.push(`moved to ${String(args.subject)}`);
      return {
        ok: true,
        changed: true,
        message: `"${a.title}" ${changed.length ? changed.join(", ") : "updated"}. Calendar, reminders and the dashboard counter are all in sync.`,
        data: { assignmentId: a.id },
      };
    }

    case "delete_assignment": {
      const found = await locateAssignment(ctx, args);
      if (!found.match) return bad(found.error ?? "Assignment not found.");
      const a = found.match;
      await run(`DELETE FROM assignments WHERE id = ? AND user_id = ?`, [a.id, ctx.userId]);
      if (a.fileKey) {
        const note = await first<Record<string, unknown>>(
          `SELECT id, doc_type FROM notes WHERE owner_id = ? AND file_key = ?`,
          [ctx.userId, a.fileKey],
        );
        if (note && String(note.doc_type) === "assignment") {
          await run(`DELETE FROM notes WHERE id = ? AND owner_id = ?`, [String(note.id), ctx.userId]);
          await deleteFile(a.fileKey);
        }
      }
      return { ok: true, changed: true, message: `Deleted "${a.title}".` };
    }

    case "create_event": {
      const title = String(args.title ?? "").trim();
      if (!title) return bad("I need a title for the event.");
      if (!isDay(args.event_date)) return bad("I need a valid date (YYYY-MM-DD) for that event.");
      const eventType = EVENT_TYPES.includes(String(args.event_type))
        ? String(args.event_type)
        : "academic_event";
      const id = newId("evt");
      await run(
        `INSERT INTO calendar_events (id, user_id, title, event_type, event_date, description, source, uncertain, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 'manual', 0, ?)`,
        [
          id,
          ctx.userId,
          title,
          eventType,
          args.event_date,
          args.description ? String(args.description) : null,
          nowISO(),
        ],
      );
      if (eventType === "in_sem_exam" || eventType === "end_sem_exam") {
        const existing = await first<{ id: string }>(
          `SELECT id FROM examinations WHERE user_id = ? AND LOWER(exam_name) = LOWER(?)`,
          [ctx.userId, title],
        );
        if (existing) {
          await run(`UPDATE examinations SET exam_date = ? WHERE id = ? AND user_id = ?`, [
            args.event_date,
            existing.id,
            ctx.userId,
          ]);
        } else {
          await run(
            `INSERT INTO examinations (id, user_id, exam_name, exam_type, exam_date, calendar_event_id, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?)`,
            [newId("exm"), ctx.userId, title, eventType, args.event_date, id, nowISO()],
          );
        }
      }
      return {
        ok: true,
        changed: true,
        message: `Added "${title}" on ${formatDayLong(args.event_date)} to your calendar.`,
        data: { eventId: id },
      };
    }

    case "update_event": {
      let event: Record<string, unknown> | null = null;
      if (args.event_id) {
        event = await first<Record<string, unknown>>(
          `SELECT * FROM calendar_events WHERE id = ? AND user_id = ?`,
          [String(args.event_id), ctx.userId],
        );
      } else if (args.event_title) {
        const want = String(args.event_title).toLowerCase();
        const rows = await all<Record<string, unknown>>(
          `SELECT * FROM calendar_events WHERE user_id = ? ORDER BY event_date ASC`,
          [ctx.userId],
        );
        const matches = rows.filter((e) => String(e.title).toLowerCase().includes(want));
        if (matches.length > 1)
          return bad(`Several events match: ${matches.map((e) => String(e.title)).join(", ")}. Which one?`);
        event = matches[0] ?? null;
      }
      if (!event) return bad("I couldn't find that calendar event.");
      const sets: string[] = [];
      const params: unknown[] = [];
      if (args.new_title) {
        sets.push("title = ?");
        params.push(String(args.new_title).trim());
      }
      if (args.event_type && EVENT_TYPES.includes(String(args.event_type))) {
        sets.push("event_type = ?");
        params.push(String(args.event_type));
      }
      if (args.event_date) {
        if (!isDay(args.event_date)) return bad("That date isn't valid. Use YYYY-MM-DD.");
        sets.push("event_date = ?");
        params.push(args.event_date);
      }
      if (args.description !== undefined) {
        sets.push("description = ?");
        params.push(args.description ? String(args.description) : null);
      }
      if (!sets.length) return bad("I didn't catch what should change on this event.");
      params.push(String(event.id), ctx.userId);
      await run(`UPDATE calendar_events SET ${sets.join(", ")} WHERE id = ? AND user_id = ?`, params);
      if (event.event_type === "in_sem_exam" || event.event_type === "end_sem_exam") {
        await run(
          `UPDATE examinations SET exam_date = COALESCE(?, exam_date), exam_name = COALESCE(?, exam_name) WHERE calendar_event_id = ? AND user_id = ?`,
          [args.event_date ? String(args.event_date) : null, args.new_title ? String(args.new_title) : null, String(event.id), ctx.userId],
        );
      }
      return { ok: true, changed: true, message: `Updated "${String(args.new_title || event.title)}" on your calendar.` };
    }

    case "delete_event": {
      let event: Record<string, unknown> | null = null;
      if (args.event_id) {
        event = await first<Record<string, unknown>>(
          `SELECT * FROM calendar_events WHERE id = ? AND user_id = ?`,
          [String(args.event_id), ctx.userId],
        );
      } else if (args.event_title) {
        event =
          (await first<Record<string, unknown>>(
            `SELECT * FROM calendar_events WHERE user_id = ? AND LOWER(title) LIKE LOWER(?) LIMIT 1`,
            [ctx.userId, `%${String(args.event_title)}%`],
          )) ?? null;
      }
      if (!event) return bad("I couldn't find that calendar event.");
      await run(`DELETE FROM calendar_events WHERE id = ? AND user_id = ?`, [String(event.id), ctx.userId]);
      return { ok: true, changed: true, message: `Removed "${String(event.title)}" from your calendar.` };
    }

    case "organize_document": {
      if (!args.document_id) return bad("Which uploaded document should I organise?");
      const row = await getNoteRow(String(args.document_id));
      if (!row || String(row.owner_id) !== ctx.userId)
        return bad("I can't find that upload in your workspace, so nothing was saved.");
      const docType = String(args.doc_type ?? "notes");

      if (docType === "syllabus") {
        const foundExam = await ensureExam(ctx, args.exam_id, args.exam_name);
        if (!foundExam.exam) return bad(foundExam.error ?? "Which exam is this syllabus for?");
        const examName = String(foundExam.exam.exam_name);
        const fileName = syllabusFileName(examName);
        try {
          const result = await applySyllabus({
            userId: ctx.userId,
            examId: String(foundExam.exam.id),
            noteId: String(row.id),
            fileKey: String(row.file_key),
            fileName,
            text: row.extracted_text ? String(row.extracted_text) : "",
          });
          const missingNote = result.missing.length
            ? ` ${result.missing.length} chapter(s) have no uploaded note yet.`
            : " Every chapter is linked to a note you already have.";
          return {
            ok: true,
            changed: true,
            message: `Syllabus filed under ${examName}: ${result.subjects} subject(s), ${result.chapters} chapter(s), ${result.linked} linked to your notes.${missingNote}`,
            data: { examId: String(foundExam.exam.id) },
          };
        } catch (err) {
          return bad((err as Error).message);
        }
      }

      if (docType === "notes") {
        const subjectName = String(args.subject ?? "").trim();
        if (!subjectName)
          return bad("Which subject should these notes go under? I won't guess the subject.");
        const chapterNumber = String(args.chapter_number ?? "").trim();
        const chapterName = String(args.chapter_name ?? "").trim();
        if (!chapterNumber && !chapterName)
          return bad("Which unit or chapter are these notes for? Give me the unit number or chapter name.");
        const subject = await resolveSubject(ctx.userId, subjectName, true);
        const fileName = noteFileName(subject?.name ?? subjectName, chapterNumber, chapterName);
        const title =
          typeof args.title === "string" && args.title.trim()
            ? args.title.trim()
            : humanTitle(subject?.name ?? subjectName, chapterNumber, chapterName);
        const visibility = args.visibility === "public" ? "public" : "private";
        await run(
          `UPDATE notes SET doc_type = 'notes', status = 'ready', subject_id = ?, title = ?, chapter_name = ?, chapter_number = ?, file_name = ?, visibility = ?, updated_at = ? WHERE id = ? AND owner_id = ?`,
          [
            subject?.id ?? null,
            title,
            chapterName || null,
            chapterNumber || null,
            fileName,
            visibility,
            nowISO(),
            String(row.id),
            ctx.userId,
          ],
        );
        return {
          ok: true,
          changed: true,
          message: `Filed as ${fileName} under ${subject?.name ?? subjectName}${chapterNumber ? ` → Unit ${chapterNumber}` : ""}${chapterName ? ` (${chapterName})` : ""}. It is ${visibility} and available in Notes.`,
          data: { noteId: String(row.id), fileName },
        };
      }

      await run(
        `UPDATE notes SET doc_type = 'other', status = 'ready', title = ?, updated_at = ? WHERE id = ? AND owner_id = ?`,
        [String(args.title ?? row.title ?? "Document"), nowISO(), String(row.id), ctx.userId],
      );
      return { ok: true, changed: true, message: "Stored the document in your workspace." };
    }

    case "set_note_visibility": {
      const found = await locateOwnedNote(ctx, args.note_id, args.note_title);
      if (!found.row) return bad(found.error ?? "Note not found.");
      const visibility = args.visibility === "public" ? "public" : "private";
      await run(
        `UPDATE notes SET visibility = ?, updated_at = ? WHERE id = ? AND owner_id = ?`,
        [visibility, nowISO(), String(found.row.id), ctx.userId],
      );
      return {
        ok: true,
        changed: true,
        message:
          visibility === "public"
            ? `"${String(found.row.title)}" is public now — students in Browse Notes can open and download it.`
            : `"${String(found.row.title)}" is private now. Only you can open it.`,
      };
    }

    case "rename_document": {
      const found = await locateOwnedNote(ctx, args.document_id, args.document_title);
      if (!found.row) return bad(found.error ?? "Document not found.");
      const newTitle = String(args.new_title ?? "").trim();
      if (!newTitle) return bad("What should the document be called?");
      const newFile = `${newTitle.replace(/[^\w\s.-]+/g, "").replace(/\s+/g, "_")}.pdf`;
      await run(`UPDATE notes SET title = ?, file_name = ?, updated_at = ? WHERE id = ? AND owner_id = ?`, [
        newTitle,
        newFile,
        nowISO(),
        String(found.row.id),
        ctx.userId,
      ]);
      return { ok: true, changed: true, message: `Renamed the document to "${newTitle}".` };
    }

    case "list_documents": {
      const notes = await listNotes(ctx.userId, {
        docType: "notes",
        subjectId: args.subject
          ? (await resolveSubject(ctx.userId, String(args.subject), false))?.id
          : undefined,
      });
      const others = await all<Record<string, unknown>>(
        `SELECT id, title, doc_type, visibility, file_name FROM notes WHERE owner_id = ? AND status = 'ready' AND doc_type <> 'notes'`,
        [ctx.userId],
      );
      return {
        ok: true,
        message: `You have ${notes.length} organised note(s) and ${others.length} other document(s).`,
        data: {
          notes: notes.map((n) => ({
            id: n.id,
            title: n.title,
            subject: n.subjectName,
            chapter: n.chapterName,
            unit: n.chapterNumber,
            visibility: n.visibility,
            url: `/api/notes/file?id=${n.id}`,
          })),
          otherDocuments: others.map((o) => ({
            id: String(o.id),
            title: String(o.title),
            type: String(o.doc_type),
            fileName: String(o.file_name),
            url: `/api/notes/file?id=${String(o.id)}`,
          })),
        },
      };
    }

    case "get_document_link": {
      const found = await locateOwnedNote(ctx, args.note_id, args.note_title);
      if (!found.row) return bad(found.error ?? "Document not found.");
      return {
        ok: true,
        message: `Here is the link to "${String(found.row.title)}".`,
        data: {
          id: String(found.row.id),
          title: String(found.row.title),
          url: `/api/notes/file?id=${String(found.row.id)}`,
          downloadUrl: `/api/notes/file?id=${String(found.row.id)}&download=1`,
        },
      };
    }

    case "delete_document": {
      const found = await locateOwnedNote(ctx, args.document_id, args.document_title);
      if (!found.row) return bad(found.error ?? "Document not found.");
      await run(`DELETE FROM notes WHERE id = ? AND owner_id = ?`, [String(found.row.id), ctx.userId]);
      await deleteFile(String(found.row.file_key));
      return { ok: true, changed: true, message: `Deleted "${String(found.row.title)}" and its stored file.` };
    }

    case "add_subject": {
      const name = String(args.name ?? "").trim();
      if (!name) return bad("What is the subject called?");
      const subject = await resolveSubject(ctx.userId, name, true);
      return { ok: true, changed: true, message: `${subject?.name} is in your subjects now, with its own Notes folder.` };
    }

    case "create_exam": {
      const name = String(args.exam_name ?? "").trim();
      if (!name) return bad("What is the exam called?");
      if (!isDay(args.exam_date)) return bad("I need the exam date (YYYY-MM-DD).");
      const type = args.exam_type === "end_sem_exam" ? "end_sem_exam" : "in_sem_exam";
      const existing = await first<{ id: string }>(
        `SELECT id FROM examinations WHERE user_id = ? AND LOWER(exam_name) = LOWER(?)`,
        [ctx.userId, name],
      );
      if (existing) {
        await run(`UPDATE examinations SET exam_date = ?, exam_type = ? WHERE id = ? AND user_id = ?`, [
          args.exam_date,
          type,
          existing.id,
          ctx.userId,
        ]);
        return { ok: true, changed: true, message: `Updated ${name} to ${formatDayLong(String(args.exam_date))}.` };
      }
      await run(
        `INSERT INTO examinations (id, user_id, exam_name, exam_type, exam_date, created_at) VALUES (?, ?, ?, ?, ?, ?)`,
        [newId("exm"), ctx.userId, name, type, args.exam_date, nowISO()],
      );
      return { ok: true, changed: true, message: `Created the ${name} section for ${formatDayLong(String(args.exam_date))}.` };
    }

    case "create_revision_plan": {
      const foundExam = await ensureExam(ctx, args.exam_id, args.exam_name);
      if (!foundExam.exam) return bad(foundExam.error ?? "Which exam should the timetable be for?");
      const minutes = Number(args.daily_minutes ?? 60);
      try {
        const plan = await createRevisionPlan({
          userId: ctx.userId,
          examId: String(foundExam.exam.id),
          dailyMinutes: Number.isFinite(minutes) ? minutes : 60,
          startDate: ctx.today,
        });
        return {
          ok: true,
          changed: true,
          message: `Revision timetable ready for ${String(foundExam.exam.exam_name)}: ${plan.chapters} chapter(s) across ${plan.days} day(s), about ${minutes} minutes a day. You can tick chapters and edit the plan in Exam Details.`,
          data: { planId: plan.planId },
        };
      } catch (err) {
        return bad((err as Error).message);
      }
    }

    case "mark_chapter_complete": {
      let task: Record<string, unknown> | null = null;
      if (args.task_id) {
        task = await first<Record<string, unknown>>(
          `SELECT * FROM revision_tasks WHERE id = ? AND user_id = ?`,
          [String(args.task_id), ctx.userId],
        );
      } else if (args.chapter_name) {
        const rows = await all<Record<string, unknown>>(
          `SELECT * FROM revision_tasks WHERE user_id = ? AND status = 'pending' AND LOWER(chapter_name) LIKE LOWER(?) ORDER BY scheduled_date ASC`,
          [ctx.userId, `%${String(args.chapter_name)}%`],
        );
        if (rows.length > 1)
          return bad(`Several chapters match: ${rows.map((r) => String(r.chapter_name)).join(", ")}. Which one?`);
        task = rows[0] ?? null;
      }
      if (!task) return bad("I couldn't find that chapter in your revision timetable.");
      const status = args.status === "pending" ? "pending" : "done";
      await run(`UPDATE revision_tasks SET status = ? WHERE id = ? AND user_id = ?`, [
        status,
        String(task.id),
        ctx.userId,
      ]);
      return {
        ok: true,
        changed: true,
        message: `${String(task.chapter_name)} is ${status === "done" ? "marked complete" : "back on your list"}.`,
      };
    }

    default:
      return bad(`Unknown tool: ${name}`);
  }
}
