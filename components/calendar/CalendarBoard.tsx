"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { api, errorMessage } from "@/lib/client/api";
import { useApp } from "@/components/providers/AppContext";
import {
  addDays,
  dayKey,
  describeEventType,
  formatDay,
  formatDayLong,
  formatDeadline,
  formatTime,
  isExamType,
  monthGrid,
  monthName,
  relativeDay,
  todayKey,
} from "@/lib/dates";
import { URGENCY_LABEL, URGENCY_STYLE, urgencyOf } from "@/lib/urgency";
import {
  Badge,
  Btn,
  Card,
  EmptyState,
  Field,
  IconCalendar,
  IconChevronLeft,
  IconChevronRight,
  IconDownload,
  IconEye,
  IconPlus,
  Modal,
  SectionTitle,
  Spinner,
} from "@/components/sketch";
import type { Assignment, CalendarEvent, CalendarMonthData } from "@/lib/types";

type Mode = "assignments" | "exams" | "all";

const MODES: { value: Mode; label: string }[] = [
  { value: "assignments", label: "Assignments" },
  { value: "exams", label: "Exams & holidays" },
  { value: "all", label: "All events" },
];

const EVENT_TYPES = [
  { value: "in_sem_exam", label: "In-semester exam" },
  { value: "end_sem_exam", label: "End-semester exam" },
  { value: "holiday", label: "Holiday" },
  { value: "academic_event", label: "Academic event" },
  { value: "other", label: "Other" },
];

