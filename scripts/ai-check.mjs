// Reports how the AI layer behaves for the current server configuration.
const BASE = process.env.BASE ?? "http://127.0.0.1:3000";
const cookieFrom = (res) => {
  const raw = res.headers.getSetCookie?.() ?? [];
  const hit = raw.find((c) => c.startsWith("acadly_session="));
  return hit ? hit.split(";")[0] : "";
};
async function call(path, { cookie, method = "GET", body } = {}) {
  const headers = {};
  if (cookie) headers.cookie = cookie;
  if (body !== undefined) headers["content-type"] = "application/json";
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    redirect: "manual",
  });
  const type = res.headers.get("content-type") ?? "";
  const data = type.includes("application/json") ? await res.json().catch(() => ({})) : await res.text();
  return { status: res.status, data, cookie: cookieFrom(res) };
}

const email = `ai.${Date.now()}@college.edu`;
const signup = await call("/api/auth/signup", {
  method: "POST",
  body: {
    fullName: "AI Probe",
    rollNumber: "AI-1",
    course: "B.Sc",
    collegeName: "Probe College",
    currentSemester: "Semester 1",
    email,
    password: "ProbePass123",
  },
});
const cookie = signup.cookie;

const status = await call("/api/chat", { cookie });
console.log("GET /api/chat ->", status.status);
console.log("  aiReady:", status.data.aiReady);
console.log("  aiSetup:", JSON.stringify(status.data.aiSetup ?? null).slice(0, 220));

const chat = await call("/api/chat", {
  cookie,
  method: "POST",
  body: { message: "Hello, what can you do?", tzOffset: 0 },
});
console.log("POST /api/chat ->", chat.status);
console.log("  code:", chat.data.code ?? null);
console.log("  error:", JSON.stringify(chat.data.error ?? null).slice(0, 300));

const analyze = await call("/api/ai/analyze", {
  cookie,
  method: "POST",
  body: { kind: "notes", text: "Unit 3: Thermodynamics. Chapter covers the first law." },
});
console.log("POST /api/ai/analyze ->", analyze.status);
console.log("  code:", analyze.data.code ?? null);
