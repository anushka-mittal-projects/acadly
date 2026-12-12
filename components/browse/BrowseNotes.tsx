"use client";

import { useEffect, useState } from "react";
import { api, errorMessage } from "@/lib/client/api";
import { useApp } from "@/components/providers/AppContext";
import { formatDayLong } from "@/lib/dates";
import {
  Badge,
  Btn,
  Card,
  EmptyState,
  IconDownload,
  IconEye,
  IconGlobe,
  IconSearch,
  SectionTitle,
  Spinner,
} from "@/components/sketch";
import type { PublicNote } from "@/lib/types";

export function BrowseNotes() {
  const { refreshKey, toast } = useApp();
  const [notes, setNotes] = useState<PublicNote[]>([]);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);

  const load = async (q: string) => {
    setLoading(true);
    try {
      const res = await api<{ notes: PublicNote[] }>(`/api/browse?q=${encodeURIComponent(q)}`);
      setNotes(res.notes);
    } catch (err) {
      toast(errorMessage(err), "err");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshKey]);

  return (
    <div className="space-y-3">
      <SectionTitle
        title="Browse notes"
        note="Public notes from students in every college. Open or download what helps you — no uploading required."
      />

      <Card className="p-3">
        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void load(query);
          }}
        >
          <label className="flex flex-1 items-center gap-2 rounded-md border border-ink/30 bg-paper/80 px-2 py-1">
            <IconSearch size={16} />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search by subject, chapter, course or college…"
              className="w-full bg-transparent text-[0.9rem] outline-none"
              aria-label="Search public notes"
            />
          </label>
          <Btn size="sm" variant="primary" type="submit">
            Search
          </Btn>
          {query ? (
            <Btn
              size="sm"
              variant="ghost"
              onClick={() => {
                setQuery("");
                void load("");
              }}
            >
              Clear
            </Btn>
          ) : null}
        </form>
        <p className="note-font mt-1.5 flex items-center gap-1 text-[0.78rem] text-pencil">
          <IconGlobe size={14} /> {notes.length} public note{notes.length === 1 ? "" : "s"} available
        </p>
      </Card>

      {loading ? (
        <div className="flex justify-center py-8">
          <Spinner label="Browsing the shared shelf…" />
        </div>
      ) : null}

      {!loading && notes.length === 0 ? (
        <Card className="p-4">
          <EmptyState title="Nothing on the shared shelf yet" icon={<IconGlobe size={32} />}>
            {query
              ? "No public notes match that search. Try a subject name instead."
              : "When students mark a note as public it appears here for everyone. Yours can be shared from the Notes page."}
          </EmptyState>
        </Card>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {notes.map((note) => (
          <Card key={note.id} className="flex flex-col p-3" soft>
            <div className="flex items-start justify-between gap-1">
              <p className="note-font text-[1.02rem] leading-tight text-ink">{note.title}</p>
              <Badge className="bg-done">public</Badge>
            </div>
            <p className="mt-0.5 text-[0.8rem] text-pencil">
              {note.subjectName ?? "General"}
              {note.chapterNumber ? ` · Unit ${note.chapterNumber}` : ""}
              {note.chapterName ? ` · ${note.chapterName}` : ""}
            </p>
            <div className="divider-dashed my-1.5" />
            <dl className="space-y-0.5 text-[0.78rem] text-pencil">
              <div className="flex gap-1">
                <dt className="note-font shrink-0 text-ink/70">Course:</dt>
                <dd className="truncate">{note.uploaderCourse || "—"}</dd>
              </div>
              <div className="flex gap-1">
                <dt className="note-font shrink-0 text-ink/70">College:</dt>
                <dd className="truncate">{note.uploaderCollege || "—"}</dd>
              </div>
              <div className="flex gap-1">
                <dt className="note-font shrink-0 text-ink/70">Shared by:</dt>
                <dd className="truncate">{note.uploaderName}</dd>
              </div>
              <div className="flex gap-1">
                <dt className="note-font shrink-0 text-ink/70">Added:</dt>
                <dd>{formatDayLong(note.createdAt.slice(0, 10))}</dd>
              </div>
            </dl>
            <div className="mt-auto flex gap-1.5 pt-2">
              <a className="btn btn-sm flex-1" href={`/api/notes/file?id=${note.id}`} target="_blank" rel="noreferrer">
                <IconEye size={14} /> Open
              </a>
              <a className="btn btn-sm btn-primary flex-1" href={`/api/notes/file?id=${note.id}&download=1`}>
                <IconDownload size={14} /> Download
              </a>
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}
