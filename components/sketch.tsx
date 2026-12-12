"use client";

import { useEffect, type ButtonHTMLAttributes, type ReactNode } from "react";

/* ---------------------------------- primitives --------------------------------- */

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "accent" | "ghost" | "danger" | "paper";
  size?: "sm" | "md";
};

export function Btn({ variant = "paper", size = "md", className = "", children, ...rest }: BtnProps) {
  const variantClass =
    variant === "primary"
      ? "btn-primary"
      : variant === "accent"
        ? "btn-accent"
        : variant === "ghost"
          ? "btn-ghost"
          : variant === "danger"
            ? "btn-danger"
            : "";
  return (
    <button
      type="button"
      {...rest}
      className={`btn ${variantClass} ${size === "sm" ? "btn-sm" : ""} ${className}`}
    >
      {children}
    </button>
  );
}

export function Card({
  children,
  className = "",
  tilt = "none",
  soft = false,
}: {
  children: ReactNode;
  className?: string;
  tilt?: "l" | "r" | "none";
  soft?: boolean;
}) {
  return (
    <section
      className={`paper ${soft ? "paper-soft" : ""} ${tilt === "l" ? "tilt-l" : tilt === "r" ? "tilt-r" : ""} ${className}`}
    >
      {children}
    </section>
  );
}

export function SectionTitle({
  title,
  note,
  right,
  as: Tag = "h2",
}: {
  title: ReactNode;
  note?: ReactNode;
  right?: ReactNode;
  as?: "h1" | "h2" | "h3";
}) {
  return (
    <div className="mb-2 flex flex-wrap items-end justify-between gap-2">
      <div>
        <Tag className="ink-underline inline text-[1.45rem] leading-tight text-navy">{title}</Tag>
        {note ? <p className="note-font mt-1 text-[0.9rem] text-pencil">{note}</p> : null}
      </div>
      {right ? <div className="flex flex-wrap items-center gap-2">{right}</div> : null}
    </div>
  );
}

export function Badge({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <span className={`badge ${className}`}>{children}</span>;
}

export function Field({
  label,
  hint,
  children,
  className = "",
}: {
  label: string;
  hint?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <label className={`block ${className}`}>
      <span className="label">{label}</span>
      {children}
      {hint ? <span className="note-font mt-1 block text-[0.8rem] text-pencil/80">{hint}</span> : null}
    </label>
  );
}

export function StickyNote({
  children,
  tone = "yellow",
  className = "",
}: {
  children: ReactNode;
  tone?: "yellow" | "green" | "orange" | "red";
  className?: string;
}) {
  const toneClass =
    tone === "green" ? "sticky-green" : tone === "orange" ? "sticky-orange" : tone === "red" ? "sticky-red" : "";
  return <div className={`sticky p-3 ${toneClass} ${className}`}>{children}</div>;
}

export function Spinner({ label }: { label?: string }) {
  return (
    <span className="inline-flex items-center gap-2 text-pencil">
      <svg width="18" height="18" viewBox="0 0 24 24" className="animate-spin" aria-hidden>
        <path d="M12 3a9 9 0 1 0 9 9" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
      </svg>
      {label ? <span className="note-font">{label}</span> : null}
    </span>
  );
}

export function EmptyState({
  title,
  children,
  icon,
  action,
}: {
  title: string;
  children?: ReactNode;
  icon?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="ruled flex flex-col items-center gap-2 rounded-md border border-dashed border-ink/25 px-4 py-8 text-center">
      <div className="text-inkblue/70">{icon ?? <IconBook size={34} />}</div>
      <p className="hand text-xl text-navy">{title}</p>
      {children ? <p className="max-w-md text-sm text-pencil">{children}</p> : null}
      {action ? <div className="mt-1">{action}</div> : null}
    </div>
  );
}

export function Modal({
  open,
  title,
  onClose,
  children,
  footer,
  wide = false,
}: {
  open: boolean;
  title: ReactNode;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
    };
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[80] flex items-start justify-center overflow-y-auto bg-ink/35 p-3 sm:items-center">
      <div
        className={`rise paper my-auto w-full ${wide ? "max-w-3xl" : "max-w-lg"} p-4 sm:p-5`}
        role="dialog"
        aria-modal="true"
      >
        <div className="mb-3 flex items-start justify-between gap-3">
          <h3 className="hand text-2xl text-navy">{title}</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-full border border-ink/30 px-2 py-0.5 text-pencil hover:bg-white/70"
          >
            ✕
          </button>
        </div>
        <div className="max-h-[70vh] overflow-y-auto pr-1 scroll-thin">{children}</div>
        {footer ? <div className="mt-4 flex flex-wrap justify-end gap-2">{footer}</div> : null}
      </div>
    </div>
  );
}

/* ------------------------------------ icons ----------------------------------- */

function Ico({
  children,
  size = 18,
  className = "",
}: {
  children: ReactNode;
  size?: number;
  className?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden
    >
      {children}
    </svg>
  );
}

