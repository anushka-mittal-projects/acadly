"use client";

import { useState } from "react";
import { api, errorMessage } from "@/lib/client/api";
import { prepareDocument, type PreparedDoc } from "@/lib/client/docs";
import { useApp } from "@/components/providers/AppContext";
import { Btn, Field, IconUpload, Modal, Spinner, StickyNote } from "@/components/sketch";

type SubjectOption = { id: string; name: string };
type ExamOption = { id: string; examName: string; examDate?: string | null };

type Props = {
  kind: "notes" | "assignment" | "syllabus";
  subjects: SubjectOption[];
  exams?: ExamOption[];
  label?: string;
  variant?: "primary" | "accent" | "ghost" | "paper";
  size?: "sm" | "md";
  defaultSubjectId?: string;
  defaultExamId?: string;
  onDone?: () => void;
};

type Phase = "pick" | "review";

export function DocumentUploader({
  kind,
  subjects,
  exams = [],
  label,
  variant = "paper",
  size = "md",
  defaultSubjectId,
  defaultExamId,
  onDone,
}: Props) {
  const { toast, bump } = useApp();
  const [open, setOpen] = useState(false);
  const [phase, setPhase] = useState<Phase>("pick");
  const [preparing, setPreparing] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [prepared, setPrepared] = useState<PreparedDoc | null>(null);
  const [sourceName, setSourceName] = useState("");
  const [sameDoc, setSameDoc] = useState(true);
  const [aiNotice, setAiNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [parsedSyllabus, setParsedSyllabus] = useState<
    { subject: string; chapters: { name: string; number?: string }[] }[]
  >([]);

  const firstSubject = subjects.find((s) => s.id === defaultSubjectId)?.name ?? "";
  const [form, setForm] = useState({
    subject: firstSubject,
    chapterNumber: "",
    chapterName: "",
    title: "",
    visibility: "private",
    deadlineDate: "",
    deadlineTime: "23:59",
    details: "",
    examId: defaultExamId ?? "",
    examName: "",
    examDate: "",
    examType: "in_sem_exam",
  });

  const reset = () => {
    setPhase("pick");
    setPrepared(null);
    setAiNotice(null);
    setError(null);
    setParsedSyllabus([]);
    setForm((prev) => ({ ...prev, chapterNumber: "", chapterName: "", title: "", details: "", examName: "", examDate: "" }));
  };

  const openModal = () => {
    reset();
    setOpen(true);
  };

  const onFiles = async (list: FileList | null) => {
    if (!list || !list.length) return;
    const files = Array.from(list);
    setPreparing(true);
    setError(null);
    setAiNotice(null);
    try {
      const doc = await prepareDocument(files, sameDoc);
      setPrepared(doc);
      setSourceName(files[0].name);
      setPhase("review");
      setAnalyzing(true);
      try {
        const res = await api<{ suggestion: Record<string, unknown> }>("/api/ai/analyze", {
          method: "POST",
          body: JSON.stringify({
            kind,
            text: doc.text,
            imageDataUrl: doc.imageDataUrl,
            fileName: doc.pdfName,
          }),
        });
        const s = res.suggestion ?? {};
        if (kind === "notes") {
          setForm((prev) => ({
            ...prev,
            subject: String(s.subject ?? prev.subject ?? ""),
            chapterName: String(s.chapter_name ?? ""),
            chapterNumber: String(s.chapter_number ?? ""),
            title: String(s.title ?? ""),
          }));
        } else if (kind === "assignment") {
          setForm((prev) => ({
            ...prev,
            subject: String(s.subject ?? prev.subject ?? ""),
            title: String(s.title ?? ""),
            details: String(s.details ?? ""),
            deadlineDate: String(s.deadline_date ?? ""),
          }));
        } else {
          setForm((prev) => ({
            ...prev,
            examName: String(s.exam_name ?? ""),
          }));
          const groups = Array.isArray((s as { subjects?: unknown }).subjects)
            ? ((s as { subjects: { subject: string; chapters: { name: string; number?: string }[] }[] }).subjects)
            : [];
          setParsedSyllabus(groups.filter((g) => g && g.subject));
        }
      } catch (err) {
        setAiNotice(errorMessage(err));
      }
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setPreparing(false);
      setAnalyzing(false);
    }
  };

  const save = async () => {
    if (!prepared) return;
    setSaving(true);
    setError(null);
    try {
      if (kind === "syllabus") {
        const form2 = new FormData();
        form2.append("file", prepared.pdf);
        form2.append("sourceName", sourceName);
        form2.append("extractedText", prepared.text);
        form2.append("examId", form.examId);
        form2.append("examName", form.examName);
        form2.append("examDate", form.examDate);
        form2.append("examType", form.examType);
        form2.append("parsed", JSON.stringify(parsedSyllabus));
        const res = await api<{ result: { chapters: number; linked: number; subjects: number } }>("/api/exams", {
          method: "POST",
          body: form2,
        });
        toast(
          `Syllabus filed: ${res.result.subjects} subject(s), ${res.result.chapters} chapter(s), ${res.result.linked} linked to your notes.`,
        );
      } else if (kind === "assignment") {
        if (!form.title.trim() || !form.deadlineDate) {
          setError("An assignment needs a name and a deadline.");
          setSaving(false);
          return;
        }
        const noteForm = new FormData();
        noteForm.append("file", prepared.pdf);
        noteForm.append("docType", "assignment");
        noteForm.append("staged", "1");
        noteForm.append("sourceName", sourceName);
        noteForm.append("extractedText", prepared.text);
        const created = await api<{ note: { id: string } }>("/api/notes", { method: "POST", body: noteForm });
        const [hh, mm] = form.deadlineTime.split(":");
        const offset = -new Date().getTimezoneOffset();
        const sign = offset >= 0 ? "+" : "-";
        const abs = Math.abs(offset);
        const iso = `${form.deadlineDate}T${hh || "23"}:${mm || "59"}:00${sign}${String(Math.floor(abs / 60)).padStart(2, "0")}:${String(abs % 60).padStart(2, "0")}`;
        await api("/api/assignments", {
          method: "POST",
          body: JSON.stringify({
            title: form.title,
            subjectName: form.subject,
            description: form.details,
            deadline: iso,
            deadlineDate: form.deadlineDate,
            documentId: created.note.id,
          }),
        });
        toast("Assignment saved with its file and deadline.");
      } else {
        if (!form.subject.trim()) {
          setError("Please choose the subject for these notes.");
          setSaving(false);
          return;
        }
        if (!form.chapterNumber.trim() && !form.chapterName.trim()) {
          setError("Add the unit number or the chapter name so the file can be named properly.");
          setSaving(false);
          return;
        }
        const form2 = new FormData();
        form2.append("file", prepared.pdf);
        form2.append("docType", "notes");
        form2.append("subjectName", form.subject);
        form2.append("chapterNumber", form.chapterNumber);
        form2.append("chapterName", form.chapterName);
        form2.append("title", form.title);
        form2.append("visibility", form.visibility);
        form2.append("sourceName", sourceName);
        form2.append("extractedText", prepared.text);
        await api("/api/notes", { method: "POST", body: form2 });
        toast("Notes filed in your subject folder.");
      }
      bump();
      onDone?.();
      setOpen(false);
      reset();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <Btn variant={variant} size={size} onClick={openModal}>
        <IconUpload size={16} /> {label ?? "Upload"}
      </Btn>
      <Modal
        open={open}
        title={kind === "notes" ? "Upload notes" : kind === "assignment" ? "Upload assignment" : "Upload syllabus"}
        onClose={() => setOpen(false)}
        wide
        footer={
          phase === "review" ? (
            <>
              <Btn variant="ghost" onClick={reset} disabled={saving}>
                Choose another file
              </Btn>
              <Btn variant="primary" onClick={() => void save()} disabled={saving || analyzing}>
                {saving ? "Saving…" : "Save"}
              </Btn>
            </>
          ) : null
        }
      >
        {phase === "pick" ? (
          <div className="space-y-3">
            <p className="text-[0.9rem] text-pencil">
              {kind === "notes"
                ? "Upload typed notes, handwritten notes, or photos of pages. Images become a single PDF; PDFs keep their content and get a descriptive name."
                : kind === "assignment"
                  ? "Upload the assignment sheet. The AI reads it, suggests a title and deadline, and you confirm before it is saved."
                  : "Upload the examination syllabus PDF. Acadly reads the chapter list and links the notes you already have."}
            </p>
            <div className="rounded-md border border-dashed border-ink/40 bg-cream/50 p-4 text-center">
              <label className="btn btn-accent cursor-pointer">
                <IconUpload size={17} /> Choose PDF or images
                <input
                  type="file"
                  accept="application/pdf,image/png,image/jpeg,image/webp"
                  multiple={kind !== "assignment"}
                  className="hidden"
                  onChange={(e) => void onFiles(e.target.files)}
                />
              </label>
              <p className="note-font mt-2 text-[0.8rem] text-pencil">PDF, JPG, JPEG, PNG or WebP · up to 15 MB</p>
            </div>
            <label className="note-font flex items-center gap-2 text-[0.85rem] text-pencil">
              <input type="checkbox" checked={sameDoc} onChange={(e) => setSameDoc(e.target.checked)} />
              These images are pages of the same document (combine into one PDF)
            </label>
            {preparing ? <Spinner label="Preparing the PDF…" /> : null}
            {error ? (
              <p className="rounded-md border border-ink/40 bg-late/60 px-2 py-1.5 text-[0.85rem]">{error}</p>
            ) : null}
          </div>
        ) : (
          <div className="space-y-3">
            <div className="rounded-md border border-ink/25 bg-white/70 px-2.5 py-1.5">
              <p className="note-font text-[0.9rem] text-ink">{prepared?.pdfName}</p>
              <p className="text-[0.76rem] text-pencil">
                {prepared?.pageCount} page(s) · {prepared?.text ? "text read" : "read from page image"}
              </p>
            </div>

            {analyzing ? <Spinner label="Reading the document…" /> : null}

            {aiNotice ? (
              <StickyNote tone="orange">
                <p className="note-font text-[0.9rem] text-ink">AI reading unavailable</p>
                <p className="mt-1 text-[0.8rem] leading-snug text-ink/80">{aiNotice}</p>
                <p className="text-[0.8rem] leading-snug text-ink/80">Fill the details below and save it manually.</p>
              </StickyNote>
            ) : null}

            {kind === "notes" ? (
              <div className="grid gap-2 sm:grid-cols-2">
                <Field label="Subject">
                  <input
                    className="field"
                    list="upload-subjects"
                    value={form.subject}
                    onChange={(e) => setForm((p) => ({ ...p, subject: e.target.value }))}
                    placeholder="Mathematics"
                  />
                  <datalist id="upload-subjects">
                    {subjects.map((s) => (
                      <option key={s.id} value={s.name} />
                    ))}
                  </datalist>
                </Field>
                <Field label="Unit / chapter number" hint="Used in the file name, e.g. Unit_05">
                  <input
                    className="field"
                    value={form.chapterNumber}
                    onChange={(e) => setForm((p) => ({ ...p, chapterNumber: e.target.value }))}
                    placeholder="3"
                  />
                </Field>
                <Field label="Chapter / unit name">
                  <input
                    className="field"
                    value={form.chapterName}
                    onChange={(e) => setForm((p) => ({ ...p, chapterName: e.target.value }))}
                    placeholder="Integration"
                  />
                </Field>
                <Field label="Title (optional)">
                  <input
                    className="field"
                    value={form.title}
                    onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
                    placeholder="Integration — worked examples"
                  />
                </Field>
                <Field label="Visibility" hint="Public notes appear in Browse Notes for every student.">
                  <select
                    className="field"
                    value={form.visibility}
                    onChange={(e) => setForm((p) => ({ ...p, visibility: e.target.value }))}
                  >
                    <option value="private">Private — only me</option>
                    <option value="public">Public — share in Browse Notes</option>
                  </select>
                </Field>
              </div>
            ) : null}

            {kind === "assignment" ? (
              <div className="grid gap-2 sm:grid-cols-2">
                <Field label="Assignment name">
                  <input
                    className="field"
                    value={form.title}
                    onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
                    placeholder="Assignment 1"
                  />
                </Field>
                <Field label="Subject">
                  <input
                    className="field"
                    list="upload-subjects-a"
                    value={form.subject}
                    onChange={(e) => setForm((p) => ({ ...p, subject: e.target.value }))}
                    placeholder="Physics"
                  />
                  <datalist id="upload-subjects-a">
                    {subjects.map((s) => (
                      <option key={s.id} value={s.name} />
                    ))}
                  </datalist>
                </Field>
                <Field label="Deadline date">
                  <input
                    type="date"
                    className="field"
                    value={form.deadlineDate}
                    onChange={(e) => setForm((p) => ({ ...p, deadlineDate: e.target.value }))}
                  />
                </Field>
                <Field label="Deadline time">
                  <input
                    type="time"
                    className="field"
                    value={form.deadlineTime}
                    onChange={(e) => setForm((p) => ({ ...p, deadlineTime: e.target.value }))}
                  />
                </Field>
                <Field label="Details" className="sm:col-span-2">
                  <textarea
                    className="field"
                    rows={2}
                    value={form.details}
                    onChange={(e) => setForm((p) => ({ ...p, details: e.target.value }))}
                    placeholder="What needs to be submitted"
                  />
                </Field>
              </div>
            ) : null}

            {kind === "syllabus" ? (
              <div className="grid gap-2 sm:grid-cols-2">
                <Field label="Examination" hint="Pick the exam this syllabus belongs to.">
                  <select
                    className="field"
                    value={form.examId}
                    onChange={(e) => setForm((p) => ({ ...p, examId: e.target.value }))}
                  >
                    <option value="">— choose an exam —</option>
                    {exams.map((ex) => (
                      <option key={ex.id} value={ex.id}>
                        {ex.examName}
                        {ex.examDate ? ` · ${ex.examDate}` : ""}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="…or create a new exam" hint="Exam name (used when no exam is selected above).">
                  <input
                    className="field"
                    value={form.examName}
                    onChange={(e) => setForm((p) => ({ ...p, examName: e.target.value }))}
                    placeholder="In-Semester Exam 1"
                  />
                </Field>
                <Field label="Exam date">
                  <input
                    type="date"
                    className="field"
                    value={form.examDate}
                    onChange={(e) => setForm((p) => ({ ...p, examDate: e.target.value }))}
                  />
                </Field>
                <Field label="Exam type">
                  <select
                    className="field"
                    value={form.examType}
                    onChange={(e) => setForm((p) => ({ ...p, examType: e.target.value }))}
                  >
                    <option value="in_sem_exam">In-semester exam</option>
                    <option value="end_sem_exam">End-semester exam</option>
                  </select>
                </Field>
                <div className="sm:col-span-2">
                  {parsedSyllabus.length ? (
                    <div className="rounded-md border border-ink/25 bg-white/60 px-2.5 py-2">
                      <p className="note-font text-[0.88rem] text-ink">
                        Read {parsedSyllabus.length} subject(s):{" "}
                        {parsedSyllabus.map((g) => `${g.subject} (${g.chapters.length})`).join(", ")}
                      </p>
                      <p className="text-[0.78rem] text-pencil">
                        Matching notes from your folders will be linked automatically.
                      </p>
                    </div>
                  ) : (
                    <p className="note-font text-[0.82rem] text-pencil">
                      No chapter list was read. A typed (text-based) syllabus PDF works best; otherwise chapters can be
                      added later.
                    </p>
                  )}
                </div>
              </div>
            ) : null}

            {error ? (
              <p className="rounded-md border border-ink/40 bg-late/60 px-2 py-1.5 text-[0.85rem]">{error}</p>
            ) : null}
          </div>
        )}
      </Modal>
    </>
  );
}
