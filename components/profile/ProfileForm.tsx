"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { api, errorMessage } from "@/lib/client/api";
import { useApp } from "@/components/providers/AppContext";
import { permissionState, requestBrowserPermission, showBrowserNotification } from "@/lib/client/notify";
import {
  Badge,
  Btn,
  Card,
  Field,
  IconCheck,
  IconDownload,
  IconEye,
  IconFolder,
  IconLogout,
  IconPlus,
  SectionTitle,
  Spinner,
} from "@/components/sketch";
import type { Subject } from "@/lib/types";

type ProfileProps = {
  email: string;
  profile: {
    fullName: string;
    rollNumber: string;
    course: string;
    collegeName: string;
    currentYear: string;
    currentSemester: string;
    notifyChat: boolean;
    notifyBrowser: boolean;
    notifyAssignments: boolean;
    notifyExams: boolean;
  };
  subjects: Subject[];
};

export function ProfileForm({ email, profile, subjects }: ProfileProps) {
  const { toast, bump } = useApp();
  const router = useRouter();
  const [form, setForm] = useState(profile);
  const [saving, setSaving] = useState(false);
  const [subjectList, setSubjectList] = useState(subjects);
  const [renameValue, setRenameValue] = useState<Record<string, string>>({});
  const [newSubject, setNewSubject] = useState("");
  const [calendar, setCalendar] = useState<{
    fileName: string;
    uploadedAt: string;
    fileUrl: string | null;
    eventCount: number;
  } | null>(null);
  const [permission, setPermission] = useState<NotificationPermission | "unsupported">("default");
  const [loadingCalendar, setLoadingCalendar] = useState(true);

  useEffect(() => {
    setPermission(permissionState());
    api<{ calendar: { fileName: string; uploadedAt: string; fileUrl: string | null } | null; events: unknown[] }>(
      "/api/academic-calendar",
    )
      .then((res) => {
        if (res.calendar) {
          setCalendar({
            fileName: res.calendar.fileName,
            uploadedAt: res.calendar.uploadedAt,
            fileUrl: res.calendar.fileUrl,
            eventCount: res.events.length,
          });
        }
      })
      .catch(() => undefined)
      .finally(() => setLoadingCalendar(false));
  }, []);

  const saveProfile = async () => {
    setSaving(true);
    try {
      await api("/api/profile", {
        method: "PATCH",
        body: JSON.stringify({
          fullName: form.fullName,
          rollNumber: form.rollNumber,
          course: form.course,
          collegeName: form.collegeName,
          currentYear: form.currentYear,
          currentSemester: form.currentSemester,
        }),
      });
      toast("Profile saved.");
      bump();
    } catch (err) {
      toast(errorMessage(err), "err");
    } finally {
      setSaving(false);
    }
  };

  const updatePref = async (key: keyof ProfileProps["profile"], value: boolean) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    try {
      await api("/api/profile", { method: "PATCH", body: JSON.stringify({ [key]: value }) });
      toast("Notification preference saved.");
      bump();
    } catch (err) {
      toast(errorMessage(err), "err");
    }
  };

  const enableBrowser = async () => {
    const result = await requestBrowserPermission();
    setPermission(result);
    if (result === "granted") {
      await updatePref("notifyBrowser", true);
      void showBrowserNotification("Acadly is watching your deadlines", "This is what a reminder looks like. You can turn them off any time.", "/dashboard");
      toast("Browser notifications enabled.");
    } else if (result === "denied") {
      toast("Your browser blocked notifications. You can re-allow them in site settings.", "err");
    } else if (result === "unsupported") {
      toast("This browser doesn't support notifications.", "err");
    }
  };

  const saveSubject = async (subject: Subject) => {
    const name = (renameValue[subject.id] ?? subject.name).trim();
    if (!name || name === subject.name) return;
    try {
      const res = await api<{ subjects: Subject[] }>("/api/subjects", {
        method: "PATCH",
        body: JSON.stringify({ id: subject.id, name }),
      });
      setSubjectList(res.subjects);
      toast("Subject renamed.");
      bump();
    } catch (err) {
      toast(errorMessage(err), "err");
    }
  };

  const addSubject = async () => {
    const name = newSubject.trim();
    if (!name) return;
    try {
      const res = await api<{ subjects: Subject[] }>("/api/subjects", { method: "POST", body: JSON.stringify({ names: [name] }) });
      setSubjectList(res.subjects);
      setNewSubject("");
      toast(`${name} added with its own folder.`);
      bump();
    } catch (err) {
      toast(errorMessage(err), "err");
    }
  };

  const deleteSubject = async (subject: Subject) => {
    if (!window.confirm(`Delete the subject “${subject.name}”? Its notes stay, but become unfiled.`)) return;
    try {
      const res = await api<{ subjects: Subject[] }>(`/api/subjects?id=${encodeURIComponent(subject.id)}`, { method: "DELETE" });
      setSubjectList(res.subjects);
      toast("Subject removed.");
      bump();
    } catch (err) {
      toast(errorMessage(err), "err");
    }
  };

  const logout = async () => {
    await api("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  };

  const toggleRow = (key: keyof ProfileProps["profile"], label: string, hint: string, disabled = false) => (
    <label className={`flex items-start justify-between gap-3 rounded-md border border-ink/20 bg-white/55 px-2.5 py-2 ${disabled ? "opacity-70" : ""}`}>
      <span>
        <span className="note-font block text-[0.92rem] text-ink">{label}</span>
        <span className="block text-[0.76rem] leading-snug text-pencil">{hint}</span>
      </span>
      <input
        type="checkbox"
        className="mt-1 h-4 w-4"
        checked={Boolean(form[key])}
        disabled={disabled}
        onChange={(e) => void updatePref(key, e.target.checked)}
      />
    </label>
  );

  return (
    <div className="space-y-3">
      <SectionTitle
        title="Profile & settings"
        note="Your details, subjects, reminder preferences and reference documents."
        right={
          <Badge className="bg-cream">
            <IconCheck size={12} /> signed in as {email}
          </Badge>
        }
      />

      <div className="grid gap-3 lg:grid-cols-2">
        <Card className="p-3 sm:p-4">
          <h3 className="hand text-[1.5rem] text-navy">Student details</h3>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            <Field label="Full name">
              <input className="field" value={form.fullName} onChange={(e) => setForm((p) => ({ ...p, fullName: e.target.value }))} />
            </Field>
            <Field label="Roll number">
              <input className="field" value={form.rollNumber} onChange={(e) => setForm((p) => ({ ...p, rollNumber: e.target.value }))} />
            </Field>
            <Field label="Course" className="sm:col-span-2">
              <input className="field" value={form.course} onChange={(e) => setForm((p) => ({ ...p, course: e.target.value }))} />
            </Field>
            <Field label="College / University" className="sm:col-span-2">
              <input className="field" value={form.collegeName} onChange={(e) => setForm((p) => ({ ...p, collegeName: e.target.value }))} />
            </Field>
            <Field label="Current year">
              <input className="field" value={form.currentYear} onChange={(e) => setForm((p) => ({ ...p, currentYear: e.target.value }))} />
            </Field>
            <Field label="Current semester">
              <input className="field" value={form.currentSemester} onChange={(e) => setForm((p) => ({ ...p, currentSemester: e.target.value }))} />
            </Field>
            <Field label="Email (sign-in)" className="sm:col-span-2">
              <input className="field bg-cream/50" value={email} readOnly />
            </Field>
          </div>
          <div className="mt-3 flex justify-end">
            <Btn variant="primary" onClick={() => void saveProfile()} disabled={saving}>
              {saving ? "Saving…" : "Save profile"}
            </Btn>
          </div>
        </Card>

        <div className="space-y-3">
          <Card className="p-3 sm:p-4">
            <h3 className="hand text-[1.5rem] text-navy">Subjects &amp; folders</h3>
            <p className="note-font text-[0.8rem] text-pencil">Each subject has a Notes folder and an Assignments folder.</p>
            <div className="mt-2 space-y-1.5">
              {subjectList.map((subject) => (
                <div key={subject.id} className="flex flex-wrap items-center gap-1.5 rounded-md border border-ink/20 bg-white/55 px-2 py-1">
                  <span className="text-inkblue">
                    <IconFolder size={16} />
                  </span>
                  <input
                    className="field !py-0.5 !text-[0.88rem] flex-1 min-w-[7rem]"
                    value={renameValue[subject.id] ?? subject.name}
                    onChange={(e) => setRenameValue((prev) => ({ ...prev, [subject.id]: e.target.value }))}
                    aria-label={`Rename ${subject.name}`}
                  />
                  <Btn size="sm" variant="ghost" onClick={() => void saveSubject(subject)}>
                    Save
                  </Btn>
                  <Btn size="sm" variant="ghost" onClick={() => void deleteSubject(subject)}>
                    Delete
                  </Btn>
                </div>
              ))}
              {!subjectList.length ? (
                <p className="note-font text-[0.82rem] text-pencil">No subjects yet — add your first one below.</p>
              ) : null}
            </div>
            <div className="mt-2 flex gap-1.5">
              <input
                className="field"
                value={newSubject}
                onChange={(e) => setNewSubject(e.target.value)}
                placeholder="Add a subject, e.g. Thermodynamics"
                aria-label="New subject name"
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    void addSubject();
                  }
                }}
              />
              <Btn size="sm" variant="accent" onClick={() => void addSubject()}>
                <IconPlus size={14} />
              </Btn>
            </div>
          </Card>

          <Card className="p-3 sm:p-4">
            <h3 className="hand text-[1.5rem] text-navy">Notifications</h3>
            <div className="mt-2 space-y-1.5">
              {toggleRow("notifyAssignments", "Assignment reminders", "Deadline reminders in chat and notifications.")}
              {toggleRow("notifyExams", "Exam reminders", "One-week and syllabus-missing prompts.")}
              {toggleRow("notifyChat", "Chat reminders", "Acadly writes reminders into the conversation.")}
              {toggleRow("notifyBrowser", "Browser notifications", "Shown by your browser, including when the tab is in the background.", permission !== "granted")}
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <Btn size="sm" onClick={() => void enableBrowser()} disabled={permission === "granted" || permission === "unsupported"}>
                {permission === "granted" ? "Browser notifications allowed" : "Allow browser notifications"}
              </Btn>
              <span className="note-font text-[0.76rem] text-pencil">
                Permission: {permission === "unsupported" ? "not supported here" : permission}
              </span>
              {permission === "granted" ? (
                <Btn
                  size="sm"
                  variant="ghost"
                  onClick={() => void showBrowserNotification("Test reminder", "Your Physics assignment is due in 5 days.", "/assignments")}
                >
                  Send test
                </Btn>
              ) : null}
            </div>
            <p className="note-font mt-1.5 text-[0.74rem] leading-snug text-pencil">
              Browsers only show notifications after you allow them, and background delivery depends on the browser and
              device. Chat reminders always arrive inside ACADLY.
            </p>
          </Card>
        </div>
      </div>

      <Card className="p-3 sm:p-4">
        <h3 className="hand text-[1.5rem] text-navy">Academic reference document</h3>
        <p className="note-font text-[0.8rem] text-pencil">
          The calendar you uploaded during onboarding is kept as the source document. It is separate from the interactive
          calendar, which shows your events and assignments.
        </p>
        {loadingCalendar ? (
          <Spinner label="Checking…" />
        ) : calendar ? (
          <div className="mt-2 flex flex-wrap items-center gap-2 rounded-md border border-ink/25 bg-white/55 px-2.5 py-2">
            <div className="min-w-0">
              <p className="note-font truncate text-[0.92rem] text-ink">{calendar.fileName}</p>
              <p className="text-[0.76rem] text-pencil">
                {calendar.eventCount} dates extracted · uploaded {calendar.uploadedAt.slice(0, 10)}
              </p>
            </div>
            {calendar.fileUrl ? (
              <div className="ml-auto flex gap-1.5">
                <a className="btn btn-sm" href={calendar.fileUrl} target="_blank" rel="noreferrer">
                  <IconEye size={13} /> Open
                </a>
                <a className="btn btn-sm btn-ghost" href={`${calendar.fileUrl}&download=1`}>
                  <IconDownload size={13} />
                </a>
              </div>
            ) : null}
          </div>
        ) : (
          <p className="note-font mt-1 text-[0.84rem] text-pencil">
            No calendar uploaded yet.{" "}
            <Link href="/onboarding" className="text-inkblue underline decoration-dotted">
              Upload one
            </Link>{" "}
            or add dates straight into the{" "}
            <Link href="/calendar" className="text-inkblue underline decoration-dotted">
              calendar
            </Link>
            .
          </p>
        )}
      </Card>

      <Card className="flex flex-wrap items-center justify-between gap-2 p-3">
        <div>
          <h3 className="hand text-[1.4rem] text-navy">Account</h3>
          <p className="note-font text-[0.8rem] text-pencil">Signing out keeps everything saved in your notebook.</p>
        </div>
        <Btn variant="danger" onClick={() => void logout()}>
          <IconLogout size={16} /> Sign out
        </Btn>
      </Card>
    </div>
  );
}
