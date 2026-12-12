import Link from "next/link";

export function BrandMark({ size = 34 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" fill="none" aria-hidden>
      <rect x="4" y="6" width="40" height="36" rx="6" fill="#fdfaf1" stroke="#1c2333" strokeWidth="2" />
      <path d="M9 13h30M9 20h30M9 27h30M9 34h21" stroke="#2d5b8e" strokeWidth="1.4" opacity="0.45" strokeLinecap="round" />
      <path d="M13 34.5c4-1.4 8-1.4 12 0" stroke="#1e3357" strokeWidth="2.2" strokeLinecap="round" />
      <path d="M31 12l4-4 4 4-4 4z" fill="#fbf0a8" stroke="#1c2333" strokeWidth="1.6" strokeLinejoin="round" />
    </svg>
  );
}

export function Brand({ href = "/dashboard", compact = false }: { href?: string; compact?: boolean }) {
  return (
    <Link href={href} className="group flex items-center gap-2">
      <BrandMark size={compact ? 28 : 34} />
      <span className="leading-none">
        <span className="hand block text-[1.55rem] font-semibold tracking-[0.06em] text-navy">ACADLY</span>
        {!compact ? (
          <span className="note-font block text-[0.66rem] uppercase tracking-[0.18em] text-pencil">
            your academic notebook
          </span>
        ) : null}
      </span>
    </Link>
  );
}
