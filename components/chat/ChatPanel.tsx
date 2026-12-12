"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { api, clientTzOffset, errorMessage, localToday } from "@/lib/client/api";
import { AI_SETUP_DETAIL, AI_SETUP_FOOTNOTE, AI_SETUP_TITLE } from "@/lib/ai-copy";
import { prepareDocument } from "@/lib/client/docs";
import { useApp } from "@/components/providers/AppContext";
import {
  Btn,
  IconChat,
  IconPaperclip,
  IconSparkle,
  IconUpload,
  IconX,
  Spinner,
} from "@/components/sketch";
import type { ChatMessageRecord } from "@/lib/types";

type Staged = {
  id: string;
  fileName: string;
  kind: string;
  suggestion: Record<string, unknown> | null;
  label: string;
};

const KINDS = [
  { value: "notes", label: "Notes" },
  { value: "assignment", label: "Assignment" },
  { value: "syllabus", label: "Syllabus" },
];

const QUICK_PROMPTS = [
  "My Physics assignment is due on December 5.",
  "I completed my Mathematics assignment.",
  "Upload these Chemistry notes. They are Unit 3 notes.",
  "Make my Chemistry Unit 3 notes public.",
];

function formatClock(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}

export function ChatPanel() {
  const { chatOpen, chatSeed, closeChat, bump, toast } = useApp();
  const [messages, setMessages] = useState<ChatMessageRecord[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [aiReady, setAiReady] = useState(true);
  const [setupMessage, setSetupMessage] = useState<string | null>(null);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [staged, setStaged] = useState<Staged[]>([]);
  const [uploadKind, setUploadKind] = useState("notes");
  const [preparing, setPreparing] = useState(false);
  const listRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!chatOpen) return;
    if (loaded) return;
    setLoading(true);
    api<{ messages: ChatMessageRecord[]; aiReady: boolean; aiSetup?: string | null }>("/api/chat")
      .then((data) => {
        setMessages(data.messages);
        setAiReady(data.aiReady);
        setSetupMessage(data.aiReady ? null : data.aiSetup ?? AI_SETUP_DETAIL);
        setLoaded(true);
      })
      .catch((err) => setSetupMessage(errorMessage(err)))
      .finally(() => setLoading(false));
  }, [chatOpen, loaded]);

  useEffect(() => {
    if (chatSeed) setInput(chatSeed);
  }, [chatSeed]);

  useEffect(() => {
    if (!chatOpen) return;
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [chatOpen, messages, sending]);

  const send = async () => {
    const message = input.trim();
    if (!message || sending) return;
    setSending(true);
    setSetupMessage(null);
    const optimistic: ChatMessageRecord = {
      id: `tmp-${Date.now()}`,
      role: "user",
      content: message,
      kind: "text",
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimistic]);
    setInput("");
    try {
      const res = await api<{
        reply: string;
        messages: ChatMessageRecord[];
        organizedIds: string[];
        actions: string[];
      }>("/api/chat", {
        method: "POST",
        body: JSON.stringify({
          message,
          attachments: staged.map((s) => ({
            id: s.id,
            fileName: s.fileName,
            kind: s.kind,
            suggestion: s.suggestion,
          })),
          tzOffset: clientTzOffset(),
          today: localToday(),
        }),
      });
      setMessages(res.messages);
      if (res.organizedIds?.length) {
        setStaged((prev) => prev.filter((a) => !res.organizedIds.includes(a.id)));
      }
      if (res.actions?.length) bump();
    } catch (err) {
      const msg = errorMessage(err);
      setSetupMessage(msg);
      setMessages((prev) => prev.filter((m) => m.id !== optimistic.id));
      setInput(message);
    } finally {
      setSending(false);
    }
  };

  const onFiles = async (files: FileList | null) => {
    if (!files || !files.length) return;
    setPreparing(true);
    try {
      const prepared = await prepareDocument(Array.from(files), false);
      let suggestion: Record<string, unknown> | null = null;
      try {
        const analysis = await api<{ suggestion: Record<string, unknown> }>("/api/ai/analyze", {
          method: "POST",
          body: JSON.stringify({
            kind: uploadKind,
            text: prepared.text,
            imageDataUrl: prepared.imageDataUrl,
            fileName: prepared.pdfName,
          }),
        });
        suggestion = analysis.suggestion;
      } catch (err) {
        toast(`${errorMessage(err)} I saved the file so you can still file it by hand.`, "err");
      }
      const form = new FormData();
      form.append("file", prepared.pdf);
      form.append("docType", uploadKind);
      form.append("staged", "1");
      form.append("sourceName", prepared.pdfName);
      form.append("extractedText", prepared.text);
      const res = await api<{ note: { id: string; fileName: string } }>("/api/notes", {
        method: "POST",
        body: form,
      });
      const label =
        uploadKind === "notes"
          ? String(suggestion?.subject ?? "") ||
            String(suggestion?.chapter_name ?? "") ||
            prepared.pdfName
          : prepared.pdfName;
      setStaged((prev) => [
        ...prev,
        { id: res.note.id, fileName: res.note.fileName, kind: uploadKind, suggestion, label },
      ]);
      setLoaded(false);
      toast("Upload ready. Tell me what it is and where it belongs.", "ok");
    } catch (err) {
      toast(errorMessage(err), "err");
    } finally {
      setPreparing(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const removeStaged = async (id: string) => {
    setStaged((prev) => prev.filter((s) => s.id !== id));
    try {
      await api(`/api/notes?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    } catch {
      /* file may already be organised */
    }
  };

  return (
    <>
      {chatOpen ? (
        <div className="fixed inset-0 z-[70] bg-ink/30" onClick={closeChat} aria-hidden />
      ) : null}
      <aside
        className={`fixed right-0 top-0 z-[75] flex h-dvh w-full max-w-[27rem] flex-col border-l-2 border-ink/70 bg-cream shadow-2xl transition-transform duration-200 ${
          chatOpen ? "translate-x-0" : "translate-x-full"
        }`}
        aria-hidden={!chatOpen}
      >
        <div className="flex items-center justify-between gap-2 border-b-2 border-dashed border-ink/30 bg-ivory/80 px-3 py-2">
          <div className="flex items-center gap-2">
            <span className="rounded-full border border-ink/40 bg-marker p-1.5">
              <IconSparkle size={17} />
            </span>
            <div>
              <p className="hand text-xl leading-none text-navy">Acadly Assistant</p>
              <p className="note-font text-[0.72rem] uppercase tracking-wide text-pencil">
                Organise · file · remind
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1">
            <Link href="/profile" className="note-font text-[0.78rem] text-inkblue underline decoration-dotted">
              Settings
            </Link>
            <button
              type="button"
              onClick={closeChat}
              aria-label="Close assistant"
              className="rounded-full border border-ink/30 p-1 hover:bg-white"
            >
              <IconX size={16} />
            </button>
          </div>
        </div>

        <div ref={listRef} className="flex-1 space-y-3 overflow-y-auto px-3 py-3 scroll-thin">
          {loading ? (
            <div className="flex justify-center py-6">
              <Spinner label="Opening your notebook…" />
            </div>
          ) : null}

          {!aiReady || setupMessage ? (
            <div className="sticky sticky-orange p-3">
              <p className="hand text-lg text-ink">{AI_SETUP_TITLE}</p>
              <p className="mt-1 text-[0.85rem] leading-snug text-ink/80">{setupMessage ?? AI_SETUP_DETAIL}</p>
              <p className="note-font mt-2 text-[0.8rem] text-ink/70">{AI_SETUP_FOOTNOTE}</p>
            </div>
          ) : null}

          {!messages.length && !loading ? (
            <div className="paper ruled px-3 py-4">
              <p className="hand text-xl text-navy">Tell me what you need.</p>
              <p className="mt-1 text-[0.86rem] text-pencil">
                Upload notes, add assignments, move deadlines, share your notes, or ask for a revision timetable.
              </p>
            </div>
          ) : null}

          {messages.map((m) => {
            if (m.kind === "action") {
              return (
                <div key={m.id} className="ml-8 rounded-md border border-dashed border-ink/35 bg-white/60 px-2 py-1">
                  <p className="note-font text-[0.82rem] text-pencil">
                    <span className="text-inkblue">✓</span> {m.content}
                  </p>
                </div>
              );
            }
            if (m.kind === "reminder") {
              return (
                <div key={m.id} className="ml-6 max-w-[95%]">
                  <div className="sticky px-2.5 py-2">
                    <p className="note-font text-[0.72rem] uppercase tracking-wide text-ink/60">Reminder</p>
                    <p className="text-[0.88rem] leading-snug text-ink">{m.content}</p>
                  </div>
                </div>
              );
            }
            const isUser = m.role === "user";
            return (
              <div key={m.id} className={`flex ${isUser ? "justify-end" : "justify-start"}`}>
                <div
                  className={`max-w-[90%] border px-2.5 py-2 ${
                    isUser
                      ? "rounded-[12px_6px_12px_6px] border-ink/55 bg-navy text-paper"
                      : "rounded-[6px_12px_6px_12px] border-ink/30 bg-paper text-ink"
                  }`}
                >
                  {!isUser ? (
                    <p className="note-font text-[0.7rem] uppercase tracking-wide text-inkblue/80">Acadly</p>
                  ) : null}
                  <p className="whitespace-pre-wrap text-[0.9rem] leading-relaxed">{m.content}</p>
                  <p className={`mt-0.5 text-right text-[0.65rem] ${isUser ? "text-paper/60" : "text-pencil/70"}`}>
                    {formatClock(m.createdAt)}
                  </p>
                </div>
              </div>
            );
          })}

          {sending ? (
            <div className="flex justify-start">
              <div className="rounded-md border border-ink/25 bg-paper px-2 py-1">
                <Spinner label="Writing…" />
              </div>
            </div>
          ) : null}
        </div>

        {staged.length ? (
          <div className="border-t border-dashed border-ink/30 bg-ivory/70 px-3 py-2">
            {staged.map((s) => (
              <div key={s.id} className="mb-1 flex items-center justify-between gap-2 rounded border border-ink/25 bg-white/70 px-2 py-1">
                <div className="min-w-0">
                  <p className="note-font truncate text-[0.85rem] text-ink">{s.label}</p>
                  <p className="truncate text-[0.7rem] text-pencil">
                    {s.kind} · waiting to be filed
                    {s.suggestion?.subject ? ` · ${String(s.suggestion.subject)}` : ""}
                  </p>
                </div>
                <button type="button" onClick={() => void removeStaged(s.id)} aria-label="Remove upload" className="text-pencil hover:text-ink">
                  <IconX size={15} />
                </button>
              </div>
            ))}
          </div>
        ) : null}

        <div className="border-t-2 border-ink/40 bg-paper/90 px-2.5 py-2">
          <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
            <select
              value={uploadKind}
              onChange={(e) => setUploadKind(e.target.value)}
              className="field !w-auto !py-0.5 !text-[0.78rem]"
              aria-label="What kind of file are you uploading"
            >
              {KINDS.map((k) => (
                <option key={k.value} value={k.value}>
                  {k.label}
                </option>
              ))}
            </select>
            <Btn size="sm" variant="ghost" onClick={() => fileInputRef.current?.click()} disabled={preparing}>
              {preparing ? <Spinner /> : <IconPaperclip size={15} />} Attach
            </Btn>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/pdf,image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={(e) => void onFiles(e.target.files)}
            />
            <span className="note-font text-[0.7rem] text-pencil">PDF or photo of notes</span>
          </div>
          <div className="flex items-end gap-1.5">
            <textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void send();
                }
              }}
              rows={2}
              placeholder="Type a message… (Enter to send)"
              className="field resize-none !text-[0.88rem]"
            />
            <Btn variant="primary" onClick={() => void send()} disabled={sending || !input.trim()} aria-label="Send message">
              <IconChat size={16} />
            </Btn>
          </div>
          <div className="mt-1.5 flex flex-wrap gap-1">
            {QUICK_PROMPTS.map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setInput(p)}
                className="note-font truncate rounded-full border border-ink/25 px-2 py-0.5 text-[0.7rem] text-pencil hover:bg-marker/60"
              >
                {p.length > 34 ? `${p.slice(0, 34)}…` : p}
              </button>
            ))}
          </div>
        </div>
      </aside>
    </>
  );
}

export function ChatFab() {
  const { openChat, chatOpen } = useApp();
  if (chatOpen) return null;
  return (
    <button
      type="button"
      onClick={() => openChat()}
      className="fixed bottom-20 right-4 z-[60] flex items-center gap-2 rounded-full border-2 border-ink bg-marker px-3 py-2 shadow-[3px_4px_0_rgba(28,35,51,0.4)] transition hover:-translate-y-0.5 lg:bottom-6"
      aria-label="Open AI assistant"
    >
      <IconSparkle size={19} />
      <span className="note-font hidden text-[0.95rem] sm:inline">Ask Acadly</span>
    </button>
  );
}