export const IconGrid = (p: { size?: number; className?: string }) => (
  <Ico {...p}>
    <path d="M4 5.5c3-.6 5.5-.6 8 .5v13c-2.5-1-5-1-8-.5z" />
    <path d="M12 6c2.5-1.1 5-1.1 8-.5v13c-3-.5-5.5-.5-8 .5" />
  </Ico>
);
export const IconCalendar = (p: { size?: number; className?: string }) => (
  <Ico {...p}>
    <rect x="3.5" y="5" width="17" height="15" rx="2.5" />
    <path d="M3.5 9.5h17M8 3.5v3M16 3.5v3" />
  </Ico>
);
export const IconBook = (p: { size?: number; className?: string }) => (
  <Ico {...p}>
    <path d="M5 4.5h9a3 3 0 0 1 3 3v12H8a3 3 0 0 1-3-3z" />
    <path d="M8 15.5h9M8 8h6" />
  </Ico>
);
export const IconClipboard = (p: { size?: number; className?: string }) => (
  <Ico {...p}>
    <rect x="5" y="4.5" width="14" height="16" rx="2" />
    <path d="M9 4.5V3.5h6v1M8.5 10h7M8.5 14h4.5" />
  </Ico>
);
export const IconScroll = (p: { size?: number; className?: string }) => (
  <Ico {...p}>
    <path d="M6 4.5h12v13a2.5 2.5 0 0 1-2.5 2.5H8a2 2 0 0 1-2-2z" />
    <path d="M9 8h6M9 11.5h6M9 15h3.5" />
  </Ico>
);
export const IconGlobe = (p: { size?: number; className?: string }) => (
  <Ico {...p}>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M3.8 9.5h16.4M3.8 14.5h16.4M12 3.5c2.4 2.4 3.5 5.3 3.5 8.5s-1.1 6.1-3.5 8.5c-2.4-2.4-3.5-5.3-3.5-8.5S9.6 5.9 12 3.5z" />
  </Ico>
);
export const IconChat = (p: { size?: number; className?: string }) => (
  <Ico {...p}>
    <path d="M4 6.5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H9l-4 3.5v-3.5a2 2 0 0 1-1-1.6z" />
    <path d="M8.5 9h7M8.5 12.5h4" />
  </Ico>
);
export const IconBell = (p: { size?: number; className?: string }) => (
  <Ico {...p}>
    <path d="M7 10a5 5 0 0 1 10 0c0 4 1.2 5 1.8 5.6.4.4.1 1.2-.5 1.2H5.7c-.6 0-.9-.8-.5-1.2C5.8 15 7 14 7 10z" />
    <path d="M10 19.2a2.2 2.2 0 0 0 4 0" />
  </Ico>
);
export const IconUser = (p: { size?: number; className?: string }) => (
  <Ico {...p}>
    <circle cx="12" cy="8.5" r="3.6" />
    <path d="M4.8 20c.9-3.6 3.6-5.4 7.2-5.4S18.3 16.4 19.2 20" />
  </Ico>
);
export const IconPlus = (p: { size?: number; className?: string }) => (
  <Ico {...p}>
    <path d="M12 5v14M5 12h14" />
  </Ico>
);
export const IconUpload = (p: { size?: number; className?: string }) => (
  <Ico {...p}>
    <path d="M12 16.5V4.5M7.5 9 12 4.5 16.5 9" />
    <path d="M4.5 15.5v3a1.5 1.5 0 0 0 1.5 1.5h12a1.5 1.5 0 0 0 1.5-1.5v-3" />
  </Ico>
);
export const IconDownload = (p: { size?: number; className?: string }) => (
  <Ico {...p}>
    <path d="M12 4.5v12M7.5 12 12 16.5 16.5 12" />
    <path d="M4.5 19.5h15" />
  </Ico>
);
export const IconEye = (p: { size?: number; className?: string }) => (
  <Ico {...p}>
    <path d="M2.8 12S6 6.5 12 6.5 21.2 12 21.2 12 18 17.5 12 17.5 2.8 12 2.8 12z" />
    <circle cx="12" cy="12" r="2.6" />
  </Ico>
);
export const IconLock = (p: { size?: number; className?: string }) => (
  <Ico {...p}>
    <rect x="5" y="10.5" width="14" height="9" rx="2" />
    <path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5M12 14v2.5" />
  </Ico>
);
export const IconTrash = (p: { size?: number; className?: string }) => (
  <Ico {...p}>
    <path d="M4.5 7h15M9.5 4.5h5M6.5 7l.8 12.2a1.5 1.5 0 0 0 1.5 1.3h6.4a1.5 1.5 0 0 0 1.5-1.3L17.5 7" />
    <path d="M10.5 11v6M13.5 11v6" />
  </Ico>
);
export const IconPencil = (p: { size?: number; className?: string }) => (
  <Ico {...p}>
    <path d="M4.5 19.5l1-4 10-10 3 3-10 10z" />
    <path d="M14.5 6.5l3 3M8 15.5l-2 .5.5-2" />
  </Ico>
);
export const IconChevronLeft = (p: { size?: number; className?: string }) => (
  <Ico {...p}>
    <path d="M14.5 5.5 8 12l6.5 6.5" />
  </Ico>
);
export const IconChevronRight = (p: { size?: number; className?: string }) => (
  <Ico {...p}>
    <path d="M9.5 5.5 16 12l-6.5 6.5" />
  </Ico>
);
export const IconSearch = (p: { size?: number; className?: string }) => (
  <Ico {...p}>
    <circle cx="10.8" cy="10.8" r="6.2" />
    <path d="M15.4 15.4 20 20" />
  </Ico>
);
export const IconLogout = (p: { size?: number; className?: string }) => (
  <Ico {...p}>
    <path d="M14 5.5H7.5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2H14" />
    <path d="M12.5 12h8M17.5 8.5 21 12l-3.5 3.5" />
  </Ico>
);
export const IconMenu = (p: { size?: number; className?: string }) => (
  <Ico {...p}>
    <path d="M4 7h16M4 12h16M4 17h11" />
  </Ico>
);
export const IconX = (p: { size?: number; className?: string }) => (
  <Ico {...p}>
    <path d="M6 6l12 12M18 6 6 18" />
  </Ico>
);
export const IconCheck = (p: { size?: number; className?: string }) => (
  <Ico {...p}>
    <path d="M4.5 12.5 9.5 18 20 6.5" />
  </Ico>
);
export const IconClock = (p: { size?: number; className?: string }) => (
  <Ico {...p}>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M12 7.5V12l3.2 2" />
  </Ico>
);
export const IconPaperclip = (p: { size?: number; className?: string }) => (
  <Ico {...p}>
    <path d="M17.5 10.5 11 17a4 4 0 0 1-5.7-5.7l7-7a2.8 2.8 0 0 1 4 4l-7 7a1.5 1.5 0 0 1-2.1-2.1l6.4-6.4" />
  </Ico>
);
export const IconSparkle = (p: { size?: number; className?: string }) => (
  <Ico {...p}>
    <path d="M12 3.5 13.6 9 19 10.6 13.6 12.2 12 17.7 10.4 12.2 5 10.6 10.4 9z" />
    <path d="M18 16.5l.7 2 2 .7-2 .7-.7 2-.7-2-2-.7 2-.7z" />
  </Ico>
);
export const IconArrowRight = (p: { size?: number; className?: string }) => (
  <Ico {...p}>
    <path d="M4.5 12h15M14 6.5 19.5 12 14 17.5" />
  </Ico>
);
export const IconFolder = (p: { size?: number; className?: string }) => (
  <Ico {...p}>
    <path d="M3.8 7.5a1.8 1.8 0 0 1 1.8-1.8h3.6l1.8 2.2h7.4a1.8 1.8 0 0 1 1.8 1.8v8.5a1.8 1.8 0 0 1-1.8 1.8H5.6a1.8 1.8 0 0 1-1.8-1.8z" />
    <path d="M3.8 10.5h16.4" />
  </Ico>
);
export const IconStar = (p: { size?: number; className?: string }) => (
  <Ico {...p}>
    <path d="m12 4 2.3 4.8 5.2.7-3.8 3.7.9 5.2-4.6-2.5-4.6 2.5.9-5.2L4.5 9.5l5.2-.7z" />
  </Ico>
);

