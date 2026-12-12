import { NextResponse } from "next/server";
import { all, first, newId, nowISO, run } from "@/lib/db";
import { getAssignment, listAssignments, mapAssignment, resolveSubject } from "@/lib/queries";
import { assignmentFileName } from "@/lib/naming";
import { handleApiError, jsonError, readJSON, requireApiUser, unauthorized } from "@/lib/api";

export async function GET() {
  try {
    const user = await requireApiUser();
    if (!user) return unauthorized();
    return NextResponse.json({ assignments: await listAssignments(user.id) });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: Request) {
  try {
    const user = await requireApiUser();
    if (!user) return unauthorized();
    const body = await readJSON<Record<string, unknown>>(req);
    const title = String(body.title ?? "").trim();
    const deadline = String(body.deadline ?? "");
    const deadlineDate = String(body.deadlineDate ?? "").slice(0, 10);
    if (!title) return jsonError("Give the assignment a name.");
    if (!deadline || Number.isNaN(new Date(deadline).getTime())) return jsonError("Pick a deadline date.");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(deadlineDate)) return jsonError("Pick a valid deadline date.");

    const subjectName = String(body.subjectName ?? "").trim();
    let subjectId: string | null = null;
    if (body.subjectId) {
      const subject = await first<{ id: string }>(
        `SELECT id FROM subjects WHERE id = ? AND user_id = ?`,
        [String(body.subjectId), user.id],
      );
      if (!subject) return jsonError("That subject isn't in your workspace.", 403);
      subjectId = subject.id;
    } else if (subjectName) {
      subjectId = (await resolveSubject(user.id, subjectName, true))?.id ?? null;
    }

    let fileKey: string | null = null;
    let fileName: string | null = null;
    let documentId: string | null = null;
    if (body.documentId) {
      const doc = await first<Record<string, unknown>>(
        `SELECT * FROM notes WHERE id = ? AND owner_id = ?`,
        [String(body.documentId), user.id],
      );
      if (!doc) return jsonError("The attached upload isn't in your workspace.", 403);
      fileKey = String(doc.file_key);
      documentId = String(doc.id);
      fileName = assignmentFileName(subjectName || String(doc.title), title);
    }

    const id = newId("asg");
    await run(
      `INSERT INTO assignments (id, user_id, subject_id, title, description, file_key, file_name, deadline, deadline_date, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        user.id,
        subjectId,
        title,
        body.description ? String(body.description) : null,
        fileKey,
        fileName,
        deadline,
        deadlineDate,
        body.status === "done" ? "done" : "pending",
        nowISO(),
        nowISO(),
      ],
    );
    if (documentId) {
      await run(
        `UPDATE notes SET doc_type = 'assignment', status = 'ready', subject_id = ?, title = ?, file_name = ?, updated_at = ? WHERE id = ? AND owner_id = ?`,
        [subjectId, title, fileName, nowISO(), documentId, user.id],
      );
    }
    return NextResponse.json({ ok: true, assignment: await getAssignment(user.id, id) });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(req: Request) {
  try {
    const user = await requireApiUser();
    if (!user) return unauthorized();
    const body = await readJSON<Record<string, unknown>>(req);
    const id = String(body.id ?? "");
    if (!id) return jsonError("Assignment id is required.");
    const existing = await first<Record<string, unknown>>(
      `SELECT * FROM assignments WHERE id = ? AND user_id = ?`,
      [id, user.id],
    );
    if (!existing) return jsonError("Assignment not found.", 404);

    const sets: string[] = [];
    const params: unknown[] = [];
    if (body.title !== undefined) {
      const title = String(body.title).trim();
      if (!title) return jsonError("The assignment name can't be empty.");
      sets.push("title = ?");
      params.push(title);
    }
    if (body.description !== undefined) {
      sets.push("description = ?");
      params.push(body.description ? String(body.description) : null);
    }
    if (body.subjectId !== undefined) {
      const subjectId = body.subjectId ? String(body.subjectId) : null;
      if (subjectId) {
        const owns = await first<{ id: string }>(
          `SELECT id FROM subjects WHERE id = ? AND user_id = ?`,
          [subjectId, user.id],
        );
        if (!owns) return jsonError("That subject isn't in your workspace.", 403);
      }
      sets.push("subject_id = ?");
      params.push(subjectId);
    } else if (body.subjectName !== undefined) {
      const name = String(body.subjectName).trim();
      if (name) {
        const subject = await resolveSubject(user.id, name, true);
        sets.push("subject_id = ?");
        params.push(subject?.id ?? null);
      } else {
        sets.push("subject_id = NULL");
      }
    }
    if (body.deadline !== undefined) {
      const deadline = String(body.deadline);
      const deadlineDate = String(body.deadlineDate ?? "").slice(0, 10);
      if (Number.isNaN(new Date(deadline).getTime()) || !/^\d{4}-\d{2}-\d{2}$/.test(deadlineDate)) {
        return jsonError("Pick a valid deadline.");
      }
      sets.push("deadline = ?", "deadline_date = ?");
      params.push(deadline, deadlineDate);
    }
    if (body.status !== undefined) {
      sets.push("status = ?");
      params.push(body.status === "done" ? "done" : "pending");
    }
    if (!sets.length) return jsonError("Nothing to update.");
    sets.push("updated_at = ?");
    params.push(nowISO());
    params.push(id, user.id);
    await run(`UPDATE assignments SET ${sets.join(", ")} WHERE id = ? AND user_id = ?`, params);

    const assignment = await getAssignment(user.id, id);
    if (assignment?.fileKey && body.title !== undefined) {
      const newName = assignmentFileName(assignment.subjectName ?? "General", assignment.title);
      await run(`UPDATE assignments SET file_name = ? WHERE id = ? AND user_id = ?`, [newName, id, user.id]);
      await run(`UPDATE notes SET file_name = ?, title = ? WHERE owner_id = ? AND file_key = ?`, [
        newName,
        assignment.title,
        user.id,
        assignment.fileKey,
      ]);
      assignment.fileName = newName;
    }
    return NextResponse.json({ ok: true, assignment });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(req: Request) {
  try {
    const user = await requireApiUser();
    if (!user) return unauthorized();
    const id = new URL(req.url).searchParams.get("id");
    if (!id) return jsonError("Assignment id is required.");
    const existing = await first<Record<string, unknown>>(
      `SELECT * FROM assignments WHERE id = ? AND user_id = ?`,
      [id, user.id],
    );
    if (!existing) return jsonError("Assignment not found.", 404);
    await run(`DELETE FROM assignments WHERE id = ? AND user_id = ?`, [id, user.id]);
    const linked = await all<{ id: string }>(
      `SELECT id FROM notes WHERE owner_id = ? AND file_key = ? AND doc_type = 'assignment'`,
      [user.id, String(existing.file_key ?? "")],
    );
    for (const note of linked) {
      await run(`DELETE FROM notes WHERE id = ? AND owner_id = ?`, [note.id, user.id]);
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PUT(req: Request) {
  // Lightweight status toggle used by the calendar and assignments list.
  try {
    const user = await requireApiUser();
    if (!user) return unauthorized();
    const body = await readJSON<{ id?: string; status?: string }>(req);
    const id = String(body.id ?? "");
    if (!id) return jsonError("Assignment id is required.");
    const row = await first<Record<string, unknown>>(
      `SELECT a.*, s.name AS subject_name FROM assignments a LEFT JOIN subjects s ON s.id = a.subject_id WHERE a.id = ? AND a.user_id = ?`,
      [id, user.id],
    );
    if (!row) return jsonError("Assignment not found.", 404);
    const status = body.status === "done" ? "done" : "pending";
    await run(`UPDATE assignments SET status = ?, updated_at = ? WHERE id = ? AND user_id = ?`, [
      status,
      nowISO(),
      id,
      user.id,
    ]);
    return NextResponse.json({ ok: true, assignment: mapAssignment({ ...row, status }) });
  } catch (err) {
    return handleApiError(err);
  }
}
