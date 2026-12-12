"use client";

import { useEffect, useMemo, useState } from "react";
import { api, errorMessage } from "@/lib/client/api";
import { useApp } from "@/components/providers/AppContext";
import { DocumentUploader } from "@/components/upload/DocumentUploader";
import { formatDeadline, relativeDay } from "@/lib/dates";
import { URGENCY_LABEL, URGENCY_STYLE, urgencyOf } from "@/lib/urgency";
import {
  Badge,
  Btn,
  Card,
  EmptyState,
  Field,
  IconClipboard,
  IconDownload,
  IconEye,
  IconFolder,
  IconPlus,
  Modal,
  SectionTitle,
  Spinner,
} from "@/components/sketch";
import type { Assignment, Subject } from "@/lib/types";

type FormState = {
  title: string;
  subjectName: string;
  description: string;
  date: string;
  time: string;
};

function toLocalParts(iso: string): { date: string; time: string } {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return { date: "", time: "23:59" };
  const pad = (n: number) => String(n).padStart(2, "0");
  return {
    date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
    time: `${pad(d.getHours())}:${pad(d.getMinutes())}`,
  };
}

function isoFrom(date: string, time: string): string {
  const offset = -new Date().getTimezoneOffset();
  const sign = offset >= 0 ? "+" : "-";
  const abs = Math.abs(offset);
  return `${date}T${time || "23:59"}:00${sign}${String(Math.floor(abs / 60)).padStart(2, "0")}:${String(abs % 60).padStart(2, "0")}`;
}