export function CalendarBoard() {
  const { refreshKey, bump, toast } = useApp();
  const today = todayKey();
  const initial = new Date();
  const [year, setYear] = useState(initial.getFullYear());
  const [month, setMonth] = useState(initial.getMonth());
  const [mode, setMode] = useState<Mode>("all");
  const [data, setData] = useState<CalendarMonthData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string>(today);
  const [eventModal, setEventModal] = useState(false);
  const [eventForm, setEventForm] = useState({ title: "", eventType: "academic_event", eventDate: today, description: "" });
  const [saving, setSaving] = useState(false);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api<CalendarMonthData>(`/api/calendar?year=${year}&month=${month}`);
      setData(res);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [year, month, refreshKey]);

  const weeks = useMemo(() => monthGrid(year, month), [year, month]);

  const byDay = useMemo(() => {
    const map = new Map<string, { assignments: Assignment[]; events: CalendarEvent[] }>();
    const get = (day: string) => {
      let entry = map.get(day);
      if (!entry) {
        entry = { assignments: [], events: [] };
        map.set(day, entry);
      }
      return entry;
    };
    for (const a of data?.assignments ?? []) get(a.deadlineDate).assignments.push(a);
    for (const ev of data?.events ?? []) get(ev.eventDate).events.push(ev);
    return map;
  }, [data]);

  const shiftMonth = (delta: number) => {
    const d = new Date(year, month + delta, 1);
    setYear(d.getFullYear());
    setMonth(d.getMonth());
  };

  const toggleStatus = async (a: Assignment) => {
    try {
      await api("/api/assignments", {
        method: "PUT",
        body: JSON.stringify({ id: a.id, status: a.status === "done" ? "pending" : "done" }),
      });
      toast(a.status === "done" ? `${a.title} is back on your list.` : `${a.title} marked done.`);
      bump();
    } catch (err) {
      toast(errorMessage(err), "err");
    }
  };

  const deleteEvent = async (ev: CalendarEvent) => {
    if (!window.confirm(`Remove “${ev.title}” from your calendar?`)) return;
    try {
      await api(`/api/calendar?id=${encodeURIComponent(ev.id)}`, { method: "DELETE" });
      toast("Event removed.");
      bump();
    } catch (err) {
      toast(errorMessage(err), "err");
    }
  };

  const addEvent = async () => {
    if (!eventForm.title.trim()) {
      toast("Give the event a title.", "err");
      return;
    }
    setSaving(true);
    try {
      await api("/api/calendar", { method: "POST", body: JSON.stringify(eventForm) });
      toast("Added to your calendar.");
      setEventModal(false);
      setEventForm({ title: "", eventType: "academic_event", eventDate: selected, description: "" });
      bump();
    } catch (err) {
      toast(errorMessage(err), "err");
    } finally {
      setSaving(false);
    }
  };

  const selectedData = byDay.get(selected) ?? { assignments: [], events: [] };
  const showAssignments = mode !== "exams";
  const showEvents = mode !== "assignments";
  const visibleAssignments = showAssignments ? selectedData.assignments : [];
  const visibleEvents = showEvents ? selectedData.events : [];

  return (
    <div className="space-y-3">
      <SectionTitle
        title="Calendar"
        note="Assignments, exams and holidays on one page — the shapes and colours tell you how urgent things are."
        right={
          <>
            <Btn size="sm" onClick={() => setEventModal(true)}>
              <IconPlus size={15} /> Add event
            </Btn>
            <Link href="/assignments" className="btn btn-sm btn-ghost">
              Assignments
            </Link>
          </>
        }
      />

      <Card className="p-3 sm:p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <button type="button" className="btn btn-sm" onClick={() => shiftMonth(-1)} aria-label="Previous month">
              <IconChevronLeft size={16} />
            </button>
            <h3 className="hand min-w-[9.5rem] text-center text-[1.6rem] leading-none text-navy">
              {monthName(month)} {year}
            </h3>
            <button type="button" className="btn btn-sm" onClick={() => shiftMonth(1)} aria-label="Next month">
              <IconChevronRight size={16} />
            </button>
            <button
              type="button"
              className="btn btn-sm btn-ghost"
              onClick={() => {
                const d = new Date();
                setYear(d.getFullYear());
                setMonth(d.getMonth());
                setSelected(dayKey(d));
              }}
            >
              Today
            </button>
          </div>

          <div className="flex flex-wrap gap-1" role="tablist" aria-label="Calendar mode">
            {MODES.map((m) => (
              <button
                key={m.value}
                type="button"
                role="tab"
                aria-selected={mode === m.value}
                onClick={() => setMode(m.value)}
                className={`note-font rounded-full border px-2.5 py-1 text-[0.82rem] ${
                  mode === m.value ? "border-ink bg-marker" : "border-ink/30 bg-paper/70 text-pencil hover:bg-white"
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-2 flex flex-wrap gap-1.5">
          {(["done", "safe", "soon", "urgent", "overdue"] as const).map((u) => (
            <Badge key={u} className={URGENCY_STYLE[u].chip}>
              <span className={`inline-block h-2 w-2 rounded-full ${URGENCY_STYLE[u].dot}`} />
              {URGENCY_LABEL[u]}
            </Badge>
          ))}
          <Badge className="bg-cream">Exam</Badge>
          <Badge className="bg-done">Holiday</Badge>
        </div>

        <div className="mt-3 overflow-hidden rounded-md border border-ink/30">
          <div className="grid grid-cols-7 bg-cream/80">
            {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
              <div key={d} className="note-font border-b border-ink/20 py-1 text-center text-[0.72rem] uppercase tracking-wide text-pencil">
                {d}
              </div>
            ))}
          </div>

          {loading && !data ? (
            <div className="flex justify-center py-10">
              <Spinner label="Opening the month…" />
            </div>
          ) : error ? (
            <div className="px-3 py-6 text-center">
              <p className="text-[0.9rem] text-ink">{error}</p>
              <Btn size="sm" className="mt-2" onClick={() => void load()}>
                Try again
              </Btn>
            </div>
          ) : (
            weeks.map((week, wi) => (
              <div key={wi} className="grid grid-cols-7">
                {week.map((cell) => {
                  const entry = byDay.get(cell.day) ?? { assignments: [], events: [] };
                  const items: { kind: "a" | "e"; key: string; label: string; cls: string }[] = [];
                  if (showAssignments) {
                    for (const a of entry.assignments) {
                      items.push({
                        kind: "a",
                        key: a.id,
                        label: a.title,
                        cls: URGENCY_STYLE[urgencyOf(a)].chip,
                      });
                    }
                  }
                  if (showEvents) {
                    for (const ev of entry.events) {
                      items.push({
                        kind: "e",
                        key: ev.id,
                        label: ev.title,
                        cls: isExamType(ev.eventType)
                          ? "bg-beige"
                          : ev.eventType === "holiday"
                            ? "bg-done"
                            : "bg-cream",
                      });
                    }
                  }
                  const isToday = cell.day === today;
                  const isSelected = cell.day === selected;
                  return (
                    <button
                      key={cell.day}
                      type="button"
                      onClick={() => setSelected(cell.day)}
                      className={`relative min-h-[4.4rem] border-b border-r border-ink/15 px-1 pb-1 pt-0.5 text-left align-top transition-colors sm:min-h-[5.4rem] ${
                        cell.inMonth ? "bg-paper/60" : "bg-cream/30"
                      } ${isSelected ? "ring-2 ring-inset ring-inkblue/60" : "hover:bg-white/70"}`}
                      aria-label={`${formatDayLong(cell.day)} — ${items.length} item(s)`}
                      aria-pressed={isSelected}
                    >
                      <span className="relative inline-flex h-6 w-6 items-center justify-center">
                        {isToday ? (
                          <svg viewBox="0 0 32 32" className="absolute inset-0 h-6 w-6 text-inkblue" aria-hidden>
                            <ellipse cx="16" cy="16" rx="14" ry="12" fill="none" stroke="currentColor" strokeWidth="1.6" strokeDasharray="3 2" />
                          </svg>
                        ) : null}
                        <span className={`note-font text-[0.82rem] ${cell.inMonth ? "text-ink" : "text-pencil/50"} ${isToday ? "font-semibold" : ""}`}>
                          {Number(cell.day.slice(8, 10))}
                        </span>
                      </span>
                      <span className="mt-0.5 block space-y-0.5">
                        {items.slice(0, 2).map((item) => (
                          <span key={`${item.kind}-${item.key}`} className={`block truncate rounded px-1 text-[0.62rem] leading-tight text-ink ${item.cls}`}>
                            {item.kind === "e" ? "◆ " : ""}
                            {item.label}
                          </span>
                        ))}
                        {items.length > 2 ? (
                          <span className="note-font block text-[0.62rem] text-pencil">+{items.length - 2} more</span>
                        ) : null}
                      </span>
                    </button>
                  );
                })}
              </div>
            ))
          )}
        </div>
      </Card>

      <Card className="p-3 sm:p-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="hand text-[1.5rem] text-navy">{formatDay(selected)}</h3>
          <p className="note-font text-[0.8rem] text-pencil">
            {selected === today ? "today" : relativeDay(selected)} ·{" "}
            {visibleAssignments.length + visibleEvents.length} item(s) in this mode
          </p>
        </div>
        <div className="divider-dashed my-2" />

        {visibleAssignments.length + visibleEvents.length === 0 ? (
          <EmptyState
            title="Nothing pinned to this day"
            icon={<IconCalendar size={30} />}
            action={
              <Btn size="sm" onClick={() => { setEventForm((p) => ({ ...p, eventDate: selected })); setEventModal(true); }}>
                <IconPlus size={15} /> Add something
              </Btn>
            }
          >
            Switch the mode above, or add a holiday, exam or event for this date.
          </EmptyState>
        ) : null}

        <div className="space-y-2">
          {visibleAssignments.map((a) => {
            const urgency = urgencyOf(a);
            return (
              <div key={a.id} className={`rounded-md border border-ink/25 border-l-4 bg-white/70 px-2.5 py-2 ${URGENCY_STYLE[urgency].bar}`}>
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <p className="note-font text-[1rem] text-ink">{a.title}</p>
                  <Badge className={URGENCY_STYLE[urgency].chip}>
                    <span className={`inline-block h-2 w-2 rounded-full ${URGENCY_STYLE[urgency].dot}`} />
                    {URGENCY_LABEL[urgency]}
                  </Badge>
                </div>
                <p className="text-[0.82rem] text-pencil">
                  {a.subjectName ?? "No subject"} · due {formatDeadline(a.deadline)}
                </p>
                <p className="note-font text-[0.78rem] text-pencil">
                  Status: {a.status === "done" ? "Done" : "Pending"} · {relativeDay(a.deadlineDate)}
                </p>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {a.fileNoteId ? (
                    <>
                      <a className="btn btn-sm" href={`/api/notes/file?id=${a.fileNoteId}`} target="_blank" rel="noreferrer">
                        <IconEye size={14} /> Open PDF
                      </a>
                      <a className="btn btn-sm btn-ghost" href={`/api/notes/file?id=${a.fileNoteId}&download=1`}>
                        <IconDownload size={14} /> Download
                      </a>
                    </>
                  ) : null}
                  <Btn size="sm" variant={a.status === "done" ? "paper" : "primary"} onClick={() => void toggleStatus(a)}>
                    {a.status === "done" ? "Mark pending" : "Mark done"}
                  </Btn>
                </div>
              </div>
            );
          })}

          {visibleEvents.map((ev) => (
            <div key={ev.id} className="rounded-md border border-ink/25 border-l-4 border-l-inkblue bg-cream/40 px-2.5 py-2">
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <p className="note-font text-[1rem] text-ink">{ev.title}</p>
                <div className="flex flex-wrap items-center gap-1">
                  <Badge className={isExamType(ev.eventType) ? "bg-beige" : ev.eventType === "holiday" ? "bg-done" : "bg-cream"}>
                    {describeEventType(ev.eventType)}
                  </Badge>
                  {ev.uncertain ? <Badge className="bg-soon">verify date</Badge> : null}
                </div>
              </div>
              <p className="text-[0.82rem] text-pencil">
                {formatDayLong(ev.eventDate)}
                {ev.description ? ` · ${ev.description}` : ""}
              </p>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {isExamType(ev.eventType) ? (
                  <Link href="/exams" className="btn btn-sm">
                    Exam details
                  </Link>
                ) : null}
                <Btn size="sm" variant="ghost" onClick={() => void deleteEvent(ev)}>
                  Remove
                </Btn>
              </div>
            </div>
          ))}
        </div>
      </Card>

      <Modal
        open={eventModal}
        title="Add a calendar event"
        onClose={() => setEventModal(false)}
        footer={
          <>
            <Btn variant="ghost" onClick={() => setEventModal(false)}>
              Cancel
            </Btn>
            <Btn variant="primary" onClick={() => void addEvent()} disabled={saving}>
              {saving ? "Saving…" : "Save event"}
            </Btn>
          </>
        }
      >
        <div className="space-y-2">
          <Field label="Title">
            <input
              className="field"
              value={eventForm.title}
              onChange={(e) => setEventForm((p) => ({ ...p, title: e.target.value }))}
              placeholder="Founder's Day holiday"
            />
          </Field>
          <div className="grid gap-2 sm:grid-cols-2">
            <Field label="Type">
              <select
                className="field"
                value={eventForm.eventType}
                onChange={(e) => setEventForm((p) => ({ ...p, eventType: e.target.value }))}
              >
                {EVENT_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Date">
              <input
                type="date"
                className="field"
                value={eventForm.eventDate}
                onChange={(e) => setEventForm((p) => ({ ...p, eventDate: e.target.value }))}
              />
            </Field>
          </div>
          <Field label="Note (optional)">
            <textarea
              className="field"
              rows={2}
              value={eventForm.description}
              onChange={(e) => setEventForm((p) => ({ ...p, description: e.target.value }))}
              placeholder="Mentioned in the academic calendar"
            />
          </Field>
        </div>
      </Modal>
    </div>
  );
}