/* -------------------------------- decorations -------------------------------- */

export function DoodleBooks({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 120 70" className={className} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden>
      <path d="M8 57c18-4 34-4 52 0V22c-18-4-34-4-52 0z" />
      <path d="M60 57c18-4 34-4 52 0V22c-18-4-34-4-52 0z" />
      <path d="M60 22v35M18 30h30M18 38h26M18 46h32M72 30h30M72 38h26M72 46h32" opacity=".65" />
      <path d="M14 62h94" />
    </svg>
  );
}

export function DoodlePencil({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 80 80" className={className} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M16 62l6-16 30-30 10 10-30 30z" />
      <path d="M52 16l10 10M22 46l10 10M16 62l10-3" />
      <path d="M63 24c4 3 7 8 6 13" opacity=".5" />
    </svg>
  );
}

export function DoodleClip({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 60 90" className={className} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden>
      <path d="M34 16v48a10 10 0 0 1-20 0V24a6.5 6.5 0 0 1 13 0v38a3 3 0 0 1-6 0V28" />
    </svg>
  );
}

export function DoodleRuler({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 140 40" className={className} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden>
      <rect x="4" y="8" width="132" height="24" rx="2.5" />
      <path d="M18 8v9M32 8v6M46 8v9M60 8v6M74 8v9M88 8v6M102 8v9M116 8v6" opacity=".7" />
    </svg>
  );
}
