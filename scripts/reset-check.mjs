// Password reset flow smoke test against the running dev server.
const BASE = process.env.BASE ?? "http://127.0.0.1:3000";
let failures = 0;
const check = (ok, label, extra = "") => {
  if (!ok) failures++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${extra ? `  ${extra}` : ""}`);
};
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

const email = `reset.${Date.now()}@college.edu`;
const OLD = "OriginalPass123";
const NEW = "BrandNewPass456";

// fresh account
const signup = await call("/api/auth/signup", {
  method: "POST",
  body: {
    fullName: "Reset Tester",
    rollNumber: "R-1",
    course: "B.Sc Physics",
    collegeName: "Reset College",
    currentSemester: "Semester 2",
    email,
    password: OLD,
  },
});
check(signup.status === 200, "account created", `status ${signup.status}`);
const originalCookie = signup.cookie;

// unknown email must not reveal anything and must not leak a token
const unknown = await call("/api/auth/forgot-password", { method: "POST", body: { email: "nobody@example.com" } });
check(unknown.status === 200 && !unknown.data.resetUrl, "unknown email gets a generic answer", JSON.stringify(unknown.data).slice(0, 90));

const badEmail = await call("/api/auth/forgot-password", { method: "POST", body: { email: "not-an-email" } });
check(badEmail.status === 400, "malformed email rejected", `status ${badEmail.status}`);

// request a reset
const forgot = await call("/api/auth/forgot-password", { method: "POST", body: { email } });
check(forgot.status === 200, "reset requested", `status ${forgot.status}`);
const resetUrl = forgot.data.resetUrl;
check(typeof resetUrl === "string" && resetUrl.includes("/reset-password?token="), "single-use link issued (no email provider configured)");
const token = resetUrl ? new URL(resetUrl).searchParams.get("token") : "";
check(/^[a-f0-9]{64}$/.test(token), "token is 64 hex chars");

const resetPage = await call(`/reset-password?token=${token}`);
check(resetPage.status === 200, "reset page renders", `status ${resetPage.status}`);

const weak = await call("/api/auth/reset-password", { method: "POST", body: { token, password: "short" } });
check(weak.status === 400, "short password rejected", `status ${weak.status}`);

const badToken = await call("/api/auth/reset-password", { method: "POST", body: { token: "a".repeat(64), password: NEW } });
check(badToken.status === 400, "forged token rejected", `status ${badToken.status}`);

const reset = await call("/api/auth/reset-password", { method: "POST", body: { token, password: NEW } });
check(reset.status === 200 && reset.cookie.startsWith("acadly_session="), "password reset + signed in", `status ${reset.status}`);

const oldLogin = await call("/api/auth/login", { method: "POST", body: { email, password: OLD } });
check(oldLogin.status === 401, "old password no longer works", `status ${oldLogin.status}`);

const newLogin = await call("/api/auth/login", { method: "POST", body: { email, password: NEW } });
check(newLogin.status === 200, "new password works", `status ${newLogin.status}`);

const reused = await call("/api/auth/reset-password", { method: "POST", body: { token, password: "AnotherPass789" } });
check(reused.status === 400, "link cannot be used twice", `status ${reused.status}`);

const staleSession = await call("/api/assignments", { cookie: originalCookie });
check(staleSession.status === 401, "sessions from before the reset are revoked", `status ${staleSession.status}`);

const freshSession = await call("/api/assignments", { cookie: reset.cookie });
check(freshSession.status === 200, "new session still valid", `status ${freshSession.status}`);

// a new request invalidates the previous unused link
const second = await call("/api/auth/forgot-password", { method: "POST", body: { email } });
check(second.status === 200 && second.data.resetUrl, "second reset requested");
const firstToken = new URL(second.data.resetUrl).searchParams.get("token");
const third = await call("/api/auth/forgot-password", { method: "POST", body: { email } });
check(third.status === 200 && third.data.resetUrl, "third reset requested");
const superseded = await call("/api/auth/reset-password", { method: "POST", body: { token: firstToken, password: "SupersededPass1" } });
check(superseded.status === 400, "older link is invalidated by a newer one", `status ${superseded.status}`);

const loginPage = await call("/login");
check(loginPage.status === 200 && loginPage.data.includes("Forgot password?"), "login page links to password reset");

const forgotPage = await call("/forgot-password");
check(forgotPage.status === 200 && forgotPage.data.includes("Forgot your password?"), "forgot-password page renders");

console.log(failures === 0 ? "\nALL CHECKS PASSED" : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
