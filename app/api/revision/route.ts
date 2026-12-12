import { NextResponse } from "next/server";
import { first, nowISO, run } from "@/lib/db";
import { listRevisionPlans } from "@/lib/queries";
import { createRevisionPlan } from "@/lib/syllabus";
import { todayKey } from "@/lib/dates";
import { handleApiError, jsonError, readJSON, requireApiUser, unauthorized } from "@/lib/api";

export async function GET() {
  try {
    const user = await requireApiUser();
    if (!user) return unauthorized();
    return NextResponse.json({ plans: await listRevisionPlans(user.id) });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: Request) {
  try {
    const user = await requireApiUser();
    if (!user) return unauthorized();
    const body = await readJSON<{ examId?: string; dailyMinutes?: number; startDate?: string }>(req);
    if (!body.examId) return jsonError("Choose an examination for the timetable.");
    const startDate = body.startDate && /^\d{4}-\d{2}-\d{2}$/.test(body.startDate) ? body.startDate : todayKey();
    const result = await createRevisionPlan({
      userId: user.id,
      examId: body.examId,
      dailyMinutes: Number(body.dailyMinutes ?? 60),
      startDate,
    });
    return NextResponse.json({ ok: true, ...result, plans: await listRevisionPlans(user.id) });
  } catch (err) {
    if (err instanceof Error) return jsonError(err.message, 400);
    return handleApiError(err);
  }
}

export async function PATCH(req: Request) {
  try {
    const user = await requireApiUser();
    if (!user) return unauthorized();
    const body = await readJSON<Record<string, unknown>>(req);
    const taskId = String(body.taskId ?? "");
    if (!taskId) return jsonError("Task id is required.");
    const task = await first<{ id: string }>(
      `SELECT id FROM revision_tasks WHERE id = ? AND user_id = ?`,
      [taskId, user.id],
    );
    if (!task) return jsonError("Revision task not found.", 404);
    const sets: string[] = [];
    const params: unknown[] = [];
    if (body.status !== undefined) {
      sets.push("status = ?");
      params.push(body.status === "done" ? "done" : "pending");
    }
    if (body.scheduledDate !== undefined) {
      const date = String(body.scheduledDate).slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return jsonError("Pick a valid date.");
      sets.push("scheduled_date = ?");
      params.push(date);
    }
    if (body.minutes !== undefined) {
      sets.push("minutes = ?");
      params.push(Math.max(10, Math.min(600, Number(body.minutes) || 60)));
    }
    if (!sets.length) return jsonError("Nothing to update.");
    params.push(taskId, user.id);
    await run(`UPDATE revision_tasks SET ${sets.join(", ")} WHERE id = ? AND user_id = ?`, params);
    return NextResponse.json({ ok: true, plans: await listRevisionPlans(user.id) });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(req: Request) {
  try {
    const user = await requireApiUser();
    if (!user) return unauthorized();
    const url = new URL(req.url);
    const planId = url.searchParams.get("planId");
    const taskId = url.searchParams.get("taskId");
    if (taskId) {
      await run(`DELETE FROM revision_tasks WHERE id = ? AND user_id = ?`, [taskId, user.id]);
    } else if (planId) {
      const plan = await first<{ id: string }>(
        `SELECT id FROM revision_plans WHERE id = ? AND user_id = ?`,
        [planId, user.id],
      );
      if (!plan) return jsonError("Plan not found.", 404);
      await run(`DELETE FROM revision_tasks WHERE plan_id = ? AND user_id = ?`, [planId, user.id]);
      await run(`DELETE FROM revision_plans WHERE id = ? AND user_id = ?`, [planId, user.id]);
    } else {
      return jsonError("A plan or task id is required.");
    }
    return NextResponse.json({ ok: true, plans: await listRevisionPlans(user.id) });
  } catch (err) {
    return handleApiError(err);
  }
}
