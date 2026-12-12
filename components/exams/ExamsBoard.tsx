"use client";

import { useEffect, useMemo, useState } from "react";
import { api, errorMessage } from "@/lib/client/api";
import { useApp } from "@/components/providers/AppContext";
import { DocumentUploader } from "@/components/upload/DocumentUploader";
import { diffDays, formatDay, formatDayLong, todayKey } from "@/lib/dates";
import {
  Badge,
  Btn,
  Card,
  EmptyState,
  Field,
  IconCheck,
  IconDownload,
  IconEye,
  IconPlus,
  IconScroll,
  Modal,
  SectionTitle,
  Spinner,
  StickyNote,
} from "@/components/sketch";
import type { Examination, RevisionPlan, RevisionTask, Subject } from "@/lib/types";

export function ExamsBoard() {
  const { refreshKey, bump, toast, openChat } = useApp();
  const [exams, setExams] = useState<Examination[]>([]);
  const [plans, setPlans] = useState<RevisionPlan[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState<"add" | "edit" | null>(null);
  const [editing, setEditing] = useState<Examination | null>(null);
  const [form, setForm] = useState({ examName: "", examType: "in_sem_exam", examDate: "" });
  const [minutes, setMinutes] = useState<Record<string, number>>({});
  const [saving, setSaving] = useState(false);

  const today = todayKey();

  const load = async () => {
    setLoading(true);
    try {
      const [examsRes, plansRes, subjectsRes] = await Promise.all([
        api<{ exams: Examination[] }>("/api/exams"),
        api<{ plans: RevisionPlan[] }>("/api/revision"),
        api<{ subjects: Subject[] }>("/api/subjects"),
      ]);
      setExams(examsRes.exams);
      setPlans(plansRes.plans);
      setSubjects(subjectsRes.subjects);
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

  const saveExam = async () => {
    if (!form.examName.trim() || !form.examDate) {
      toast("An exam needs a name and a date.", "err");
      return;
    }
    setSaving(true);
    try {
      if (editing) {
        await api("/api/exams", {
          method: "PATCH",
          body: JSON.stringify({ id: editing.id, examName: form.examName, examType: form.examType, examDate: form.examDate }),
        });
        toast("Exam updated.");
      } else {
        await api("/api/exams", { method: "POST", body: JSON.stringify(form) });
        toast("Exam section created.");
      }
      setModal(null);
      setEditing(null);
      bump();
    } catch (err) {
      toast(errorMessage(err), "err");
    } finally {
      setSaving(false);
    }
  };

  const removeExam = async (exam: Examination) => {
    if (!window.confirm(`Delete “${exam.examName}” with its syllabus links and revision plan?`)) return;
    try {
      await api(`/api/exams?id=${encodeURIComponent(exam.id)}`, { method: "DELETE" });
      toast("Exam removed.");
      bump();
    } catch (err) {
      toast(errorMessage(err), "err");
    }
  };

  const createPlan = async (exam: Examination) => {
    const daily = minutes[exam.id] ?? 60;
    try {
      const res = await api<{ tasks: number; days: number }>("/api/revision", {
        method: "POST",
        body: JSON.stringify({ examId: exam.id, dailyMinutes: daily }),
      });
      toast(`Timetable ready: ${res.tasks} chapter(s) across ${res.days} day(s).`);
      bump();
    } catch (err) {
      toast(errorMessage(err), "err");
    }
  };

  const toggleTask = async (task: RevisionTask) => {
    try {
      await api("/api/revision", {
        method: "PATCH",
        body: JSON.stringify({ taskId: task.id, status: task.status === "done" ? "pending" : "done" }),
      });
      bump();
    } catch (err) {
      toast(errorMessage(err), "err");
    }
  };

  const deletePlan = async (plan: RevisionPlan) => {
    if (!window.confirm(`Delete the revision timetable for ${plan.examName}?`)) return;
    try {
      await api(`/api/revision?planId=${encodeURIComponent(plan.id)}`, { method: "DELETE" });
      toast("Timetable deleted.");
      bump();
    } catch (err) {
      toast(errorMessage(err), "err");
    }
  };

  const groupsByExam = useMemo(() => {
    const map = new Map<string, { subject: string; items: Examination["items"] }[]>();
    for (const exam of exams) {
      const groups = new Map<string, Examination["items"]>();
      for (const item of exam.items) {
        const list = groups.get(item.subjectLabel) ?? [];
        list.push(item);
        groups.set(item.subjectLabel, list);
      }
      map.set(
        exam.id,
        [...groups.entries()].map(([subject, items]) => ({ subject, items })),
      );
    }
    return map;
  }, [exams]);

  return (
    <div className="space-y-3">
      <SectionTitle
        title="Exam details"
        note="Exam sections come from your academic calendar. Upload a syllabus and Acadly links the notes you already have."
        right={
          <>
            <Btn size="sm" variant="accent" onClick={() => { setEditing(null); setForm({ examName: "", examType: "in_sem_exam", examDate: "" }); setModal("add"); }}>
              <IconPlus size={15} /> New exam
            </Btn>
            <Btn size="sm" variant="ghost" onClick={() => openChat("You haven't uploaded the syllabus for my exam yet.")}>
              Ask about syllabi
            </Btn>
          </>
        }
      />

      {loading ? (
        <div className="flex justify-center py-8">
          <Spinner label="Looking up your exams…" />
        </div>
      ) : null}

      {!loading && exams.length === 0 ? (
        <Card className="p-4">
          <EmptyState
            title="No examinations yet"
            icon={<IconScroll size={32} />}
            action={
              <Btn size="sm" variant="primary" onClick={() => setModal("add")}>
                <IconPlus size={15} /> Add an exam
              </Btn>
            }
          >
            Upload your academic calendar during onboarding and the exam sections appear here automatically — or add one
            by hand.
          </EmptyState>
        </Card>
      ) : null}

      <div className="space-y-3">
        {exams.map((exam) => {
          const plan = plans.find((p) => p.examinationId === exam.id);
          const daysLeft = exam.examDate ? diffDays(today, exam.examDate) : null;
          const subjectGroups = groupsByExam.get(exam.id) ?? [];
          const linked = exam.items.filter((i) => i.linkedNoteId).length;
          const tasksByDay = plan
            ? plan.tasks.reduce<Record<string, RevisionTask[]>>((acc, t) => {
                acc[t.scheduledDate] = [...(acc[t.scheduledDate] ?? []), t];
                return acc;
              }, {})
            : {};
          const doneCount = plan?.tasks.filter((t) => t.status === "done").length ?? 0;

          return (
            <Card key={exam.id} className="p-3 sm:p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h3 className="hand text-[1.7rem] leading-tight text-navy">{exam.examName}</h3>
                  <p className="note-font text-[0.82rem] text-pencil">
                    {exam.examType === "end_sem_exam" ? "End-semester exam" : "In-semester exam"}
                    {exam.examDate ? ` · ${formatDayLong(exam.examDate)}` : " · no date yet"}
                    {daysLeft !== null
                      ? daysLeft > 0
                        ? ` · in ${daysLeft} day${daysLeft === 1 ? "" : "s"}`
                        : daysLeft === 0
                          ? " · today"
                          : ` · ${Math.abs(daysLeft)} day(s) ago`
                      : ""}
                  </p>
                </div>
                <div className="flex flex-wrap gap-1">
                  <Badge className="bg-cream">{exam.items.length} chapter(s)</Badge>
                  <Badge className={exam.items.length && linked === exam.items.length ? "bg-done" : "bg-soon"}>
                    {linked}/{exam.items.length || 0} notes linked
                  </Badge>
                  <Btn
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setEditing(exam);
                      setForm({
                        examName: exam.examName,
                        examType: exam.examType === "end_sem_exam" ? "end_sem_exam" : "in_sem_exam",
                        examDate: exam.examDate ?? "",
                      });
                      setModal("edit");
                    }}
                  >
                    Edit
                  </Btn>
                  <Btn size="sm" variant="ghost" onClick={() => void removeExam(exam)}>
                    Delete
                  </Btn>
                </div>
              </div>

              <div className="divider-dashed my-2" />

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  {exam.syllabusNoteId ? (
                    <>
                      <a className="btn btn-sm" href={`/api/notes/file?id=${exam.syllabusNoteId}`} target="_blank" rel="noreferrer">
                        <IconEye size={13} /> Syllabus PDF
                      </a>
                      <a className="btn btn-sm btn-ghost" href={`/api/notes/file?id=${exam.syllabusNoteId}&download=1`}>
                        <IconDownload size={13} /> Download
                      </a>
                    </>
                  ) : (
                    <span className="note-font text-[0.85rem] text-pencil">No syllabus uploaded yet.</span>
                  )}
                </div>
                <DocumentUploader
                  kind="syllabus"
                  subjects={subjects}
                  exams={exams.map((e) => ({ id: e.id, examName: e.examName, examDate: e.examDate }))}
                  defaultExamId={exam.id}
                  size="sm"
                  label={exam.syllabusNoteId ? "Replace syllabus" : "Upload syllabus"}
                  variant={exam.syllabusNoteId ? "paper" : "accent"}
                />
              </div>

              {!exam.syllabusNoteId ? (
                <StickyNote tone="orange" className="mt-2">
                  <p className="note-font text-[0.9rem] text-ink">You haven&rsquo;t uploaded this syllabus yet.</p>
                  <p className="text-[0.8rem] leading-snug text-ink/80">
                    Upload it (or get a copy from a classmate) and Acadly will list every chapter and link your existing
                    notes to it.
                  </p>
                </StickyNote>
              ) : null}

              {subjectGroups.length ? (
                <div className="mt-2 grid gap-2 sm:grid-cols-2">
                  {subjectGroups.map((group) => (
                    <div key={group.subject} className="rounded-md border border-ink/20 bg-white/55 px-2 py-1.5">
                      <p className="note-font text-[0.92rem] text-navy">{group.subject}</p>
                      <ul className="mt-0.5 space-y-0.5">
                        {group.items.map((item) => (
                          <li key={item.id} className="flex items-start justify-between gap-2 text-[0.8rem]">
                            <span className="text-ink">
                              {item.chapterNumber ? `Unit ${item.chapterNumber} — ` : ""}
                              {item.chapterName}
                            </span>
                            {item.linkedNoteId ? (
                              <a
                                className="note-font shrink-0 text-[0.75rem] text-inkblue underline decoration-dotted"
                                href={`/api/notes/file?id=${item.linkedNoteId}`}
                                target="_blank"
                                rel="noreferrer"
                              >
                                notes
                              </a>
                            ) : (
                              <span className="note-font shrink-0 text-[0.72rem] text-pencil/80">not uploaded</span>
                            )}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              ) : null}

              <div className="divider-dashed my-2" />

              {plan ? (
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="hand text-[1.25rem] leading-none text-navy">Revision timetable</p>
                      <p className="note-font text-[0.78rem] text-pencil">
                        {doneCount}/{plan.tasks.length} chapters done · {plan.dailyMinutes} min/day ·{" "}
                        {plan.tasks.length - doneCount} remaining
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Btn
                        size="sm"
                        variant="ghost"
                        onClick={() => void createPlan(exam)}
                        title="Rebuild the remaining schedule from today"
                      >
                        Reschedule
                      </Btn>
                      <Btn size="sm" variant="ghost" onClick={() => void deletePlan(plan)}>
                        Delete plan
                      </Btn>
                    </div>
                  </div>
                  <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full border border-ink/30 bg-cream">
                    <div
                      className="h-full bg-done"
                      style={{ width: `${plan.tasks.length ? Math.round((doneCount / plan.tasks.length) * 100) : 0}%` }}
                    />
                  </div>
                  <div className="mt-2 max-h-56 space-y-1.5 overflow-y-auto pr-1 scroll-thin">
                    {Object.entries(tasksByDay).map(([day, tasks]) => (
                      <div key={day}>
                        <p className="note-font text-[0.74rem] uppercase tracking-wide text-pencil">
                          {formatDay(day)} {day < today ? "· behind" : ""}
                        </p>
                        {tasks.map((task) => (
                          <label key={task.id} className="flex cursor-pointer items-center gap-1.5 rounded px-1 py-0.5 hover:bg-white/60">
                            <input
                              type="checkbox"
                              checked={task.status === "done"}
                              onChange={() => void toggleTask(task)}
                              aria-label={`Mark ${task.chapterName} complete`}
                            />
                            <span className={`text-[0.82rem] ${task.status === "done" ? "text-pencil line-through" : "text-ink"}`}>
                              {task.subjectLabel} · {task.chapterName}
                            </span>
                            <span className="note-font ml-auto text-[0.7rem] text-pencil">{task.minutes}m</span>
                          </label>
                        ))}
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="rounded-md border border-dashed border-ink/30 bg-cream/40 px-2.5 py-2">
                  <p className="note-font text-[0.9rem] text-ink">Want a day-wise revision timetable?</p>
                  <p className="text-[0.8rem] text-pencil">
                    {exam.items.length
                      ? "Acadly splits the syllabus chapters across the days left before the exam."
                      : "Upload the syllabus first so there are chapters to schedule."}
                  </p>
                  <div className="mt-1.5 flex flex-wrap items-center gap-2">
                    <label className="note-font flex items-center gap-1 text-[0.8rem] text-pencil">
                      minutes / day
                      <input
                        type="number"
                        min={15}
                        max={600}
                        step={15}
                        value={minutes[exam.id] ?? 60}
                        onChange={(e) => setMinutes((prev) => ({ ...prev, [exam.id]: Number(e.target.value) || 60 }))}
                        className="field !w-20 !py-0.5"
                      />
                    </label>
                    <Btn size="sm" variant="primary" onClick={() => void createPlan(exam)} disabled={!exam.items.length}>
                      Create timetable
                    </Btn>
                    <Btn size="sm" variant="ghost" onClick={() => openChat(`Create a revision timetable for ${exam.examName}.`)}>
                      Ask Acadly
                    </Btn>
                  </div>
                </div>
              )}
            </Card>
          );
        })}
      </div>

      <Modal
        open={modal !== null}
        title={editing ? "Edit examination" : "New examination"}
        onClose={() => setModal(null)}
        footer={
          <>
            <Btn variant="ghost" onClick={() => setModal(null)}>
              Cancel
            </Btn>
            <Btn variant="primary" onClick={() => void saveExam()} disabled={saving}>
              {saving ? "Saving…" : editing ? "Save changes" : "Create exam"}
            </Btn>
          </>
        }
      >
        <div className="space-y-2">
          <Field label="Exam name">
            <input
              className="field"
              value={form.examName}
              onChange={(e) => setForm((p) => ({ ...p, examName: e.target.value }))}
              placeholder="In-Semester Exam 2"
            />
          </Field>
          <div className="grid gap-2 sm:grid-cols-2">
            <Field label="Type">
              <select className="field" value={form.examType} onChange={(e) => setForm((p) => ({ ...p, examType: e.target.value }))}>
                <option value="in_sem_exam">In-semester exam</option>
                <option value="end_sem_exam">End-semester exam</option>
              </select>
            </Field>
            <Field label="Date">
              <input type="date" className="field" value={form.examDate} onChange={(e) => setForm((p) => ({ ...p, examDate: e.target.value }))} />
            </Field>
          </div>
        </div>
      </Modal>
    </div>
  );
}
