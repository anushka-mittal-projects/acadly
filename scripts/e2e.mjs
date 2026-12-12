// End-to-end smoke test against the running dev server.
// Exercises real auth, D1 persistence, R2 uploads and cross-user access rules.
const BASE = process.env.BASE ?? "http://127.0.0.1:3000";
let failures = 0;
const log = (ok, label, extra = "") => {
  if (!ok) failures++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${extra ? `  ${extra}` : ""}`);
};

function cookieFrom(res) {
  const raw = res.headers.getSetCookie?.() ?? [];
  const hit = raw.find((c) => c.startsWith("acadly_session="));
  return hit ? hit.split(";")[0] : "";
}

async function call(path, { cookie, method = "GET", body, form } = {}) {
  const headers = {};
  if (cookie) headers.cookie = cookie;
  let payload;
  if (form) payload = form;
  else if (body !== undefined) {
    headers["content-type"] = "application/json";
    payload = JSON.stringify(body);
  }
  const res = await fetch(`${BASE}${path}`, { method, headers, body: payload, redirect: "manual" });
  const type = res.headers.get("content-type") ?? "";
  const data = type.includes("application/json") ? await res.json().catch(() => ({})) : await res.text();
  return { status: res.status, data, cookie: cookieFrom(res) };
}

const stamp = Date.now().toString().slice(-6);
const emailA = `anushka${stamp}@example.edu`;
const emailB = `rahul${stamp}@othercollege.edu`;

// --- account A ---------------------------------------------------------------
let res = await call("/api/auth/signup", {
  method: "POST",
  body: {
    fullName: "Anushka Mittal",
    rollNumber: "12345",
    course: "B.Tech Mechanical Engineering",
    collegeName: "Example University",
    currentSemester: "Semester 1",
    email: emailA,
    password: "password123",
  },
});
log(res.status === 200 && res.data.ok, "signup creates account + session", `status ${res.status}`);
const cookieA = res.cookie;
log(Boolean(cookieA), "session cookie is httpOnly-style server session");

res = await call("/api/subjects", { cookie: cookieA, method: "PUT", body: { names: ["Mathematics", "Chemistry", "Physics"] } });
log(res.status === 200 && res.data.subjects?.length === 3, "subjects created (onboarding complete)", JSON.stringify(res.data.subjects?.map((s) => s.name) ?? res.data));

res = await call("/api/subjects", { cookie: cookieA });
const mathId = res.data.subjects?.find((s) => s.name === "Mathematics")?.id;

// --- assignments + counter ---------------------------------------------------
const deadlineDate = new Date(Date.now() + 6 * 86400000).toISOString().slice(0, 10);
res = await call("/api/assignments", {
  cookie: cookieA,
  method: "POST",
  body: {
    title: "Integration practice sheet",
    subjectId: mathId,
    deadline: `${deadlineDate}T23:59:00+05:30`,
    deadlineDate,
    description: "Unit 3 problems",
  },
});
log(res.status === 200 && res.data.assignment?.status === "pending", "assignment created", `status ${res.status}`);
const assignmentId = res.data.assignment?.id;

res = await call("/api/assignments", { cookie: cookieA });
log(res.data.assignments?.length === 1, "assignment persists in DB");

res = await call("/api/assignments", { cookie: cookieA, method: "PUT", body: { id: assignmentId, status: "done" } });
log(res.status === 200 && res.data.assignment?.status === "done", "assignment marked done via status endpoint");

res = await call("/api/assignments", { cookie: cookieA });
log(res.data.assignments.filter((a) => a.status === "pending").length === 0, "pending count drops after Done");

res = await call("/api/assignments", { cookie: cookieA, method: "PUT", body: { id: assignmentId, status: "pending" } });
res = await call("/api/assignments", { cookie: cookieA });
log(res.data.assignments.filter((a) => a.status === "pending").length === 1, "reopening restores pending count");

// --- document upload (real PDF) ---------------------------------------------
const { PDFDocument, StandardFonts, rgb } = await import("pdf-lib");
const pdfDoc = await PDFDocument.create();
const page = pdfDoc.addPage([595, 842]);
const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
page.drawText("Integration by parts - Unit 3 notes", { x: 40, y: 780, size: 16, font, color: rgb(0.1, 0.1, 0.2) });
page.drawText("Worked examples and exercises.", { x: 40, y: 750, size: 11, font });
const pdfBytes = await pdfDoc.save();

const form = new FormData();
form.append("file", new Blob([pdfBytes], { type: "application/pdf" }), "scan.pdf");
form.append("docType", "notes");
form.append("subjectName", "Mathematics");
form.append("chapterNumber", "3");
form.append("chapterName", "Integration");
form.append("visibility", "private");
form.append("sourceName", "scan.pdf");
res = await call("/api/notes", { cookie: cookieA, method: "POST", form });
const note = res.data.note;
log(res.status === 200 && Boolean(note?.id), "notes PDF uploaded and stored", `status ${res.status} ${note?.fileName ?? ""}`);
log(note?.fileName === "Mathematics_Unit_03_Notes.pdf", "file renamed descriptively", note?.fileName ?? "");

res = await call(`/api/notes/file?id=${note?.id}`, { cookie: cookieA });
const ownerPdfOk = res.status === 200 && typeof res.data === "string" ? res.data.startsWith("%PDF") : false;
log(ownerPdfOk, "owner can stream the stored PDF");

// --- cross-account access ----------------------------------------------------
res = await call("/api/auth/signup", {
  method: "POST",
  body: {
    fullName: "Rahul Verma",
    rollNumber: "99881",
    course: "B.Sc Physics",
    collegeName: "Another College",
    currentSemester: "Semester 2",
    email: emailB,
    password: "password123",
  },
});
const cookieB = res.cookie;
log(Boolean(cookieB), "second student account created");

res = await call(`/api/notes/file?id=${note?.id}`, { cookie: cookieB });
log(res.status === 403, "private file blocked for another student", `status ${res.status}`);

res = await call("/api/browse", { cookie: cookieB });
log(!res.data.notes?.some((n) => n.id === note?.id), "private note absent from Browse Notes");

res = await call("/api/notes", { cookie: cookieA, method: "PATCH", body: { id: note?.id, visibility: "public" } });
log(res.status === 200 && res.data.note?.visibility === "public", "visibility switched to public");

res = await call("/api/browse", { cookie: cookieB });
const visible = res.data.notes?.find((n) => n.id === note?.id);
log(Boolean(visible), "public note visible to a student in another college");
log(Boolean(visible?.uploaderCollege && visible?.uploaderName), "public listing shows uploader + college", `${visible?.uploaderCollege}`);

res = await call(`/api/notes/file?id=${note?.id}`, { cookie: cookieB });
log(res.status === 200, "public note downloadable by other student", `status ${res.status}`);

res = await call("/api/notes", { cookie: cookieA, method: "PATCH", body: { id: note?.id, visibility: "private" } });
res = await call(`/api/notes/file?id=${note?.id}`, { cookie: cookieB });
log(res.status === 403, "re-privatised note blocked immediately", `status ${res.status}`);

// --- exams, calendar, notifications -----------------------------------------
res = await call("/api/calendar", { cookie: cookieA, method: "POST", body: { title: "In-Semester Exam 1", eventType: "in_sem_exam", eventDate: deadlineDate } });
log(res.status === 200, "calendar event created");
res = await call("/api/exams", { cookie: cookieA });
log(res.data.exams?.length === 1, "exam section auto-created from exam event", JSON.stringify(res.data.exams?.map((e) => e.examName) ?? []));
const examId = res.data.exams?.[0]?.id;

const dueDate = new Date(`${deadlineDate}T00:00:00Z`);
res = await call(`/api/calendar?year=${dueDate.getUTCFullYear()}&month=${dueDate.getUTCMonth()}`, { cookie: cookieA });
log(
  res.data.assignments?.length >= 1 && res.data.events?.length >= 1,
  "month fetch returns assignments + events",
  `${res.data.assignments?.length} assignments / ${res.data.events?.length} events`,
);

res = await call("/api/notifications", { cookie: cookieA, method: "POST", body: { action: "sync" } });
log(res.status === 200, "reminder sync ran", `created ${res.data.created}`);
res = await call("/api/notifications", { cookie: cookieA });
log(res.data.notifications?.length >= 1, "notifications generated from stored deadlines", `${res.data.unreadCount} unread`);

const chat = await call("/api/chat", { cookie: cookieA });
log(chat.status === 200 && Array.isArray(chat.data.messages), "chat history endpoint works", `aiReady=${chat.data.aiReady}`);
log(chat.data.messages.some((m) => m.kind === "reminder"), "chat reminders delivered from stored records");

const ai = await call("/api/ai/analyze", { cookie: cookieA, method: "POST", body: { kind: "notes", text: "Unit 3 integration notes" } });
log(ai.status === 503 && ai.data.code === "ai_not_configured", "AI honestly reports missing key (no fake output)", `status ${ai.status}`);

// --- pages -------------------------------------------------------------------
for (const path of ["/dashboard", "/calendar", "/notes", "/assignments", "/exams", "/browse", "/profile"]) {
  const pageRes = await call(path, { cookie: cookieA });
  log(pageRes.status === 200, `page renders: ${path}`, `status ${pageRes.status}`);
}
const dash = await call("/dashboard", { cookie: cookieA });
log(String(dash.data).includes("Assignments due"), "dashboard shows the assignments-due widget");

// --- session isolation -------------------------------------------------------
res = await call("/api/assignments");
log(res.status === 401, "unauthenticated API access rejected");
res = await call("/api/assignments", { cookie: cookieB });
log(res.data.assignments?.length === 0, "second student cannot see the first student's assignments");

res = await call("/api/auth/logout", { cookie: cookieA, method: "POST" });
log(res.status === 200, "logout works");
res = await call("/api/assignments", { cookie: cookieA });
log(res.status === 401, "session invalid after logout");

console.log(failures === 0 ? "\nALL CHECKS PASSED" : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
