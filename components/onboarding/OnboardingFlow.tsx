"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { api, errorMessage } from "@/lib/client/api";
import { prepareDocument, type PreparedDoc } from "@/lib/client/docs";
import { Brand } from "@/components/Brand";
import {
  Btn,
  Card,
  DoodleBooks,
  DoodlePencil,
  Field,
  IconCheck,
  IconUpload,
  Spinner,
  StickyNote,
} from "@/components/sketch";

type ExtractedEvent = {
  title: string;
  type: string;
  date: string;
  description?: string;
  uncertain?: boolean;
  include?: boolean;
};

const TYPES = [
  { value: "in_sem_exam", label: "In-semester exam" },
  { value: "end_sem_exam", label: "End-semester exam" },
  { value: "holiday", label: "Holiday" },
  { value: "academic_event", label: "Academic event" },
  { value: "other", label: "Other" },
];

export function OnboardingFlow({ userName }: { userName: string }) {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [files, setFiles] = useState<File[]>([]);
  const [prepared, setPrepared] = useState<PreparedDoc | null>(null);
  const [preparing, setPreparing] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [events, setEvents] = useState<ExtractedEvent[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [calendarSaved, setCalendarSaved] = useState(false);
  const [subjectCount, setSubjectCount] = useState(5);
  const [subjectNames, setSubjectNames] = useState<string[]>(["", "", "", "", ""]);

  const firstName = userName.split(" ")[0] || "there";

  const analyze = async (doc: PreparedDoc) => {
    setAnalyzing(true);
    setAiError(null);
    try {
      const res = await api<{ suggestion: { events?: ExtractedEvent[] } }>("/api/ai/analyze", {
        method: "POST",
        body: JSON.stringify({
          kind: "calendar",
          text: doc.text,
          imageDataUrl: doc.imageDataUrl,
          fileName: doc.pdfName,
        }),
      });
      const found = Array.isArray(res.suggestion?.events) ? res.suggestion.events : [];
      setEvents(
        found
          .filter((e) => e && e.title && e.date)
          .map((e) => ({ ...e, include: true, type: TYPES.some((t) => t.value === e.type) ? e.type : "academic_event" })),
      );
      setStep(1);
    } catch (err) {
      setAiError(errorMessage(err));
      setEvents([]);
      setStep(1);
    } finally {
      setAnalyzing(false);
    }
  };

  const chooseFiles = async (list: FileList | null) => {
    if (!list || !list.length) return;
    const picked = Array.from(list);
    setFiles(picked);
    setPreparing(true);
    setError(null);
    try {
      const doc = await prepareDocument(picked, true);
      setPrepared(doc);
      await analyze(doc);
    } catch (err) {
      setError(errorMessage(err));
      setPrepared(null);
    } finally {
      setPreparing(false);
    }
  };

  const saveCalendar = async (withEvents: boolean) => {
    if (!prepared) {
      setStep(2);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const payload = withEvents
        ? events.filter((e) => e.include !== false && e.title.trim() && e.date).map((e) => ({
            title: e.title.trim(),
            type: e.type,
            date: e.date,
            description: e.description ?? "",
            uncertain: Boolean(e.uncertain),
          }))
        : [];
      const form = new FormData();
      form.append("file", prepared.pdf);
      form.append("events", JSON.stringify(payload));
      form.append("sourceName", files[0]?.name ?? prepared.pdfName);
      await api("/api/academic-calendar", { method: "POST", body: form });
      setCalendarSaved(true);
      setStep(2);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const changeCount = (next: number) => {
    const count = Math.max(1, Math.min(15, next));
    setSubjectCount(count);
    setSubjectNames((prev) => {
      const copy = [...prev];
      while (copy.length < count) copy.push("");
      return copy.slice(0, count);
    });
  };

  const finish = async () => {
    const names = subjectNames.map((n) => n.trim()).filter(Boolean);
    if (!names.length) {
      setError("Add at least one subject so your notes have folders.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await api("/api/subjects", { method: "PUT", body: JSON.stringify({ names }) });
      router.push("/dashboard");
      router.refresh();
    } catch (err) {
      setError(errorMessage(err));
      setSaving(false);
    }
  };

  return (
    <div className="relative z-[1] mx-auto w-full max-w-3xl px-4 py-6">
      <div className="mb-4 flex items-center justify-between">
        <Brand />
        <p className="note-font text-[0.78rem] uppercase tracking-[0.14em] text-pencil">setting up</p>
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        {["Academic calendar", "Your subjects", "Notebook ready"].map((label, index) => {
          const active = step === index || (index === 2 && step === 3);
          const done = step > index;
          return (
            <div key={label} className="flex items-center gap-2">
              <span
                className={`flex h-6 w-6 items-center justify-center rounded-full border text-[0.72rem] font-semibold ${
                  done ? "border-ink/60 bg-done" : active ? "border-ink/70 bg-marker" : "border-ink/30 bg-paper text-pencil"
                }`}
              >
                {done ? <IconCheck size={13} /> : index + 1}
              </span>
              <span className={`note-font text-[0.86rem] ${active ? "text-ink" : "text-pencil"}`}>{label}</span>
              {index < 2 ? <span className="mx-1 h-px w-5 bg-ink/25" /> : null}
            </div>
          );
        })}
      </div>

      {error ? (
        <div className="mb-3 rounded-md border border-ink/40 bg-late/70 px-3 py-2 text-[0.86rem] text-ink" role="alert">
          {error}
        </div>
      ) : null}

      {step === 0 ? (
        <Card className="p-4 sm:p-5" tilt="l">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h1 className="hand text-[2rem] leading-tight text-navy">
                Let&rsquo;s organize your academic year, {firstName}.
              </h1>
              <p className="mt-1 text-[0.92rem] text-pencil">
                Upload your college&rsquo;s academic calendar. Acadly reads it and extracts exam dates, holidays and
                academic events for you to review.
              </p>
            </div>
            <DoodleBooks className="hidden h-16 w-24 shrink-0 text-inkblue/60 sm:block" />
          </div>

          <div className="mt-3 flex flex-col items-start gap-3 rounded-md border border-dashed border-ink/35 bg-cream/50 p-3 sm:flex-row sm:items-center">
            <label className="btn btn-accent cursor-pointer">
              <IconUpload size={17} /> Choose PDF or photo
              <input
                type="file"
                accept="application/pdf,image/png,image/jpeg,image/webp"
                multiple
                className="hidden"
                onChange={(e) => void chooseFiles(e.target.files)}
              />
            </label>
            <div className="note-font text-[0.82rem] leading-snug text-pencil">
              PDF, JPG, JPEG or PNG · up to 15&nbsp;MB
              {files.length > 1 ? ` · ${files.length} images will be combined into one PDF` : ""}
            </div>
          </div>

          {preparing || analyzing ? (
            <div className="mt-3 flex items-center gap-2">
              <Spinner label={analyzing ? "Reading your academic calendar…" : "Preparing your file…"} />
            </div>
          ) : null}

          {prepared ? (
            <div className="mt-3 rounded-md border border-ink/25 bg-white/60 px-2.5 py-2">
              <p className="note-font text-[0.9rem] text-ink">{prepared.pdfName}</p>
              <p className="text-[0.78rem] text-pencil">
                {prepared.pageCount} page(s) · {prepared.text ? "text layer read" : "no text layer — read as an image"}
              </p>
            </div>
          ) : null}

          {aiError ? (
            <StickyNote tone="orange" className="mt-3">
              <p className="note-font text-[0.95rem] text-ink">AI reading isn&rsquo;t available right now</p>
              <p className="mt-1 text-[0.82rem] leading-snug text-ink/80">{aiError}</p>
              <p className="mt-1 text-[0.82rem] leading-snug text-ink/80">
                You can still save the calendar as your reference document and add dates by hand later.
              </p>
              <div className="mt-2 flex gap-2">
                {prepared ? (
                  <Btn size="sm" onClick={() => void analyze(prepared)} disabled={analyzing}>
                    Try reading again
                  </Btn>
                ) : null}
                <Btn size="sm" variant="primary" onClick={() => void saveCalendar(false)} disabled={saving}>
                  Save calendar without dates
                </Btn>
              </div>
            </StickyNote>
          ) : null}

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setStep(2)}
              className="note-font text-[0.85rem] text-pencil underline decoration-dotted"
            >
              I&rsquo;ll upload this later
            </button>
            <Btn variant="primary" onClick={() => (events.length ? setStep(1) : void saveCalendar(false))} disabled={!prepared || saving || preparing}>
              Continue
            </Btn>
          </div>
        </Card>
      ) : null}

      {step === 1 ? (
        <Card className="p-4 sm:p-5">
          <h1 className="hand text-[1.9rem] leading-tight text-navy">Review the dates I found</h1>
          <p className="mt-1 text-[0.9rem] text-pencil">
            Check each date before saving. Flagged rows are the ones the AI was unsure about — please verify them
            against your calendar rather than trusting them blindly.
          </p>

          <div className="mt-3 max-h-[26rem] space-y-2 overflow-y-auto pr-1 scroll-thin">
            {events.length === 0 ? (
              <div className="rounded-md border border-dashed border-ink/30 bg-cream/40 px-3 py-6 text-center">
                <p className="hand text-lg text-navy">No dates could be read</p>
                <p className="note-font mt-1 text-[0.85rem] text-pencil">
                  Add the important ones by hand in the Calendar after onboarding.
                </p>
              </div>
            ) : null}
            {events.map((event, index) => (
              <div
                key={`${event.title}-${index}`}
                className={`rounded-md border px-2.5 py-2 ${
                  event.uncertain ? "border-ink/50 bg-soon/40" : "border-ink/20 bg-white/60"
                }`}
              >
                <div className="flex flex-wrap items-end gap-2">
                  <label className="flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={event.include !== false}
                      onChange={(e) =>
                        setEvents((prev) => prev.map((x, i) => (i === index ? { ...x, include: e.target.checked } : x)))
                      }
                      aria-label="Include this date"
                    />
                  </label>
                  <div className="min-w-[9rem] flex-1">
                    <span className="label">Event</span>
                    <input
                      className="field !py-1"
                      value={event.title}
                      onChange={(e) =>
                        setEvents((prev) => prev.map((x, i) => (i === index ? { ...x, title: e.target.value } : x)))
                      }
                    />
                  </div>
                  <div>
                    <span className="label">Date</span>
                    <input
                      type="date"
                      className="field !py-1"
                      value={event.date}
                      onChange={(e) =>
                        setEvents((prev) => prev.map((x, i) => (i === index ? { ...x, date: e.target.value } : x)))
                      }
                    />
                  </div>
                  <div>
                    <span className="label">Type</span>
                    <select
                      className="field !py-1"
                      value={event.type}
                      onChange={(e) =>
                        setEvents((prev) => prev.map((x, i) => (i === index ? { ...x, type: e.target.value } : x)))
                      }
                    >
                      {TYPES.map((t) => (
                        <option key={t.value} value={t.value}>
                          {t.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <button
                    type="button"
                    onClick={() => setEvents((prev) => prev.filter((_, i) => i !== index))}
                    className="note-font pb-1 text-[0.78rem] text-pencil underline decoration-dotted"
                  >
                    remove
                  </button>
                </div>
                {event.uncertain ? (
                  <p className="note-font mt-1 text-[0.78rem] text-ink/80">
                    ⚠ The AI wasn&rsquo;t certain about this row. Confirm the date is right.
                  </p>
                ) : null}
              </div>
            ))}
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <Btn variant="ghost" onClick={() => setStep(0)}>
              Back
            </Btn>
            <div className="flex gap-2">
              <Btn onClick={() => void saveCalendar(false)} disabled={saving}>
                Skip dates
              </Btn>
              <Btn variant="primary" onClick={() => void saveCalendar(true)} disabled={saving}>
                {saving ? "Saving…" : "Save calendar & dates"}
              </Btn>
            </div>
          </div>
        </Card>
      ) : null}

      {step === 2 ? (
        <Card className="p-4 sm:p-5" tilt="r">
          <h1 className="hand text-[1.9rem] leading-tight text-navy">How many subjects are you studying?</h1>
          <p className="mt-1 text-[0.9rem] text-pencil">
            Each subject gets its own folder in Notes. You can add or rename subjects later in your profile.
          </p>

          {calendarSaved ? (
            <div className="mt-2 rounded-md border border-ink/25 bg-done/50 px-2.5 py-1.5">
              <p className="note-font text-[0.85rem] text-ink">
                Academic calendar saved as your reference document
                {events.length ? ` · ${events.filter((e) => e.include !== false).length} dates added to your calendar` : ""}.
              </p>
            </div>
          ) : null}

          <div className="mt-3 flex items-center gap-3">
            <button type="button" className="btn" onClick={() => changeCount(subjectCount - 1)} aria-label="Fewer subjects">
              −
            </button>
            <div className="text-center">
              <p className="hand text-3xl leading-none text-navy">{String(subjectCount).padStart(2, "0")}</p>
              <p className="note-font text-[0.72rem] uppercase tracking-wide text-pencil">subjects</p>
            </div>
            <button type="button" className="btn" onClick={() => changeCount(subjectCount + 1)} aria-label="More subjects">
              +
            </button>
            <span className="note-font ml-2 text-[0.8rem] text-pencil">or type a number</span>
            <input
              type="number"
              min={1}
              max={15}
              value={subjectCount}
              onChange={(e) => changeCount(Number(e.target.value) || 1)}
              className="field !w-20 !py-1"
              aria-label="Number of subjects"
            />
          </div>

          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            {subjectNames.map((name, index) => (
              <Field key={index} label={`Subject ${index + 1}`}>
                <input
                  className="field"
                  value={name}
                  placeholder={
                    ["Mathematics", "Chemistry", "Digital Literacy", "Communication Skills", "Physics"][index] ?? `Subject ${index + 1}`
                  }
                  onChange={(e) =>
                    setSubjectNames((prev) => prev.map((n, i) => (i === index ? e.target.value : n)))
                  }
                />
              </Field>
            ))}
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
            <button type="button" onClick={() => setStep(0)} className="note-font text-[0.85rem] text-pencil underline decoration-dotted">
              Back to calendar
            </button>
            <div className="flex items-center gap-2">
              <DoodlePencil className="hidden h-9 w-9 text-inkblue/60 sm:block" />
              <Btn variant="primary" onClick={() => void finish()} disabled={saving}>
                {saving ? "Building folders…" : "Open my dashboard"}
              </Btn>
            </div>
          </div>
        </Card>
      ) : null}

      <p className="note-font mt-4 text-center text-[0.78rem] text-pencil">
        Need to change something later?{" "}
        <Link href="/profile" className="text-inkblue underline decoration-dotted">
          Profile & settings
        </Link>
      </p>
    </div>
  );
}
