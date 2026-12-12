"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { api, errorMessage } from "@/lib/client/api";
import { Brand } from "@/components/Brand";
import { Btn, Card, DoodleBooks, DoodleClip, DoodlePencil, Field, StickyNote } from "@/components/sketch";

function GoogleIcon() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" aria-hidden>
      <path fill="#4285F4" d="M21.6 12.2c0-.7-.1-1.4-.2-2H12v3.9h5.4a4.6 4.6 0 0 1-2 3v2.5h3.2c1.9-1.7 3-4.3 3-7.4z" />
      <path fill="#34A853" d="M12 22c2.7 0 4.9-.9 6.6-2.4l-3.2-2.5c-.9.6-2 1-3.4 1a6 6 0 0 1-5.6-4.1H3.1v2.6A10 10 0 0 0 12 22z" />
      <path fill="#FBBC05" d="M6.4 14a6 6 0 0 1 0-3.9V7.5H3.1a10 10 0 0 0 0 9z" />
      <path fill="#EA4335" d="M12 6.1c1.5 0 2.8.5 3.8 1.5l2.8-2.8A10 10 0 0 0 3.1 7.5l3.3 2.6A6 6 0 0 1 12 6.1z" />
    </svg>
  );
}

const ERROR_COPY: Record<string, string> = {
  google_not_configured:
    "Google sign-in isn't connected yet. Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET as project secrets, then it will appear here.",
  google_state: "That Google sign-in attempt expired. Please try again.",
  google_token: "Google didn't complete the sign-in. Please try again.",
  google_profile: "Google didn't share your profile. Please try again.",
  google_email: "Google didn't share an email address for this account.",
};

