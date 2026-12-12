function segment(input: string): string {
  return input
    .replace(/[^\w\s.-]+/g, "")
    .trim()
    .replace(/[\s.-]+/g, "_")
    .replace(/_+/g, "_")
    .slice(0, 46);
}

export function noteFileName(subject: string, chapterNumber: string, chapterName: string): string {
  const subj = segment(subject || "General");
  const num = chapterNumber.replace(/[^0-9]/g, "");
  if (num) {
    return `${subj}_Unit_${num.padStart(2, "0")}_Notes.pdf`;
  }
  const chapter = segment(chapterName || "Notes").replace(/_/g, "") || "Notes";
  return `${subj}_${chapter}_Notes.pdf`;
}

export function assignmentFileName(subject: string, title: string): string {
  const subj = segment(subject || "General");
  const t = segment(title || "Assignment");
  return `${subj}_${t}.pdf`;
}

export function syllabusFileName(examName: string): string {
  return `${segment(examName || "Exam").replace(/_+/g, "_")}_Syllabus.pdf`;
}

export function humanTitle(subject: string, chapterNumber: string, chapterName: string): string {
  const parts = [subject, chapterNumber ? `Unit ${chapterNumber}` : "", chapterName]
    .filter(Boolean)
    .join(" · ");
  return parts || "Untitled notes";
}

export function chapterLabel(chapterNumber: string | null, chapterName: string): string {
  const num = (chapterNumber ?? "").trim();
  if (num && chapterName) return `Unit ${num} — ${chapterName}`;
  if (num) return `Unit ${num}`;
  return chapterName;
}
