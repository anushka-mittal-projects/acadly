"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { AppProvider, useApp } from "@/components/providers/AppContext";
import { Brand } from "@/components/Brand";
import { NotificationBell } from "@/components/notifications/NotificationBell";
import { ChatFab, ChatPanel } from "@/components/chat/ChatPanel";
import { registerServiceWorker } from "@/lib/client/notify";
import { api } from "@/lib/client/api";
import {
  IconBook,
  IconCalendar,
  IconClipboard,
  IconChat,
  IconGlobe,
  IconGrid,
  IconLogout,
  IconMenu,
  IconScroll,
  IconUser,
  IconX,
} from "@/components/sketch";

export type ShellUser = {
  fullName: string;
  email: string;
  course: string;
  collegeName: string;
  semester: string;
};

const NAV = [
  { href: "/dashboard", label: "Dashboard", Icon: IconGrid },
  { href: "/calendar", label: "Calendar", Icon: IconCalendar },
  { href: "/exams", label: "Exam Details", Icon: IconScroll },
  { href: "/notes", label: "Notes", Icon: IconBook },
  { href: "/assignments", label: "Assignments", Icon: IconClipboard },
  { href: "/browse", label: "Browse Notes", Icon: IconGlobe },
  { href: "/profile", label: "Profile", Icon: IconUser },
];

const MOBILE_NAV = NAV.filter((n) => ["/dashboard", "/calendar", "/notes", "/assignments", "/profile"].includes(n.href));

function NavList({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  return (
    <nav className="flex flex-col gap-1">
      {NAV.map(({ href, label, Icon }) => {
        const active = pathname === href || pathname.startsWith(`${href}/`);
        return (
          <Link
            key={href}
            href={href}
            onClick={onNavigate}
            className={`nav-link ${active ? "nav-link-active" : ""}`}
            aria-current={active ? "page" : undefined}
          >
            <Icon size={18} />
            <span>{label}</span>
          </Link>
        );
      })}
    </nav>
  );
}

function Shell({ user, children }: { user: ShellUser; children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { openChat, toast } = useApp();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  useEffect(() => {
    void registerServiceWorker();
  }, []);

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  const logout = async () => {
    setLoggingOut(true);
    try {
      await api("/api/auth/logout", { method: "POST" });
      router.push("/login");
      router.refresh();
    } catch {
      toast("Could not sign out. Please try again.", "err");
      setLoggingOut(false);
    }
  };

  const firstName = user.fullName.split(" ")[0] || "there";
  const today = new Date().toLocaleDateString(undefined, {
    weekday: "long",
    day: "numeric",
    month: "long",
  });

  return (
    <div className="relative z-[1] min-h-dvh">
      <div className="mx-auto flex w-full max-w-[1500px]">
        <aside className="sticky top-0 hidden h-dvh w-[236px] shrink-0 flex-col border-r-2 border-ink/25 bg-ivory/70 px-3 py-4 lg:flex">
          <Brand />
          <div className="divider-dashed my-3" />
          <NavList />
          <div className="mt-auto space-y-2">
            <div className="sticky p-2.5">
              <p className="hand text-[1.05rem] leading-tight text-ink">One page at a time.</p>
              <p className="note-font mt-0.5 text-[0.75rem] leading-snug text-ink/70">
                Upload, file, done. Let Acadly keep the tabs.
              </p>
            </div>
            <button type="button" onClick={() => void logout()} className="btn btn-ghost w-full" disabled={loggingOut}>
              <IconLogout size={17} /> {loggingOut ? "Signing out…" : "Sign out"}
            </button>
          </div>
        </aside>

        <div className="min-w-0 flex-1">
          <header className="sticky top-0 z-40 border-b-2 border-ink/25 bg-ivory/90 px-3 py-2 backdrop-blur-sm sm:px-5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setMobileOpen(true)}
                  className="rounded-md border border-ink/30 bg-paper/80 p-1.5 lg:hidden"
                  aria-label="Open navigation"
                >
                  <IconMenu size={19} />
                </button>
                <div className="lg:hidden">
                  <Brand href="/dashboard" compact />
                </div>
                <div className="hidden lg:block">
                  <p className="note-font text-[0.72rem] uppercase tracking-[0.16em] text-pencil">{today}</p>
                  <p className="hand text-[1.3rem] leading-tight text-ink">Hello, {firstName}</p>
                </div>
              </div>

              <div className="flex items-center gap-1.5 sm:gap-2">
                <button type="button" onClick={() => openChat()} className="btn btn-accent btn-sm">
                  <IconChat size={16} />
                  <span className="hidden sm:inline">AI Assistant</span>
                </button>
                <NotificationBell />
                <Link
                  href="/profile"
                  className="flex items-center gap-1.5 rounded-full border border-ink/35 bg-paper/85 px-1.5 py-1 text-left hover:bg-white"
                >
                  <span className="flex h-7 w-7 items-center justify-center rounded-full border border-ink/40 bg-cream text-[0.7rem] font-semibold text-navy">
                    {(user.fullName || "?").slice(0, 2).toUpperCase()}
                  </span>
                  <span className="hidden max-w-[9rem] truncate pr-1 sm:block">
                    <span className="note-font block truncate text-[0.85rem] leading-tight text-ink">{user.fullName}</span>
                    <span className="block truncate text-[0.65rem] uppercase tracking-wide text-pencil">
                      {user.semester || "student"}
                    </span>
                  </span>
                </Link>
              </div>
            </div>
          </header>

          <main className="px-3 pb-24 pt-3 sm:px-5 lg:pb-10">{children}</main>
        </div>
      </div>

      {mobileOpen ? (
        <div className="fixed inset-0 z-[65] lg:hidden">
          <div className="absolute inset-0 bg-ink/35" onClick={() => setMobileOpen(false)} aria-hidden />
          <div className="rise absolute left-0 top-0 flex h-full w-[80%] max-w-[19rem] flex-col border-r-2 border-ink/60 bg-ivory px-3 py-4">
            <div className="flex items-center justify-between">
              <Brand />
              <button type="button" onClick={() => setMobileOpen(false)} aria-label="Close navigation" className="rounded-full border border-ink/30 p-1">
                <IconX size={17} />
              </button>
            </div>
            <div className="divider-dashed my-3" />
            <NavList onNavigate={() => setMobileOpen(false)} />
            <button type="button" onClick={() => void logout()} className="btn btn-ghost mt-auto w-full">
              <IconLogout size={17} /> Sign out
            </button>
          </div>
        </div>
      ) : null}

      <nav className="fixed inset-x-0 bottom-0 z-50 grid grid-cols-5 border-t-2 border-ink/30 bg-ivory/95 px-1 pb-1 pt-1 lg:hidden">
        {MOBILE_NAV.map(({ href, label, Icon }) => {
          const active = pathname === href;
          return (
            <Link
              key={href}
              href={href}
              className={`flex flex-col items-center gap-0.5 rounded-md px-1 py-1 ${active ? "bg-marker/80" : ""}`}
            >
              <Icon size={19} />
              <span className="note-font text-[0.62rem] leading-none text-ink">{label}</span>
            </Link>
          );
        })}
      </nav>

      <ChatFab />
      <ChatPanel />
    </div>
  );
}

export function AppShell({ user, children }: { user: ShellUser; children: ReactNode }) {
  return (
    <AppProvider>
      <Shell user={user}>{children}</Shell>
    </AppProvider>
  );
}