export function AuthScreen({ mode, initialError }: { mode: "login" | "signup"; initialError?: string }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(initialError ? ERROR_COPY[initialError] ?? initialError : null);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({
    fullName: "",
    rollNumber: "",
    course: "",
    collegeName: "",
    currentSemester: "",
    email: "",
    password: "",
  });

  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((prev) => ({ ...prev, [key]: e.target.value }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (mode === "signup") {
        await api("/api/auth/signup", { method: "POST", body: JSON.stringify(form) });
        router.push("/onboarding");
        router.refresh();
      } else {
        const res = await api<{ onboarded: boolean }>("/api/auth/login", {
          method: "POST",
          body: JSON.stringify({ email: form.email, password: form.password }),
        });
        router.push(res.onboarded ? "/dashboard" : "/onboarding");
        router.refresh();
      }
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  return (
    <div className="relative z-[1] mx-auto grid min-h-dvh w-full max-w-6xl items-center gap-6 px-4 py-8 lg:grid-cols-[1.05fr_1fr] lg:gap-10">
      <div className="hidden flex-col gap-4 lg:flex">
        <Brand href="/login" />
        <h1 className="hand text-[3.4rem] leading-[0.95] text-navy">
          Your academic life,
          <br />
          <span className="ink-underline">intelligently organized.</span>
        </h1>
        <p className="max-w-md text-[0.98rem] leading-relaxed text-pencil">
          Calendar, notes, assignments, exam syllabi and revision plans — kept in one beautiful notebook that files
          things for you.
        </p>
        <div className="flex items-end gap-3 text-inkblue/70">
          <DoodleBooks className="h-20 w-32" />
          <DoodlePencil className="h-16 w-16 rotate-12" />
          <DoodleClip className="h-16 w-10 -rotate-6" />
        </div>
        <div className="flex gap-3">
          <StickyNote className="max-w-[13rem] p-3">
            <p className="note-font text-[0.9rem] leading-snug text-ink">“I uploaded the syllabus and it linked every chapter.”</p>
            <p className="note-font mt-1 text-[0.72rem] text-ink/60">— a very organised student</p>
          </StickyNote>
          <div className="paper ruled hidden w-[11rem] p-3 sm:block">
            <p className="hand text-lg text-navy">This week</p>
            <ul className="note-font mt-1 space-y-0.5 text-[0.82rem] text-ink/80">
              <li>☑ Unit 3 notes filed</li>
              <li>☐ Physics assignment</li>
              <li>✎ Revision plan</li>
            </ul>
          </div>
        </div>
      </div>

      <Card className="p-4 sm:p-6" tilt="r">
        <div className="mb-4 flex items-center justify-between">
          <div className="lg:hidden">
            <Brand href={mode === "login" ? "/login" : "/signup"} compact />
          </div>
          <p className="note-font text-[0.72rem] uppercase tracking-[0.18em] text-pencil">
            {mode === "login" ? "welcome back" : "new notebook"}
          </p>
        </div>
        <h2 className="hand text-[2rem] leading-tight text-navy">
          {mode === "login" ? "Sign in to Acadly" : "Create your notebook"}
        </h2>
        <p className="mt-1 text-[0.88rem] text-pencil">
          {mode === "login"
            ? "Your notes, deadlines and reminders are exactly where you left them."
            : "Five quick details and your workspace is ready."}
        </p>

        <div className="divider-dashed my-3" />

        {error ? (
          <div className="mb-3 rounded-md border border-ink/40 bg-late/70 px-2.5 py-2 text-[0.85rem] text-ink" role="alert">
            {error}
          </div>
        ) : null}

        <form onSubmit={submit} className="space-y-2.5">
          {mode === "signup" ? (
            <>
              <Field label="Full name">
                <input className="field" value={form.fullName} onChange={set("fullName")} placeholder="Anushka Mittal" required autoComplete="name" />
              </Field>
              <div className="grid gap-2.5 sm:grid-cols-2">
                <Field label="Roll number">
                  <input className="field" value={form.rollNumber} onChange={set("rollNumber")} placeholder="12345" required />
                </Field>
                <Field label="Current year / semester">
                  <input className="field" value={form.currentSemester} onChange={set("currentSemester")} placeholder="Semester 1" required />
                </Field>
              </div>
              <Field label="Course">
                <input className="field" value={form.course} onChange={set("course")} placeholder="B.Tech Mechanical Engineering" required />
              </Field>
              <Field label="College / University">
                <input className="field" value={form.collegeName} onChange={set("collegeName")} placeholder="Example University" required />
              </Field>
            </>
          ) : null}

          <Field label="Email address">
            <input className="field" type="email" value={form.email} onChange={set("email")} placeholder="you@college.edu" required autoComplete="email" />
          </Field>
          <Field label="Password" hint={mode === "signup" ? "At least 8 characters." : undefined}>
            <input
              className="field"
              type="password"
              value={form.password}
              onChange={set("password")}
              placeholder="••••••••"
              required
              minLength={8}
              autoComplete={mode === "signup" ? "new-password" : "current-password"}
            />
          </Field>
          {mode === "login" ? (
            <p className="note-font -mt-1 text-right text-[0.82rem]">
              <Link href="/forgot-password" className="text-inkblue underline decoration-dotted">
                Forgot password?
              </Link>
            </p>
          ) : null}

          <Btn variant="primary" className="w-full" type="submit" disabled={busy}>
            {busy ? "One moment…" : mode === "login" ? "Sign in" : "Create my account"}
          </Btn>
        </form>

        <div className="my-3 flex items-center gap-2">
          <div className="h-px flex-1 bg-ink/20" />
          <span className="note-font text-[0.75rem] uppercase tracking-wide text-pencil">or</span>
          <div className="h-px flex-1 bg-ink/20" />
        </div>

        <a href="/api/auth/google" className="btn w-full">
          <GoogleIcon /> Continue with Google
        </a>

        <p className="note-font mt-3 text-center text-[0.85rem] text-pencil">
          {mode === "login" ? (
            <>
              No notebook yet?{" "}
              <Link href="/signup" className="text-inkblue underline decoration-dotted">
                Create one
              </Link>
            </>
          ) : (
            <>
              Already have one?{" "}
              <Link href="/login" className="text-inkblue underline decoration-dotted">
                Sign in
              </Link>
            </>
          )}
        </p>
      </Card>
    </div>
  );
}
