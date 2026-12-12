export type Urgency = "done" | "safe" | "soon" | "urgent" | "overdue";

/** Configurable urgency thresholds (hours before the deadline). */
export const URGENCY_THRESHOLDS = {
  urgentHours: 48,
  soonHours: 120,
};

export function urgencyOf(
  assignment: { status: string; deadline: string },
  now: number = Date.now(),
): Urgency {
  if (assignment.status === "done") return "done";
  const t = new Date(assignment.deadline).getTime();
  if (Number.isNaN(t)) return "safe";
  if (t < now) return "overdue";
  const hours = (t - now) / 3600000;
  if (hours <= URGENCY_THRESHOLDS.urgentHours) return "urgent";
  if (hours <= URGENCY_THRESHOLDS.soonHours) return "soon";
  return "safe";
}

export const URGENCY_LABEL: Record<Urgency, string> = {
  done: "Done",
  safe: "On track",
  soon: "Getting close",
  urgent: "Urgent",
  overdue: "Overdue",
};

/** Notebook-friendly surface classes for each urgency. */
export const URGENCY_STYLE: Record<Urgency, { chip: string; dot: string; bar: string }> = {
  done: { chip: "bg-done", dot: "bg-[#6d9a68]", bar: "border-l-[#6d9a68]" },
  safe: { chip: "bg-marker", dot: "bg-[#c9b95c]", bar: "border-l-[#c9b95c]" },
  soon: { chip: "bg-soon", dot: "bg-[#d08a3f]", bar: "border-l-[#d08a3f]" },
  urgent: { chip: "bg-late", dot: "bg-[#c4675c]", bar: "border-l-[#c4675c]" },
  overdue: { chip: "bg-late", dot: "bg-[#a63e35]", bar: "border-l-[#a63e35]" },
};
