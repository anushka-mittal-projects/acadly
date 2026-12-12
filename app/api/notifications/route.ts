import { NextResponse } from "next/server";
import { all, first, nowISO, run } from "@/lib/db";
import { ensureReminders } from "@/lib/reminders";
import { handleApiError, readJSON, requireApiUser, unauthorized } from "@/lib/api";

function mapNotification(row: Record<string, unknown>) {
  return {
    id: String(row.id),
    title: String(row.title),
    message: String(row.message),
    notificationType: String(row.notification_type),
    relatedRecordId: (row.related_record_id as string | null) ?? null,
    link: (row.link as string | null) ?? null,
    isRead: Number(row.is_read ?? 0) === 1,
    createdAt: String(row.created_at),
  };
}

export async function GET() {
  try {
    const user = await requireApiUser();
    if (!user) return unauthorized();
    const rows = await all<Record<string, unknown>>(
      `SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 40`,
      [user.id],
    );
    const unread = await first<{ c: number }>(
      `SELECT COUNT(*) AS c FROM notifications WHERE user_id = ? AND is_read = 0`,
      [user.id],
    );
    return NextResponse.json({
      notifications: rows.map(mapNotification),
      unreadCount: Number(unread?.c ?? 0),
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: Request) {
  try {
    const user = await requireApiUser();
    if (!user) return unauthorized();
    const body = await readJSON<{ action?: string; ids?: string[] }>(req);
    const action = String(body.action ?? "");

    if (action === "sync") {
      const created = await ensureReminders(user.id, user.profile);
      return NextResponse.json({ ok: true, created });
    }

    if (action === "markRead" || action === "markAllRead") {
      if (action === "markAllRead" || !Array.isArray(body.ids) || !body.ids.length) {
        await run(`UPDATE notifications SET is_read = 1 WHERE user_id = ?`, [user.id]);
      } else {
        for (const id of body.ids.slice(0, 50)) {
          await run(`UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?`, [id, user.id]);
        }
      }
      const unread = await first<{ c: number }>(
        `SELECT COUNT(*) AS c FROM notifications WHERE user_id = ? AND is_read = 0`,
        [user.id],
      );
      return NextResponse.json({ ok: true, unreadCount: Number(unread?.c ?? 0), updatedAt: nowISO() });
    }

    return NextResponse.json({ ok: false, error: "Unknown notification action." }, { status: 400 });
  } catch (err) {
    return handleApiError(err);
  }
}
