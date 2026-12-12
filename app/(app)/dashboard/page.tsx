import Link from "next/link";
import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import {
  listAssignments,
  listEvents,
  listExams,
  listNotes,
  listSubjects,
  pendingAssignmentCount,
} from "@/lib/queries";
import { addDays, diffDays, formatDay, formatDeadline, todayKey } from "@/lib/dates";
import { URGENCY_LABEL, URGENCY_STYLE, urgencyOf } from "@/lib/urgency";
import { QuickActions } from "@/components/dashboard/QuickActions";
import {
  Badge,
  Card,
  DoodleClip,
  DoodlePencil,
  IconArrowRight,
  IconBook,
  IconCalendar,
  IconClipboard,
  IconScroll,
  SectionTitle,
} from "@/components/sketch";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const user = await currentUser();
  if (!user) redirect("/login");
  const today = todayKey();

  const [pendingCount, assignments, notes, exams, events, subjects] = await Promise.all([
    pendingAssignmentCount(user.id),
    listAssignments(user.id),
    listNotes(user.id, { docType: "notes" }),
    listExams(user.id),
    listEvents(user.id, today, addDays(today, 30)),
    listSubjects(user.id),
  ]);

  const pending = assignments.filter((a) => a.status === "pending");
  const upcoming = pending.slice(0, 4);
  const overdue = pending.filter((a) => urgencyOf(a) === "overdue").length;
  const nextExam = exams
    .filter((e) => e.examDate && e.examDate >= today)
    .sort((a, b) => (a.examDate ?? "").localeCompare(b.examDate ?? ""))[0];
  const nextExamDays = nextExam?.examDate ? diffDays(today, nextExam.examDate) : null;
  const upcomingEvents = events.filter((e) => e.eventDate >= today).slice(0, 4);
  const publicNotes = notes.filter((n) => n.visibility === "public").length;
  const firstName = user.profile.fullName.split(" ")[0] || "there";

  const cards = [
    {
      href: "/calendar",
      title: "Calendar",
      note: "Assignments, exams and holidays in three views.",
      stat: `${formatDay(today)}`,
      Icon: IconCalendar,
      tint: "bg-cream",
    },
    {
      href: "/exams",
      title: "Exam Details",
      note: nextExam
        ? `${nextExam.examName} · ${nextExam.items.length} chapters mapped`
        : "Upload syllabi and link your notes to each exam.",
      stat: nextExamDays !== null ? `${nextExamDays} day${nextExamDays === 1 ? "" : "s"} to exam` : "No exam dated",
      Icon: IconScroll,
      tint: "bg-soon/60",
    },
    {
      href: "/notes",
      title: "Notes",
      note: `${subjects.length} subject folder${subjects.length === 1 ? "" : "s"} · ${publicNotes} shared publicly`,
      stat: `${notes.length} note${notes.length === 1 ? "" : "s"}`,
      Icon: IconBook,
      tint: "bg-done/50",
    },
    {
      href: "/assignments",
      title: "Assignments",
      note: overdue ? `${overdue} overdue and still pending` : "Everything is on schedule.",
      stat: `${pendingCount} pending`,
      Icon: IconClipboard,
      tint: "bg-marker/70",
    },
  ];

  return (
    <div className="space-y-3">
      <div className="grid gap-3 lg:grid-cols-[1fr_19rem]">
        <div className="space-y-3">
          <Card className="relative overflow-hidden p-3 sm:p-4">
            <div className="tape-strip -top-1 left-1/2 -translate-x-1/2" aria-hidden />
            <div className="flex flex-wrap items-start justify-between gap-3 pt-1">
              <div>
                <p className="note-font text-[0.78rem] uppercase tracking-[0.16em] text-pencil">
                  {new Date().toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
                </p>
                <h1 className="hand mt-0.5 text-[2.3rem] leading-none text-navy">Hello, {firstName}.</h1>
                <p className="mt-1 max-w-lg text-[0.9rem] leading-relaxed text-pencil">
                  {pendingCount > 0
                    ? `${pendingCount} assignment${pendingCount === 1 ? "" : "s"} still need you${overdue ? `, and ${overdue} ${overdue === 1 ? "is" : "are"} overdue` : ""}. Everything is filed in one place.`
                    : "Your assignment list is clear. A good moment to file new notes."}
                </p>
              </div>
              <div className="hidden text-inkblue/60 sm:block">
                <DoodleClip className="h-16 w-10" />
              </div>
            </div>
            <div className="divider-dashed my-3" />
            <QuickActions />
          </Card>

          <div className="grid gap-3 sm:grid-cols-2">
            {cards.map(({ href, title, note, stat, Icon, tint }) => (
              <Link
                key={href}
                href={href}
                className="paper group relative block p-3 transition hover:-translate-y-0.5 hover:shadow-[5px_6px_0_rgba(28,35,51,0.1)]"
              >
                <div className="flex items-start justify-between gap-2">
                  <span className={`rounded-[10px_4px_10px_4px] border border-ink/45 p-1.5 ${tint}`}>
                    <Icon size={21} />
                  </span>
                  <IconArrowRight size={16} className="text-pencil/60 transition group-hover:translate-x-0.5 group-hover:text-ink" />
                </div>
                <h2 className="hand mt-2 text-[1.7rem] leading-none text-navy">{title}</h2>
                <p className="mt-1 text-[0.82rem] leading-snug text-pencil">{note}</p>
                <p className="note-font mt-1.5 text-[0.8rem] text-ink/80">{stat}</p>
              </Link>
            ))}
          </div>
        </div>

        <div className="space-y-3">
          <div className="sticky p-3">
            <p className="note-font text-[0.72rem] uppercase tracking-[0.16em] text-ink/60">Assignments due</p>
            <p className="hand text-[3.2rem] leading-none text-ink">{String(pendingCount).padStart(2, "0")}</p>
            <p className="text-[0.82rem] leading-snug text-ink/75">
              Pending, including overdue ones. Marked done assignments never count.
            </p>
            <Link href="/assignments" className="note-font mt-1.5 inline-flex items-center gap-1 text-[0.82rem] text-inkblue underline decoration-dotted">
              Open assignments <IconArrowRight size={13} />
            </Link>
          </div>

          <Card className="p-3" soft>
            <h3 className="hand text-[1.35rem] leading-none text-navy">Due soon</h3>
            <div className="mt-2 space-y-1.5">
              {upcoming.length === 0 ? (
                <p className="note-font text-[0.84rem] text-pencil">Nothing pending. Enjoy the white space.</p>
              ) : null}
              {upcoming.map((a) => {
                const urgency = urgencyOf(a);
                return (
                  <div key={a.id} className={`rounded border border-ink/20 border-l-4 bg-white/60 px-2 py-1 ${URGENCY_STYLE[urgency].bar}`}>
                    <p className="note-font truncate text-[0.88rem] leading-tight text-ink">{a.title}</p>
                    <p className="truncate text-[0.72rem] text-pencil">
                      {a.subjectName ?? "No subject"} · {formatDeadline(a.deadline)}
                    </p>
                    <span className={`mt-0.5 inline-block rounded px-1 text-[0.66rem] ${URGENCY_STYLE[urgency].chip}`}>
                      {URGENCY_LABEL[urgency]}
                    </span>
                  </div>
                );
              })}
            </div>
          </Card>

          <Card className="p-3" soft>
            <h3 className="hand text-[1.35rem] leading-none text-navy">Next on the calendar</h3>
            <div className="mt-2 space-y-1">
              {upcomingEvents.length === 0 ? (
                <p className="note-font text-[0.84rem] text-pencil">No academic dates yet — add them from the calendar.</p>
              ) : null}
              {upcomingEvents.map((e) => (
                <div key={e.id} className="flex items-baseline justify-between gap-2 text-[0.8rem]">
                  <span className="min-w-0 truncate text-ink">{e.title}</span>
                  <span className="note-font shrink-0 text-[0.72rem] text-pencil">{formatDay(e.eventDate)}</span>
                </div>
              ))}
            </div>
            <Link href="/calendar" className="note-font mt-1.5 inline-flex items-center gap-1 text-[0.8rem] text-inkblue underline decoration-dotted">
              Open calendar <IconArrowRight size={12} />
            </Link>
          </Card>

          <div className="hidden items-end justify-center text-inkblue/50 lg:flex">
            <DoodlePencil className="h-12 w-12 rotate-12" />
          </div>
        </div>
      </div>

      <SectionTitle title="Recently filed" note="The last few documents that landed in your notebook." />
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {notes.slice(0, 3).map((note) => (
          <Card key={note.id} className="p-2.5" soft>
            <div className="flex items-start justify-between gap-1">
              <p className="note-font truncate text-[0.92rem] text-ink">{note.title}</p>
              <Badge className={note.visibility === "public" ? "bg-done" : "bg-cream"}>{note.visibility}</Badge>
            </div>
            <p className="truncate text-[0.74rem] text-pencil">{note.fileName}</p>
            <div className="mt-1 flex gap-1.5">
              <a className="btn btn-sm" href={`/api/notes/file?id=${note.id}`} target="_blank" rel="noreferrer">
                Open
              </a>
              <Link href="/notes" className="btn btn-sm btn-ghost">
                Folder
              </Link>
            </div>
          </Card>
        ))}
        {notes.length === 0 ? (
          <Card className="p-3 sm:col-span-2 lg:col-span-3" soft>
            <p className="note-font text-[0.9rem] text-pencil">
              No notes yet. Upload one from{" "}
              <Link href="/notes" className="text-inkblue underline decoration-dotted">
                Notes
              </Link>{" "}
              or ask the assistant to file it for you.
            </p>
          </Card>
        ) : null}
      </div>
    </div>
  );
}
