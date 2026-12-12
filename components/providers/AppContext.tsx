"use client";

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";

type ToastTone = "ok" | "err" | "info";
type ToastItem = { id: number; message: string; tone: ToastTone };

type AppContextValue = {
  refreshKey: number;
  bump: () => void;
  toast: (message: string, tone?: ToastTone) => void;
  chatOpen: boolean;
  chatSeed?: string;
  openChat: (seed?: string) => void;
  closeChat: () => void;
};

const AppContext = createContext<AppContextValue | null>(null);

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used inside <AppProvider>");
  return ctx;
}

export function AppProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [refreshKey, setRefreshKey] = useState(0);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [chatOpen, setChatOpen] = useState(false);
  const [chatSeed, setChatSeed] = useState<string | undefined>(undefined);

  const toast = useCallback((message: string, tone: ToastTone = "ok") => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev, { id, message, tone }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4800);
  }, []);

  const bump = useCallback(() => {
    setRefreshKey((k) => k + 1);
    router.refresh();
  }, [router]);

  const openChat = useCallback((seed?: string) => {
    if (seed) setChatSeed(seed);
    setChatOpen(true);
  }, []);

  const closeChat = useCallback(() => setChatOpen(false), []);

  const value = useMemo(
    () => ({ refreshKey, bump, toast, chatOpen, chatSeed, openChat, closeChat }),
    [refreshKey, bump, toast, chatOpen, chatSeed, openChat, closeChat],
  );

  return (
    <AppContext.Provider value={value}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 top-3 z-[90] flex flex-col items-center gap-2 px-3">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`rise pointer-events-auto max-w-md px-3 py-2 text-sm shadow-lg ${
              t.tone === "err" ? "sticky sticky-red" : t.tone === "info" ? "sticky" : "sticky sticky-green"
            }`}
            role="status"
          >
            <span className="note-font text-[0.95rem] leading-snug text-ink">{t.message}</span>
          </div>
        ))}
      </div>
    </AppContext.Provider>
  );
}