export function AssignmentsBoard({ subjects }: { subjects: Subject[] }) {
  const { refreshKey, bump, toast, openChat } = useApp();
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState<"add" | "edit" | null>(null);
  const [editing, setEditing] = useState<Assignment | null>(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<FormState>({ title: "", subjectName: "", description: "", date: "", time: "23:59" });

  const load = async () => {
    setLoading(true);
    try {
      const res = await api<{ assignments: Assignment[] }>("/api/assignments");
      setAssignments(res.assignments);
    } catch (err) {
      toast(errorMessage(err), "err");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshKey]);

  const { pending, done } = useMemo(() => {
    return {
      pending: assignments.filter((a) => a.status === "pending"),
      done: assignments.filter((a) => a.status === "done"),
    };
  }, [assignments]);

  const groups = useMemo(() => {
    const names = new Set<string>();
    for (const s of subjects) names.add(s.name);
    for (const a of assignments) if (a.subjectName) names.add(a.subjectName);
    const list = [...names].sort().map((name) => ({
      name,
      items: assignments.filter((a) => (a.subjectName ?? "Unfiled") === name || (!a.subjectName && name === "Unfiled")),
    }));
    const unfiled = assignments.filter((a) => !a.subjectName);
    if (unfiled.length && !list.some((g) => g.name === "Unfiled")) {
      list.unshift({ name: "Unfiled", items: unfiled });
    }
    return list.filter((g) => g.items.length || subjects.some((s) => s.name === g.name) || g.name === "Unfiled");
  }, [assignments, subjects]);

  const openAdd = () => {
    setEditing(null);
    setForm({ title: "", subjectName: "", description: "", date: "", time: "23:59" });
    setModal("add");
  };

  const openEdit = (a: Assignment) => {
    const parts = toLocalParts(a.deadline);
    setEditing(a);
    setForm({
      title: a.title,
      subjectName: a.subjectName ?? "",
      description: a.description ?? "",
      date: parts.date,
      time: parts.time,
    });
    setModal("edit");
  };

  const save = async () => {
    if (!form.title.trim()) {
      toast("Give the assignment a name.", "err");
      return;
    }
    if (!form.date) {
      toast("Pick a deadline date.", "err");
      return;
    }
    setSaving(true);
    try {
      if (editing) {
        await api("/api/assignments", {
          method: "PATCH",
          body: JSON.stringify({
            id: editing.id,
            title: form.title,
            subjectName: form.subjectName,
            description: form.description,
            deadline: isoFrom(form.date, form.time),
            deadlineDate: form.date,
          }),
        });
        toast("Assignment updated — calendar and reminders follow.");
      } else {
        await api("/api/assignments", {
          method: "POST",
          body: JSON.stringify({
            title: form.title,
            subjectName: form.subjectName,
            description: form.description,
            deadline: isoFrom(form.date, form.time),
            deadlineDate: form.date,
          }),
        });
        toast("Assignment added.");
      }
      setModal(null);
      bump();
    } catch (err) {
      toast(errorMessage(err), "err");
    } finally {
      setSaving(false);
    }
  };

  const toggle = async (a: Assignment) => {
    try {
      await api("/api/assignments", {
        method: "PUT",
        body: JSON.stringify({ id: a.id, status: a.status === "done" ? "pending" : "done" }),
      });
      toast(a.status === "done" ? `${a.title} is pending again.` : `${a.title} marked Done.`);
      bump();
    } catch (err) {
      toast(errorMessage(err), "err");
    }
  };

  const remove = async (a: Assignment) => {
    if (!window.confirm(`Delete “${a.title}”? Its PDF and calendar entry go with it.`)) return;
    try {
      await api(`/api/assignments?id=${encodeURIComponent(a.id)}`, { method: "DELETE" });
      toast("Assignment deleted.");
      bump();
    } catch (err) {
      toast(errorMessage(err), "err");
    }
  };

  return (
    <div className="space-y-3">
      <SectionTitle
        title="Assignments"
        note="One record, three places: this page, the calendar and the chatbot all stay in sync."
        right={
          <>
            <Btn size="sm" variant="accent" onClick={openAdd}>
              <IconPlus size={15} /> New assignment
            </Btn>
            <DocumentUploader kind="assignment" subjects={subjects} label="Upload sheet" />
            <Btn size="sm" variant="ghost" onClick={() => openChat("My assignment is due on …")}>
              Add via chat
            </Btn>
          </>
        }
      />

      <div className="grid gap-2 sm:grid-cols-3">
        <Card className="p-2.5" soft>
          <p className="note-font text-[0.72rem] uppercase tracking-wide text-pencil">Pending</p>
          <p className="hand text-3xl leading-none text-navy">{String(pending.length).padStart(2, "0")}</p>
        </Card>
        <Card className="p-2.5" soft>
          <p className="note-font text-[0.72rem] uppercase tracking-wide text-pencil">Done</p>
          <p className="hand text-3xl leading-none text-navy">{String(done.length).padStart(2, "0")}</p>
        </Card>
        <Card className="p-2.5" soft>
          <p className="note-font text-[0.72rem] uppercase tracking-wide text-pencil">Overdue &amp; pending</p>
          <p className="hand text-3xl leading-none text-navy">
            {String(pending.filter((a) => urgencyOf(a) === "overdue").length).padStart(2, "0")}
          </p>
        </Card>
      </div>

      {loading ? (
        <div className="flex justify-center py-8">
          <Spinner label="Checking your assignments…" />
        </div>
      ) : null}

      {!loading && assignments.length === 0 ? (
        <Card className="p-4">
          <EmptyState
            title="No assignments yet"
            icon={<IconClipboard size={32} />}
            action={
              <div className="flex flex-wrap justify-center gap-2">
                <Btn size="sm" variant="primary" onClick={openAdd}>
                  <IconPlus size={15} /> Add one by hand
                </Btn>
                <DocumentUploader kind="assignment" subjects={subjects} label="Upload the sheet" variant="accent" />
              </div>
            }
          >
            Upload an assignment PDF and Acadly reads the title and due date, files it under its subject and puts it on
            your calendar.
          </EmptyState>
        </Card>
      ) : null}

      <div className="grid gap-3 lg:grid-cols-2">
        {groups.map((group) => (
          <Card key={group.name} className="p-3" soft>
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-2">
                <span className="text-inkblue">
                  <IconFolder size={19} />
                </span>
                <span className="hand text-[1.3rem] leading-none text-navy">{group.name}</span>
              </span>
              <span className="note-font text-[0.76rem] text-pencil">{group.items.length} item(s)</span>
            </div>
            <div className="mt-2 space-y-1.5">
              {group.items.length === 0 ? (
                <p className="note-font px-1 text-[0.82rem] text-pencil/80">Nothing pending here.</p>
              ) : null}
              {group.items.map((a) => {
                const urgency = urgencyOf(a);
                return (
                  <div key={a.id} className={`rounded-md border border-ink/20 border-l-4 bg-white/60 px-2 py-1.5 ${URGENCY_STYLE[urgency].bar}`}>
                    <div className="flex flex-wrap items-start justify-between gap-1">
                      <div className="min-w-0">
                        <p className={`note-font truncate text-[0.98rem] leading-tight ${a.status === "done" ? "text-pencil line-through" : "text-ink"}`}>
                          {a.title}
                        </p>
                        <p className="truncate text-[0.76rem] text-pencil">
                          {a.subjectName ?? "No subject"} · due {formatDeadline(a.deadline)} · {relativeDay(a.deadlineDate)}
                        </p>
                      </div>
                      <Badge className={URGENCY_STYLE[urgency].chip}>{URGENCY_LABEL[urgency]}</Badge>
                    </div>
                    {a.description ? <p className="mt-0.5 text-[0.78rem] text-pencil">{a.description}</p> : null}
                    <div className="mt-1 flex flex-wrap gap-1">
                      {a.fileNoteId ? (
                        <>
                          <a className="btn btn-sm" href={`/api/notes/file?id=${a.fileNoteId}`} target="_blank" rel="noreferrer">
                            <IconEye size={13} /> PDF
                          </a>
                          <a className="btn btn-sm btn-ghost" href={`/api/notes/file?id=${a.fileNoteId}&download=1`}>
                            <IconDownload size={13} />
                          </a>
                        </>
                      ) : null}
                      <Btn size="sm" variant={a.status === "done" ? "paper" : "primary"} onClick={() => void toggle(a)}>
                        {a.status === "done" ? "Reopen" : "Mark done"}
                      </Btn>
                      <Btn size="sm" variant="ghost" onClick={() => openEdit(a)}>
                        Edit
                      </Btn>
                      <Btn size="sm" variant="ghost" onClick={() => void remove(a)}>
                        Delete
                      </Btn>
                    </div>
                  </div>
                );
              })}
            </div>
          </Card>
        ))}
      </div>

      <Modal
        open={modal !== null}
        title={editing ? "Edit assignment" : "New assignment"}
        onClose={() => setModal(null)}
        footer={
          <>
            <Btn variant="ghost" onClick={() => setModal(null)}>
              Cancel
            </Btn>
            <Btn variant="primary" onClick={() => void save()} disabled={saving}>
              {saving ? "Saving…" : editing ? "Save changes" : "Add assignment"}
            </Btn>
          </>
        }
      >
        <div className="space-y-2">
          <Field label="Assignment name">
            <input className="field" value={form.title} onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))} placeholder="Assignment 2" />
          </Field>
          <Field label="Subject">
            <input
              className="field"
              list="assignment-subjects"
              value={form.subjectName}
              onChange={(e) => setForm((p) => ({ ...p, subjectName: e.target.value }))}
              placeholder="Chemistry"
            />
            <datalist id="assignment-subjects">
              {subjects.map((s) => (
                <option key={s.id} value={s.name} />
              ))}
            </datalist>
          </Field>
          <div className="grid gap-2 sm:grid-cols-2">
            <Field label="Deadline date">
              <input type="date" className="field" value={form.date} onChange={(e) => setForm((p) => ({ ...p, date: e.target.value }))} />
            </Field>
            <Field label="Deadline time">
              <input type="time" className="field" value={form.time} onChange={(e) => setForm((p) => ({ ...p, time: e.target.value }))} />
            </Field>
          </div>
          <Field label="Details">
            <textarea className="field" rows={2} value={form.description} onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))} />
          </Field>
        </div>
      </Modal>
    </div>
  );
}
