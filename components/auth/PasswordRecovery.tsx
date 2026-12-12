"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { api, errorMessage } from "@/lib/client/api";
import { Brand } from "@/components/Brand";
import { Btn, Card, DoodleBooks, DoodlePencil, Field } from "@/components/sketch";

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative z-[1] mx-auto grid min-h-dvh w-full max-w-6xl items-center gap-6 px-4 py-8 lg:grid-cols-[1.05fr_1fr] lg:gap-10">
      <div className="hidden flex-col gap-4 lg:flex">
        <Brand href="/login" />
        <h1 className="hand text-[3.4rem] leading-[0.95] text-navy">
          Forgotten passwords,
          <br />
          <span className="ink-underline">not forgotten notebooks.</span>
        </h1>
        <p className="max-w-md text-[0.98rem] leading-relaxed text-pencil">
          Reset your password and everything — notes, deadlines, revision plans and reminders — is exactly where you
          left it.
        </p>
        <div className="flex items-end gap-3 text-inkblue/70">
          <DoodleBooks className="h-20 w-32" />
          <DoodlePencil className="h-16 w-16 rotate-12" />
        </div>
      </div>
      <Card className="p-4 sm:p-6" tilt="r">
        <div className="mb-4 flex items-center justify-between">
          <div className="lg:hidden">
            <Brand href="/login" compact />
          </div>
          <p className="note-font text-[0.72rem] uppercase tracking-[0.18em] text-pencil">account recovery</p>
        </div>
        {children}
      </Card>
    </div>
  );
}

export function ForgotPasswordScreen() {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ message: string; resetUrl?: string; delivered?: boolean; emailConfigured?: boolean } | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await api<{ message: string; resetUrl?: string; delivered?: boolean; emailConfigured?: boolean }>(
        "/api/auth/forgot-password",
        { method: "POST", body: JSON.stringify({ email }) },
      );
      setResult(res);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Shell>
      <h2 className="hand text-[2rem] leading-tight text-navy">Forgot your password?</h2>
      <p className="mt-1 text-[0.88rem] text-pencil">
        Type the email you signed up with and we&apos;ll send a one-time link to choose a new password.
      </p>
      <div className="divider-dashed my-3" />

      {error ? (
        <div className="mb-3 rounded-md border border-ink/40 bg-late/70 px-2.5 py-2 text-[0.85rem] text-ink" role="alert">
          {error}
        </div>
      ) : null}

      {result ? (
        <div className="space-y-3">
          <div className="rounded-md border border-ink/35 bg-done/60 px-2.5 py-2 text-[0.85rem] text-ink" role="status">
            {result.message}
          </div>
          {result.resetUrl ? (
            <div className="paper ruled p-3">
              <p className="note-font text-[0.8rem] text-pencil">
                Email delivery isn&apos;t configured in this environment, so open your reset link directly:
              </p>
              <Link href={result.resetUrl} className="btn btn-primary btn-sm mt-2 break-all">
                Choose a new password
              </Link>
            </div>
          ) : null}
          {!result.delivered && result.resetUrl === undefined && result.emailConfigured === false ? (
            <p className="note-font text-[0.82rem] text-pencil">
              Email delivery isn&apos;t set up on this deployment yet, so no message could be sent. Ask whoever runs
              this ACADLY install to add SMTP2GO credentials.
            </p>
          ) : null}
          <p className="note-font text-center text-[0.85rem] text-pencil">
            <Link href="/login" className="text-inkblue underline decoration-dotted">
              Back to sign in
            </Link>
          </p>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-2.5">
          <Field label="Email address">
            <input
              className="field"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@college.edu"
              required
              autoComplete="email"
            />
          </Field>
          <Btn variant="primary" className="w-full" type="submit" disabled={busy}>
            {busy ? "Sending…" : "Send reset link"}
          </Btn>
          <p className="note-font mt-1 text-center text-[0.85rem] text-pencil">
            Remembered it?{" "}
            <Link href="/login" className="text-inkblue underline decoration-dotted">
              Sign in
            </Link>
          </p>
        </form>
      )}
    </Shell>
  );
}

export function ResetPasswordScreen({ token }: { token: string }) {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password !== confirm) {
      setError("Those two passwords don't match.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await api<{ onboarded: boolean }>("/api/auth/reset-password", {
        method: "POST",
        body: JSON.stringify({ token, password }),
      });
      router.push(res.onboarded ? "/dashboard" : "/onboarding");
      router.refresh();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  if (!token) {
    return (
      <Shell>
        <h2 className="hand text-[2rem] leading-tight text-navy">That link is incomplete</h2>
        <p className="mt-1 text-[0.88rem] text-pencil">
          This page needs a reset token. Request a fresh link and open it from your email.
        </p>
        <div className="divider-dashed my-3" />
        <Link href="/forgot-password" className="btn btn-primary w-full">
          Request a new link
        </Link>
      </Shell>
    );
  }

  return (
    <Shell>
      <h2 className="hand text-[2rem] leading-tight text-navy">Choose a new password</h2>
      <p className="mt-1 text-[0.88rem] text-pencil">
        This link works once. After you save, you&apos;ll be signed in on this device and signed out everywhere else.
      </p>
      <div className="divider-dashed my-3" />

      {error ? (
        <div className="mb-3 rounded-md border border-ink/40 bg-late/70 px-2.5 py-2 text-[0.85rem] text-ink" role="alert">
          {error}
        </div>
      ) : null}

      <form onSubmit={submit} className="space-y-2.5">
        <Field label="New password" hint="At least 8 characters.">
          <input
            className="field"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="••••••••"
            required
            minLength={8}
            autoComplete="new-password"
          />
        </Field>
        <Field label="Confirm new password">
          <input
            className="field"
            type="password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            placeholder="••••••••"
            required
            minLength={8}
            autoComplete="new-password"
          />
        </Field>
        <Btn variant="primary" className="w-full" type="submit" disabled={busy}>
          {busy ? "Saving…" : "Save new password"}
        </Btn>
        <p className="note-font mt-1 text-center text-[0.85rem] text-pencil">
          Link expired?{" "}
          <Link href="/forgot-password" className="text-inkblue underline decoration-dotted">
            Request another
          </Link>
        </p>
      </form>
    </Shell>
  );
}
