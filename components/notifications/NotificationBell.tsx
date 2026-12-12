"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { api } from "@/lib/client/api";
import { permissionState, showBrowserNotification } from "@/lib/client/notify";
import { IconBell, Spinner } from "@/components/sketch";
import type { NotificationRecord } from "@/lib/types";

export function NotificationBell() {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationRecord[]>([]);
  const [unread, setUnread] = useState(0);
  const [loading, setLoading] = useState(false);
  const shownRef = useRef<Set<string>>(new Set());
  const panelRef = useRef<HTMLDivElement | null>(null);

  const load = useCallback(async (sync: boolean) => {
    setLoading(true);
    try {
      if (sync) await api("/api/notifications", { method: "POST", body: JSON.stringify({ action: "sync" }) });
      const data = await api<{ notifications: NotificationRecord[]; unreadCount: number }>("/api/notifications");
      setItems(data.notifications);
      setUnread(data.unreadCount);
      if (permissionState() === "granted") {
        for (const n of data.notifications.filter((n) => !n.isRead).slice(0, 3)) {
          if (shownRef.current.has(n.id)) continue;
          shownRef.current.add(n.id);
          void showBrowserNotification(n.title, n.message, n.link ?? "/dashboard");
        }
      }
    } catch {
      /* reminder sync is best-effort */
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(true);
    const timer = setInterval(() => void load(true), 60000);
    return () => clearInterval(timer);
  }, [load]);

  useEffect(() => {
    if (!open) return;
    const onClick = (e: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, [open]);

  const markAllRead = async () => {
    try {
      const res = await api<{ unreadCount: number }>("/api/notifications", {
        method: "POST",
        body: JSON.stringify({ action: "markAllRead" }),
      });
      setUnread(res.unreadCount);
      setItems((prev) => prev.map((n) => ({ ...n, isRead: true })));
    } catch {
      /* ignore */
    }
  };

  return (
    <div className="relative" ref={panelRef}>
      <button
        type="button"
        aria-label={`Notifications${unread ? `, ${unread} unread` : ""}`}
        onClick={() => {
          setOpen((v) => !v);
          if (!open) void load(false);
        }}
        className="relative rounded-full border border-ink/30 bg-paper/80 p-2 hover:bg-white"
      >
        <IconBell size={19} />
        {unread > 0 ? (
          <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full border border-ink/50 bg-late px-1 text-[0.68rem] font-semibold text-ink">
            {unread > 9 ? "9+" : unread}
          </span>
        ) : null}
      </button>

      {open ? (
        <div className="rise paper absolute right-0 z-50 mt-2 w-[min(92vw,22rem)] p-3">
          <div className="mb-2 flex items-center justify-between">
            <h4 className="hand text-xl text-navy">Notifications</h4>
            {loading ? <Spinner /> : null}
          </div>
          <div className="divider-dashed mb-2" />
          {items.length === 0 ? (
            <p className="note-font px-1 py-4 text-center text-sm text-pencil">
              Nothing pinned here yet. Reminders appear as deadlines approach.
            </p>
          ) : (
            <ul className="max-h-[22rem] space-y-2 overflow-y-auto pr-1 scroll-thin">
              {items.map((n) => (
                <li
                  key={n.id}
                  className={`rounded-md border px-2 py-1.5 ${
                    n.isRead ? "border-ink/15 bg-white/40" : "border-ink/35 bg-marker/50"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="note-font text-[0.95rem] leading-snug text-ink">{n.title}</p>
                    <span className="note-font shrink-0 text-[0.7rem] uppercase tracking-wide text-pencil">
                      {n.notificationType}
                    </span>
                  </div>
                  <p className="text-[0.82rem] leading-snug text-pencil">{n.message}</p>
                  {n.link ? (
                    <Link
                      href={n.link}
                      onClick={() => setOpen(false)}
                      className="note-font mt-1 inline-block text-[0.82rem] text-inkblue underline decoration-dotted"
                    >
                      Open
                    </Link>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
          <div className="mt-3 flex items-center justify-between gap-2">
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => void load(true)}>
              Check again
            </button>
            <button type="button" className="btn btn-sm" onClick={() => void markAllRead()} disabled={!items.length}>
              Mark all read
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
