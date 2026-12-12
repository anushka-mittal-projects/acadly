import type { D1Database } from "./env";

/**
 * Schema is created lazily and idempotently on first database access.
 * Every table is scoped by user_id / owner_id and all reads and writes are
 * filtered by the authenticated session user in lib/queries.ts + API routes.
 */
const STATEMENTS: string[] = [
  `CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT,
    google_sub TEXT,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS profiles (
    user_id TEXT PRIMARY KEY,
    full_name TEXT NOT NULL DEFAULT '',
    roll_number TEXT NOT NULL DEFAULT '',
    course TEXT NOT NULL DEFAULT '',
    college_name TEXT NOT NULL DEFAULT '',
    current_year TEXT NOT NULL DEFAULT '',
    current_semester TEXT NOT NULL DEFAULT '',
    onboarded_at TEXT,
    notify_chat INTEGER NOT NULL DEFAULT 1,
    notify_browser INTEGER NOT NULL DEFAULT 1,
    notify_assignments INTEGER NOT NULL DEFAULT 1,
    notify_exams INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    token_hash TEXT NOT NULL UNIQUE,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_sessions_token ON sessions(token_hash)`,
  `CREATE TABLE IF NOT EXISTS password_resets (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    token_hash TEXT NOT NULL UNIQUE,
    expires_at TEXT NOT NULL,
    used_at TEXT,
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_resets_user ON password_resets(user_id, created_at)`,
  `CREATE TABLE IF NOT EXISTS subjects (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    name TEXT NOT NULL,
    created_at TEXT NOT NULL,
    UNIQUE(user_id, name)
  )`,
  `CREATE TABLE IF NOT EXISTS academic_calendars (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    file_key TEXT NOT NULL,
    file_name TEXT NOT NULL,
    extracted_events TEXT NOT NULL DEFAULT '[]',
    uploaded_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS calendar_events (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    title TEXT NOT NULL,
    event_type TEXT NOT NULL,
    event_date TEXT NOT NULL,
    end_date TEXT,
    description TEXT,
    source TEXT NOT NULL DEFAULT 'manual',
    uncertain INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_events_user_date ON calendar_events(user_id, event_date)`,
  `CREATE TABLE IF NOT EXISTS notes (
    id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL,
    subject_id TEXT,
    title TEXT NOT NULL,
    chapter_name TEXT,
    chapter_number TEXT,
    file_key TEXT NOT NULL,
    file_name TEXT NOT NULL,
    file_size INTEGER NOT NULL DEFAULT 0,
    mime TEXT NOT NULL DEFAULT 'application/pdf',
    doc_type TEXT NOT NULL DEFAULT 'notes',
    visibility TEXT NOT NULL DEFAULT 'private',
    status TEXT NOT NULL DEFAULT 'ready',
    source_name TEXT,
    extracted_text TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_notes_owner ON notes(owner_id, created_at)`,
  `CREATE INDEX IF NOT EXISTS idx_notes_public ON notes(visibility, doc_type, status)`,
  `CREATE TABLE IF NOT EXISTS assignments (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    subject_id TEXT,
    title TEXT NOT NULL,
    description TEXT,
    file_key TEXT,
    file_name TEXT,
    deadline TEXT NOT NULL,
    deadline_date TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_assign_user ON assignments(user_id, deadline_date)`,
  `CREATE TABLE IF NOT EXISTS examinations (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    exam_name TEXT NOT NULL,
    exam_type TEXT NOT NULL,
    exam_date TEXT,
    syllabus_file_key TEXT,
    syllabus_file_name TEXT,
    syllabus_note_id TEXT,
    calendar_event_id TEXT,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS exam_syllabus_items (
    id TEXT PRIMARY KEY,
    examination_id TEXT NOT NULL,
    subject_id TEXT,
    subject_label TEXT NOT NULL,
    chapter_name TEXT NOT NULL,
    chapter_number TEXT,
    linked_note_id TEXT,
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_syllabus_exam ON exam_syllabus_items(examination_id)`,
  `CREATE TABLE IF NOT EXISTS revision_plans (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    examination_id TEXT NOT NULL,
    daily_minutes INTEGER NOT NULL DEFAULT 60,
    start_date TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS revision_tasks (
    id TEXT PRIMARY KEY,
    plan_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    subject_id TEXT,
    subject_label TEXT NOT NULL,
    chapter_name TEXT NOT NULL,
    scheduled_date TEXT NOT NULL,
    minutes INTEGER NOT NULL DEFAULT 60,
    status TEXT NOT NULL DEFAULT 'pending',
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_rev_tasks_plan ON revision_tasks(plan_id, scheduled_date)`,
  `CREATE TABLE IF NOT EXISTS chat_messages (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    role TEXT NOT NULL,
    content TEXT NOT NULL,
    kind TEXT NOT NULL DEFAULT 'text',
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_chat_user ON chat_messages(user_id, created_at)`,
  `CREATE TABLE IF NOT EXISTS notifications (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    notification_type TEXT NOT NULL,
    related_record_id TEXT,
    link TEXT,
    is_read INTEGER NOT NULL DEFAULT 0,
    dedupe_key TEXT NOT NULL UNIQUE,
    scheduled_at TEXT,
    sent_at TEXT,
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_notif_user ON notifications(user_id, created_at)`,
];

export async function ensureSchema(database: D1Database): Promise<void> {
  for (const sql of STATEMENTS) {
    await database.prepare(sql).run();
  }
}
