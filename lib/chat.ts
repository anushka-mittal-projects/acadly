import { aiChat } from "./ai";
import { all, first, newId, nowISO, run } from "./db";
import { describeEventType, diffDays, formatDayLong, relativeDay, todayKey } from "./dates";
import { listAssignments, listEvents, listExams, listRevisionPlans, listSubjects } from "./queries";
import { ensureReminders } from "./reminders";
import { CHAT_TOOLS, executeTool, type ToolContext } from "./tools";
import type { ChatMessageRecord, Profile, SessionUser } from "./types";

export const CONTEXT_WINDOW = 16;

const SYSTEM_PROMPT = `You are Acadly — a calm, organised academic assistant living inside a student's digital notebook.

You handle academic organisation only: documents (notes, assignments, syllabi, academic calendars), subjects and chapters, deadlines and the calendar, exam preparation, revision timetables, reminders and sharing notes.

Hard rules:
1. Only use the student's real stored data shown in the CONTEXT block. Never invent subjects, chapters, dates, deadlines, files or records.
2. If something needed for an action is missing (subject, chapter/unit, deadline, document), ask ONE clear follow-up question instead of guessing. Never assume a subject or a deadline.
3. Every change must go through a tool call. Never say you saved, renamed, moved, marked or shared something unless the tool result says ok: true.
4. If a tool returns ok: false, explain briefly what is missing or failed and ask for the missing detail. Do not claim success.
5. Deleting anything (document, assignment, event) needs explicit confirmation from the student first. Ask before calling a delete tool.
6. Deadlines are the student's local dates. When they say a weekday phrase, resolve it against TODAY from the context. Resolve weekday names by the next occurrence of that weekday (never a past date). Use YYYY-MM-DD in tools.
7. When sharing a document, include the secure link returned by the tool exactly as given (for example /api/notes/file?id=...) as a markdown link.
8. You are not a study tutor: do not explain academic subjects or solve coursework. You organise.
9. Style: friendly, concise, notebook-like. 1–3 short sentences. No headings, no long lists unless the student asks. Use plain text, not markdown headings.
10. After a successful change, confirm it in one short sentence, mentioning the subject/unit and the date where relevant.

If the student uploads a document, a STAGED UPLOAD block appears with its id and any AI-suggested metadata. Use organize_document (notes/syllabus) or create_assignment with document_id (assignments). Ask for anything still missing.`;

export type ChatAttachmentInput = {
  id: string;
  fileName: string;
  suggestion?: Record<string, unknown> | null;
  kind?: string;
};

