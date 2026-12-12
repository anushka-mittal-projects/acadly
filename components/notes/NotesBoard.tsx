"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { api, errorMessage, fileSize } from "@/lib/client/api";
import { useApp } from "@/components/providers/AppContext";
import { DocumentUploader } from "@/components/upload/DocumentUploader";
import {
  Badge,
  Btn,
  Card,
  EmptyState,
  Field,
  IconBook,
  IconDownload,
  IconEye,
  IconFolder,
  IconLock,
  IconSearch,
  Modal,
  SectionTitle,
  Spinner,
} from "@/components/sketch";
import type { NoteDoc, Subject } from "@/lib/types";

export function NotesBoard({ subjects: initialSubjects }: { subjects: Subject[] }) {
  const { refreshKey, bump, toast, openChat } = useApp();
  const [notes, setNotes] = useState<NoteDoc[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>(initialSubjects);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [openFolders, setOpenFolders] = useState<Record<string, boolean>>({});
  const [editing, setEditing] = useState<NoteDoc | null>(null);
  const [editForm, setEditForm] = useState({ title: "", subjectId: "", chapterName: "", chapterNumber: "", visibility: "private" });
  const [saving, setSaving] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const [notesRes, subjectsRes] = await Promise.all([
        api<{ notes: NoteDoc[] }>("/api/notes?docType=notes"),
        api<{ subjects: Subject[] }>("/api/subjects"),
      ]);
      setNotes(notesRes.notes);
      setSubjects(subjectsRes.subjects);
      setOpenFolders((prev) => {
        if (Object.keys(prev).length) return prev;
        const next: Record<string, boolean> = {};
        for (const s of subjectsRes.subjects) next[s.id] = true;
        return next;
      });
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

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return notes;
    return notes.filter((n) =>
      `${n.title} ${n.fileName} ${n.chapterName ?? ""} ${n.chapterNumber ?? ""} ${n.subjectName ?? ""}`
        .toLowerCase()
        .includes(q),
    );
  }, [notes, query]);

  const groups = useMemo(() => {
    const list: { key: string; name: string; notes: NoteDoc[] }[] = [];
    for (const s of subjects) {
      const items = filtered.filter((n) => n.subjectId === s.id);
      if (items.length || !query.trim()) list.push({ key: s.id, name: s.name, notes: items });
    }
    const unfiled = filtered.filter((n) => !n.subjectId || !subjects.some((s) => s.id === n.subjectId));
    if (unfiled.length) list.push({ key: "unfiled", name: "Unfiled", notes: unfiled });
    return list;
  }, [filtered, subjects, query]);

  const toggleVisibility = async (note: NoteDoc) => {
    try {
      const next = note.visibility === "public" ? "private" : "public";
      await api("/api/notes", { method: "PATCH", body: JSON.stringify({ id: note.id, visibility: next }) });
      toast(next === "public" ? "Shared in Browse Notes for all students." : "This note is private again.");
      bump();
    } catch (err) {
      toast(errorMessage(err), "err");
    }
  };

  const startEdit = (note: NoteDoc) => {
    setEditing(note);
    setEditForm({
      title: note.title,
      subjectId: note.subjectId ?? "",
      chapterName: note.chapterName ?? "",
      chapterNumber: note.chapterNumber ?? "",
      visibility: note.visibility,
    });
  };

  const saveEdit = async () => {
    if (!editing) return;
    setSaving(true);
    try {
      await api("/api/notes", {
        method: "PATCH",
        body: JSON.stringify({
          id: editing.id,
          title: editForm.title,
          subjectId: editForm.subjectId || null,
          chapterName: editForm.chapterName,
          chapterNumber: editForm.chapterNumber,
          visibility: editForm.visibility,
        }),
      });
      toast("Note updated.");
      setEditing(null);
      bump();
    } catch (err) {
      toast(errorMessage(err), "err");
    } finally {
      setSaving(false);
    }
  };

  const remove = async (note: NoteDoc) => {
    if (!window.confirm(`Delete “${note.title}” and its stored PDF? This can't be undone.`)) return;
    try {
      await api(`/api/notes?id=${encodeURIComponent(note.id)}`, { method: "DELETE" });
      toast("Note deleted.");
      bump();
    } catch (err) {
      toast(errorMessage(err), "err");
    }
  };

  return (
    <div className="space-y-3">
      <SectionTitle
        title="Notes"
        note="Every subject has its own folder. The AI names and files uploads — you can still tidy them by hand."
        right={
          <>
            <DocumentUploader kind="notes" subjects={subjects} label="Upload notes" variant="primary" />
            <Btn size="sm" variant="ghost" onClick={() => openChat("Upload these notes and file them for me.")}>
              Upload via chat
            </Btn>
          </>
        }
      />

      <Card className="p-3">
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex flex-1 items-center gap-2 rounded-md border border-ink/30 bg-paper/80 px-2 py-1">
            <IconSearch size={16} />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search your notes by title, unit or subject…"
              className="w-full bg-transparent text-[0.9rem] outline-none"
              aria-label="Search notes"
            />
          </label>
          <span className="note-font text-[0.82rem] text-pencil">
            {notes.length} note{notes.length === 1 ? "" : "s"} · {subjects.length} folder{subjects.length === 1 ? "" : "s"}
          </span>
        </div>
      </Card>

      {loading ? (
        <div className="flex justify-center py-8">
          <Spinner label="Opening your folders…" />
        </div>
      ) : null}

      {!loading && notes.length === 0 ? (
        <Card className="p-4">
          <EmptyState
            title="Your notebook is waiting for its first page"
            icon={<IconBook size={34} />}
            action={
              <div className="flex flex-wrap justify-center gap-2">
                <DocumentUploader kind="notes" subjects={subjects} label="Upload your first notes" variant="accent" />
                <Btn size="sm" variant="ghost" onClick={() => openChat("Upload these notes. They are Unit 1 notes.")}>
                  Ask Acadly to file them
                </Btn>
              </div>
            }
          >
            Upload typed notes or photos of handwritten pages. Acadly converts images to PDF, names the file
            <span className="note-font"> Subject_Unit_05_Notes.pdf</span> and files it under the right subject.
          </EmptyState>
        </Card>
      ) : null}

      <div className="grid gap-3 lg:grid-cols-2">
        {groups.map((group) => {
          const isOpen = openFolders[group.key] ?? true;
          return (
            <Card key={group.key} className="p-3" soft>
              <button
                type="button"
                className="flex w-full items-center justify-between gap-2 text-left"
                onClick={() => setOpenFolders((prev) => ({ ...prev, [group.key]: !isOpen }))}
                aria-expanded={isOpen}
              >
                <span className="flex items-center gap-2">
                  <span className="text-inkblue">
                    <IconFolder size={20} />
                  </span>
                  <span className="hand text-[1.35rem] leading-none text-navy">{group.name}</span>
                </span>
                <span className="note-font text-[0.78rem] text-pencil">
                  {group.notes.length} note{group.notes.length === 1 ? "" : "s"} {isOpen ? "▾" : "▸"}
                </span>
              </button>

              {isOpen ? (
                <div className="mt-2 space-y-1.5">
                  {group.notes.length === 0 ? (
                    <p className="note-font px-1 py-2 text-[0.82rem] text-pencil/80">
                      No notes here yet. Upload one and it lands in this folder.
                    </p>
                  ) : null}
                  {group.notes.map((note) => (
                    <div key={note.id} className="rounded-md border border-ink/20 bg-white/60 px-2 py-1.5">
                      <div className="flex flex-wrap items-start justify-between gap-1">
                        <div className="min-w-0">
                          <p className="note-font truncate text-[0.98rem] leading-tight text-ink">{note.title}</p>
                          <p className="truncate text-[0.75rem] text-pencil">
                            {note.chapterNumber ? `Unit ${note.chapterNumber}` : note.chapterName ?? "—"} ·{" "}
                            {note.fileName} · {fileSize(note.fileSize)}
                          </p>
                        </div>
                        <Badge className={note.visibility === "public" ? "bg-done" : "bg-cream"}>
                          {note.visibility === "public" ? <IconEye size={12} /> : <IconLock size={12} />}
                          {note.visibility}
                        </Badge>
                      </div>
                      <div className="mt-1 flex flex-wrap gap-1">
                        <a className="btn btn-sm" href={`/api/notes/file?id=${note.id}`} target="_blank" rel="noreferrer">
                          <IconEye size={13} /> Open
                        </a>
                        <a className="btn btn-sm btn-ghost" href={`/api/notes/file?id=${note.id}&download=1`}>
                          <IconDownload size={13} />
                        </a>
                        <Btn size="sm" variant="ghost" onClick={() => void toggleVisibility(note)}>
                          {note.visibility === "public" ? "Make private" : "Make public"}
                        </Btn>
                        <Btn size="sm" variant="ghost" onClick={() => startEdit(note)}>
                          Edit
                        </Btn>
                        <Btn size="sm" variant="ghost" onClick={() => void remove(note)}>
                          Delete
                        </Btn>
                      </div>
                    </div>
                  ))}
                </div>
              ) : null}
            </Card>
          );
        })}
      </div>

      <p className="note-font text-center text-[0.8rem] text-pencil">
        Public notes appear in{" "}
        <Link href="/browse" className="text-inkblue underline decoration-dotted">
          Browse Notes
        </Link>{" "}
        for students from every college — private notes never leave this workspace.
      </p>

      <Modal
        open={Boolean(editing)}
        title="Edit note"
        onClose={() => setEditing(null)}
        footer={
          <>
            <Btn variant="ghost" onClick={() => setEditing(null)}>
              Cancel
            </Btn>
            <Btn variant="primary" onClick={() => void saveEdit()} disabled={saving}>
              {saving ? "Saving…" : "Save changes"}
            </Btn>
          </>
        }
      >
        <div className="space-y-2">
          <Field label="Title">
            <input className="field" value={editForm.title} onChange={(e) => setEditForm((p) => ({ ...p, title: e.target.value }))} />
          </Field>
          <div className="grid gap-2 sm:grid-cols-2">
            <Field label="Subject">
              <select className="field" value={editForm.subjectId} onChange={(e) => setEditForm((p) => ({ ...p, subjectId: e.target.value }))}>
                <option value="">Unfiled</option>
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Visibility">
              <select className="field" value={editForm.visibility} onChange={(e) => setEditForm((p) => ({ ...p, visibility: e.target.value }))}>
                <option value="private">Private</option>
                <option value="public">Public</option>
              </select>
            </Field>
            <Field label="Unit number">
              <input className="field" value={editForm.chapterNumber} onChange={(e) => setEditForm((p) => ({ ...p, chapterNumber: e.target.value }))} />
            </Field>
            <Field label="Chapter name">
              <input className="field" value={editForm.chapterName} onChange={(e) => setEditForm((p) => ({ ...p, chapterName: e.target.value }))} />
            </Field>
          </div>
        </div>
      </Modal>
    </div>
  );
}
