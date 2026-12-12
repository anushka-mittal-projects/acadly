// Shared domain types for ACADLY.

export type Profile = {
  userId: string;
  fullName: string;
  rollNumber: string;
  course: string;
  collegeName: string;
  currentYear: string;
  currentSemester: string;
  onboardedAt: string | null;
  notifyChat: boolean;
  notifyBrowser: boolean;
  notifyAssignments: boolean;
  notifyExams: boolean;
};

export type SessionUser = {
  id: string;
  email: string;
  profile: Profile;
};

export type Subject = { id: string; name: string; noteCount?: number };

export type Visibility = "private" | "public";
export type DocType = "notes" | "assignment" | "syllabus" | "calendar" | "other";

export type NoteDoc = {
  id: string;
  ownerId: string;
  subjectId: string | null;
  subjectName: string | null;
  title: string;
  chapterName: string | null;
  chapterNumber: string | null;
  fileName: string;
  fileSize: number;
  mime: string;
  docType: DocType;
  visibility: Visibility;
  status: "staged" | "ready";
  createdAt: string;
  updatedAt: string;
};

export type PublicNote = NoteDoc & {
  uploaderName: string;
  uploaderCourse: string;
  uploaderCollege: string;
};

export type AssignmentStatus = "pending" | "done";

export type Assignment = {
  id: string;
  subjectId: string | null;
  subjectName: string | null;
  title: string;
  description: string | null;
  fileKey: string | null;
  fileName: string | null;
  fileNoteId: string | null;
  deadline: string; // ISO datetime with offset
  deadlineDate: string; // YYYY-MM-DD in the student's local time
  status: AssignmentStatus;
  createdAt: string;
  updatedAt: string;
};

export type EventType =
  | "in_sem_exam"
  | "end_sem_exam"
  | "holiday"
  | "academic_event"
  | "other";

export type CalendarEvent = {
  id: string;
  title: string;
  eventType: EventType;
  eventDate: string;
  endDate: string | null;
  description: string | null;
  source: "manual" | "academic_calendar" | "exam";
  uncertain: boolean;
  createdAt: string;
};

export type SyllabusItem = {
  id: string;
  examinationId: string;
  subjectId: string | null;
  subjectLabel: string;
  chapterName: string;
  chapterNumber: string | null;
  linkedNoteId: string | null;
  linkedNoteTitle?: string | null;
  linkedNoteFileKey?: string | null;
};

export type Examination = {
  id: string;
  examName: string;
  examType: EventType;
  examDate: string | null;
  syllabusNoteId: string | null;
  syllabusFileName: string | null;
  items: SyllabusItem[];
};

export type RevisionTask = {
  id: string;
  planId: string;
  subjectLabel: string;
  chapterName: string;
  scheduledDate: string;
  minutes: number;
  status: "pending" | "done";
};

export type RevisionPlan = {
  id: string;
  examinationId: string;
  examName: string;
  examDate: string | null;
  dailyMinutes: number;
  startDate: string;
  tasks: RevisionTask[];
};

export type NotificationRecord = {
  id: string;
  title: string;
  message: string;
  notificationType: string;
  relatedRecordId: string | null;
  link: string | null;
  isRead: boolean;
  createdAt: string;
};

export type ChatMessageRecord = {
  id: string;
  role: "user" | "assistant";
  content: string;
  kind: "text" | "action" | "reminder";
  createdAt: string;
};

export type CalendarMonthData = {
  assignments: Assignment[];
  events: CalendarEvent[];
};