async function buildContext(user: SessionUser, today: string): Promise<string> {
  const [subjects, assignments, exams, events, plans, staged] = await Promise.all([
    listSubjects(user.id),
    listAssignments(user.id),
    listExams(user.id),
    listEvents(user.id, today, undefined),
    listRevisionPlans(user.id),
    all<Record<string, unknown>>(
      `SELECT id, title, file_name, doc_type, subject_id, chapter_name, chapter_number FROM notes WHERE owner_id = ? AND status = 'staged' ORDER BY created_at DESC`,
      [user.id],
    ),
  ]);

  const lines: string[] = [];
  const p = user.profile;
  lines.push(
    `STUDENT: ${p.fullName || "(name not set)"} — ${p.course || "course not set"}, ${p.collegeName || "college not set"}, ${p.currentSemester || p.currentYear || "semester not set"}.`,
  );
  lines.push(`TODAY (student local): ${today} (${formatDayLong(today)})`);
  lines.push(
    `SUBJECTS: ${subjects.length ? subjects.map((s) => s.name).join(", ") : "(none yet)"}`,
  );

  lines.push(`\nASSIGNMENTS (${assignments.length}):`);
  if (!assignments.length) lines.push("- none");
  for (const a of assignments.slice(0, 40)) {
    lines.push(
      `- id=${a.id} | [${a.status}] "${a.title}" | ${a.subjectName ?? "no subject"} | due ${a.deadlineDate} (${relativeDay(a.deadlineDate, today)})${a.fileName ? ` | file: ${a.fileName}` : ""}`,
    );
  }

  lines.push(`\nEXAMINATIONS (${exams.length}):`);
  if (!exams.length) lines.push("- none");
  for (const e of exams) {
    const syllabus = e.items.length
      ? `syllabus uploaded: ${e.items.length} chapters, ${e.items.filter((i) => i.linkedNoteId).length} linked to notes`
      : "SYLLABUS MISSING";
    lines.push(
      `- id=${e.id} | ${e.examName} (${e.examType}) | ${e.examDate ?? "no date"}${e.examDate ? ` (${relativeDay(e.examDate, today)})` : ""} | ${syllabus}`,
    );
  }

  lines.push(`\nUPCOMING ACADEMIC EVENTS (from today):`);
  if (!events.length) lines.push("- none");
  for (const ev of events.slice(0, 30)) {
    lines.push(`- id=${ev.id} | ${ev.eventDate} | ${describeEventType(ev.eventType)}: ${ev.title}`);
  }

  const readyNotes = await all<Record<string, unknown>>(
    `SELECT n.id, n.title, n.chapter_name, n.chapter_number, n.visibility, n.doc_type, s.name AS subject_name
     FROM notes n LEFT JOIN subjects s ON s.id = n.subject_id
     WHERE n.owner_id = ? AND n.status = 'ready' AND n.doc_type IN ('notes','syllabus','other')
     ORDER BY n.updated_at DESC LIMIT 60`,
    [user.id],
  );
  lines.push(`\nDOCUMENTS (${readyNotes.length}):`);
  if (!readyNotes.length) lines.push("- none");
  for (const n of readyNotes) {
    lines.push(
      `- id=${String(n.id)} | ${String(n.doc_type)} | "${String(n.title)}" | ${String(n.subject_name ?? "no subject")}${n.chapter_number ? ` | unit ${String(n.chapter_number)}` : ""}${n.chapter_name ? ` | ${String(n.chapter_name)}` : ""} | ${String(n.visibility)}`,
    );
  }

  lines.push(`\nSTAGED UPLOADS AWAITING ORGANISATION (${staged.length}):`);
  if (!staged.length) lines.push("- none");
  for (const s of staged) {
    lines.push(`- id=${String(s.id)} | original file: ${String(s.file_name)}`);
  }

  lines.push(`\nREVISION PLANS:`);
  if (!plans.length) lines.push("- none");
  for (const plan of plans) {
    const done = plan.tasks.filter((t) => t.status === "done").length;
    const next = plan.tasks.find((t) => t.status === "pending");
    lines.push(
      `- ${plan.examName}: ${plan.tasks.length} tasks, ${done} completed, ${plan.tasks.length - done} remaining${next ? `, next: ${next.chapterName} (${next.subjectLabel}) on ${next.scheduledDate}` : ""}`,
    );
  }

  const upcoming = assignments.filter((a) => a.status === "pending" && diffDays(today, a.deadlineDate) <= 10);
  if (upcoming.length) {
    lines.push(`\nNEAR DEADLINES: ${upcoming.map((a) => `${a.title} (${a.deadlineDate})`).join("; ")}`);
  }

  return lines.join("\n");
}

export async function chatHistory(userId: string, limit = 80): Promise<ChatMessageRecord[]> {
  const rows = await all<Record<string, unknown>>(
    `SELECT * FROM chat_messages WHERE user_id = ? ORDER BY created_at DESC LIMIT ?`,
    [userId, limit],
  );
  return rows.reverse().map((r) => ({
    id: String(r.id),
    role: r.role === "user" ? "user" : "assistant",
    content: String(r.content),
    kind: (r.kind as ChatMessageRecord["kind"]) ?? "text",
    createdAt: String(r.created_at),
  }));
}

export async function primeChat(user: SessionUser): Promise<void> {
  await ensureReminders(user.id, user.profile);
}

export type ChatTurnResult = {
  reply: string;
  actions: string[];
  stagedCount: number;
  organizedIds: string[];
  error?: string;
};

