// Local-date helpers. Dates are stored as plain YYYY-MM-DD (calendar days) while
// assignment deadlines are stored as offset-aware ISO datetimes plus their local
// day string, so calendar grouping always matches what the student typed.

export function pad(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

export function dayKey(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function todayKey(): string {
  return dayKey(new Date());
}

export function parseDay(day: string): Date {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 12, 0, 0, 0);
}

export function addDays(day: string, amount: number): string {
  const d = parseDay(day);
  d.setDate(d.getDate() + amount);
  return dayKey(d);
}

export function diffDays(from: string, to: string): number {
  const a = parseDay(from).getTime();
  const b = parseDay(to).getTime();
  return Math.round((b - a) / 86400000);
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

export function weekdayShort(day: string): string {
  return WEEKDAYS[parseDay(day).getDay()];
}

export function monthName(monthIndex: number): string {
  return MONTHS[((monthIndex % 12) + 12) % 12];
}

export function formatDay(day: string): string {
  if (!day) return "";
  const d = parseDay(day);
  return `${WEEKDAYS[d.getDay()]}, ${MONTHS[d.getMonth()].slice(0, 3)} ${d.getDate()}`;
}

export function formatDayLong(day: string): string {
  if (!day) return "";
  const d = parseDay(day);
  return `${MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;
}

export function formatDeadline(iso: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function formatTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}

export function daysUntilDay(target: string, fromDay = todayKey()): number {
  return diffDays(fromDay, target);
}

export function relativeDay(target: string, fromDay = todayKey()): string {
  const n = diffDays(fromDay, target);
  if (n === 0) return "today";
  if (n === 1) return "tomorrow";
  if (n === -1) return "yesterday";
  if (n > 1) return `in ${n} days`;
  return `${Math.abs(n)} days ago`;
}

export type MonthCell = { day: string; inMonth: boolean };

/** 6x7 grid of calendar days starting on Monday. */
export function monthGrid(year: number, monthIndex: number): MonthCell[][] {
  const first = new Date(year, monthIndex, 1, 12);
  const offset = (first.getDay() + 6) % 7; // Monday-first
  const start = new Date(year, monthIndex, 1 - offset, 12);
  const weeks: MonthCell[][] = [];
  for (let w = 0; w < 6; w++) {
    const row: MonthCell[] = [];
    for (let d = 0; d < 7; d++) {
      const cur = new Date(start);
      cur.setDate(start.getDate() + w * 7 + d);
      row.push({ day: dayKey(cur), inMonth: cur.getMonth() === monthIndex });
    }
    weeks.push(row);
  }
  return weeks;
}

export function monthRange(year: number, monthIndex: number): { from: string; to: string } {
  const from = dayKey(new Date(year, monthIndex, 1, 12));
  const to = dayKey(new Date(year, monthIndex + 1, 0, 12));
  return { from, to };
}

/** Builds an offset-aware ISO datetime from a local date + time + the browser's offset. */
export function isoFromLocal(date: string, time: string, offsetMinutes: number): string {
  const safeTime = /^\d{2}:\d{2}$/.test(time) ? time : "23:59";
  const sign = offsetMinutes > 0 ? "+" : "-";
  const abs = Math.abs(offsetMinutes);
  const offset = `${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`;
  return `${date}T${safeTime}:00${offset}`;
}

export function normalizeOffset(minutes: number): number {
  // JS getTimezoneOffset() is positive west of UTC; accept either convention
  // from the client and keep it within a valid range.
  const value = Math.abs(minutes) > 900 ? 0 : minutes;
  return -value;
}

export function localDayFromISO(iso: string, offsetMinutes: number): string {
  const ms = new Date(iso).getTime();
  if (Number.isNaN(ms)) return iso.slice(0, 10);
  const shifted = new Date(ms - offsetMinutes * 60000);
  return `${shifted.getUTCFullYear()}-${pad(shifted.getUTCMonth() + 1)}-${pad(shifted.getUTCDate())}`;
}

export function isExamType(t: string): boolean {
  return t === "in_sem_exam" || t === "end_sem_exam";
}

export function describeEventType(t: string): string {
  switch (t) {
    case "in_sem_exam":
      return "In-semester exam";
    case "end_sem_exam":
      return "End-semester exam";
    case "holiday":
      return "Holiday";
    case "academic_event":
      return "Academic event";
    default:
      return "Event";
  }
}
