"use client";

import Link from "next/link";
import { useApp } from "@/components/providers/AppContext";
import { IconArrowRight, IconChat, IconGlobe } from "@/components/sketch";

export function QuickActions() {
  const { openChat } = useApp();
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      <button
        type="button"
        onClick={() => openChat()}
        className="group flex items-center gap-2 rounded-[14px_8px_14px_8px] border-2 border-ink bg-navy px-3 py-2.5 text-left text-paper shadow-[3px_4px_0_rgba(28,35,51,0.35)] transition hover:-translate-y-0.5"
      >
        <span className="rounded-full border border-paper/40 bg-paper/15 p-1.5">
          <IconChat size={18} />
        </span>
        <span className="min-w-0">
          <span className="hand block text-[1.25rem] leading-none">AI Chatbot</span>
          <span className="block text-[0.74rem] leading-tight text-paper/75">Upload, file and reschedule by talking</span>
        </span>
        <IconArrowRight size={16} className="ml-auto shrink-0 transition group-hover:translate-x-0.5" />
      </button>

      <Link
        href="/browse"
        className="group flex items-center gap-2 rounded-[14px_8px_14px_8px] border-2 border-ink bg-marker px-3 py-2.5 text-left text-ink shadow-[3px_4px_0_rgba(28,35,51,0.35)] transition hover:-translate-y-0.5"
      >
        <span className="rounded-full border border-ink/40 bg-paper/60 p-1.5">
          <IconGlobe size={18} />
        </span>
        <span className="min-w-0">
          <span className="hand block text-[1.25rem] leading-none">Browse Notes</span>
          <span className="block text-[0.74rem] leading-tight text-ink/70">Public notes from every college</span>
        </span>
        <IconArrowRight size={16} className="ml-auto shrink-0 transition group-hover:translate-x-0.5" />
      </Link>
    </div>
  );
}