export async function runChatTurn(opts: {
  user: SessionUser;
  message: string;
  attachments?: ChatAttachmentInput[];
  tzOffset: number;
  today?: string;
}): Promise<ChatTurnResult> {
  const { user, message } = opts;
  const today = opts.today && /^\d{4}-\d{2}-\d{2}$/.test(opts.today) ? opts.today : todayKey();
  const ctx: ToolContext = {
    userId: user.id,
    profile: user.profile as Profile,
    tzOffset: opts.tzOffset,
    today,
  };

  await run(
    `INSERT INTO chat_messages (id, user_id, role, content, kind, created_at) VALUES (?, ?, 'user', ?, 'text', ?)`,
    [newId("msg"), user.id, message, nowISO()],
  );

  const context = await buildContext(user, today);
  const history = (
    await all<Record<string, unknown>>(
      `SELECT role, content FROM chat_messages WHERE user_id = ? AND kind = 'text' ORDER BY created_at DESC LIMIT ?`,
      [user.id, CONTEXT_WINDOW * 2],
    )
  ).reverse();

  const attachmentsBlock = (opts.attachments ?? [])
    .map(
      (a) =>
        `STAGED UPLOAD id=${a.id} original file=${a.fileName}${a.kind ? ` | intended type: ${a.kind}` : ""}${a.suggestion ? ` | AI suggested: ${JSON.stringify(a.suggestion)}` : ""}`,
    )
    .join("\n");

  const userContent = [
    message,
    "",
    "---",
    context,
    attachmentsBlock ? `\n${attachmentsBlock}` : "",
    `\nSTUDENT LOCAL OFFSET (minutes east of UTC): ${opts.tzOffset}`,
  ].join("\n");

  const messages: { role: string; content: unknown; tool_calls?: unknown; tool_call_id?: string }[] = [
    { role: "system", content: SYSTEM_PROMPT },
    ...history.slice(0, -1).map((h) => ({
      role: String(h.role),
      content: String(h.content),
    })),
    { role: "user", content: userContent },
  ];

  const stagedBefore = (
    await all<{ id: string }>(`SELECT id FROM notes WHERE owner_id = ? AND status = 'staged'`, [user.id])
  ).map((r) => String(r.id));

  const actions: string[] = [];
  let finalText = "";
  let lastError: string | undefined;

  for (let step = 0; step < 5; step++) {
    const reply = await aiChat({ messages: messages as never, tools: CHAT_TOOLS, temperature: 0.25 });
    if (!reply.toolCalls.length) {
      finalText = reply.content.trim();
      break;
    }
    messages.push({
      role: "assistant",
      content: reply.content || null,
      tool_calls: reply.toolCalls,
    });
    for (const call of reply.toolCalls) {
      let result;
      try {
        const args = JSON.parse(call.function.arguments || "{}");
        result = await executeTool(call.function.name, args, ctx);
      } catch (err) {
        result = { ok: false, message: `That action failed: ${(err as Error).message}` };
      }
      if (result.ok && result.changed) actions.push(result.message);
      if (!result.ok) lastError = result.message;
      messages.push({
        role: "tool",
        tool_call_id: call.id,
        content: JSON.stringify({ ok: result.ok, message: result.message, data: result.data ?? null }),
      });
    }
  }

  if (!finalText) {
    finalText = actions.length
      ? actions.join(" ")
      : lastError
        ? lastError
        : "I couldn't complete that. Could you rephrase it for me?";
  }

  await run(
    `INSERT INTO chat_messages (id, user_id, role, content, kind, created_at) VALUES (?, ?, 'assistant', ?, 'text', ?)`,
    [newId("msg"), user.id, finalText, nowISO()],
  );
  for (const action of actions) {
    await run(
      `INSERT INTO chat_messages (id, user_id, role, content, kind, created_at) VALUES (?, ?, 'assistant', ?, 'action', ?)`,
      [newId("msg"), user.id, action, nowISO()],
    );
  }

  const stagedAfter = (
    await all<{ id: string }>(`SELECT id FROM notes WHERE owner_id = ? AND status = 'staged'`, [user.id])
  ).map((r) => String(r.id));

  return {
    reply: finalText,
    actions,
    stagedCount: stagedAfter.length,
    organizedIds: stagedBefore.filter((id) => !stagedAfter.includes(id)),
  };
}
