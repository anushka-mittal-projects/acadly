import { NextResponse } from "next/server";
import { all, first, newId, nowISO, run } from "@/lib/db";
import { buildFileKey, deleteFile, putFile, safeFileName } from "@/lib/storage";
import { getNote, getNoteRow, listNotes } from "@/lib/queries";
import { noteFileName } from "@/lib/naming";
import { handleApiError, jsonError, readJSON, requireApiUser, unauthorized } from "@/lib/api";

export async function GET(req: Request) {
  try {
    const user = await requireApiUser();
    if (!user) return unauthorized();
    const url = new URL(req.url);
    const notes = await listNotes(user.id, {
      docType: url.searchParams.get("docType") ?? "notes",
      status: url.searchParams.get("status") ?? "ready",
      subjectId: url.searchParams.get("subjectId") ?? undefined,
      visibility: url.searchParams.get("visibility") ?? undefined,
    });
    return NextResponse.json({ notes });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: Request) {
  try {
    const user = await requireApiUser();
    if (!user) return unauthorized();
    const form = await req.formData();
    const file = form.get("file");
    if (!file || typeof file === "string" || typeof (file as Blob).arrayBuffer !== "function") {
      return jsonError("Attach the processed PDF to upload.");
    }
    const blob = file as File;
    if (blob.size > 15 * 1024 * 1024) return jsonError("That file is larger than 15 MB.");
    const mime = blob.type || "application/pdf";
    if (mime !== "application/pdf") {
      return jsonError("ACADLY stores notes as PDF. Images are converted to PDF before upload.");
    }

    const docType = String(form.get("docType") ?? "notes");
    const allowedTypes = ["notes", "assignment", "syllabus", "calendar", "other"];
    const type = allowedTypes.includes(docType) ? docType : "notes";
    const subjectName = String(form.get("subjectName") ?? "").trim();
    const chapterName = String(form.get("chapterName") ?? "").trim();
    const chapterNumber = String(form.get("chapterNumber") ?? "").trim();
    const visibility = form.get("visibility") === "public" ? "public" : "private";
    const staged = form.get("staged") === "1";
    const extractedText = String(form.get("extractedText") ?? "").slice(0, 60000);
    const originalName = String(form.get("sourceName") ?? blob.name ?? "document.pdf");
    const titleInput = String(form.get("title") ?? "").trim();

    let subjectId: string | null = null;
    if (subjectName) {
      const subject = await first<{ id: string; name: string }>(
        `SELECT id, name FROM subjects WHERE user_id = ? AND LOWER(name) = LOWER(?)`,
        [user.id, subjectName],
      );
      subjectId = subject?.id ?? null;
    }
    if (!subjectId && form.get("subjectId")) {
      const subject = await first<{ id: string }>(
        `SELECT id FROM subjects WHERE user_id = ? AND id = ?`,
        [user.id, String(form.get("subjectId"))],
      );
      subjectId = subject?.id ?? null;
    }

    const fileName =
      type === "notes" && (chapterNumber || chapterName) && subjectName
        ? noteFileName(subjectName, chapterNumber, chapterName)
        : safeFileName(originalName) || "Document.pdf";
    const title =
      titleInput ||
      (type === "notes"
        ? [subjectName, chapterNumber ? `Unit ${chapterNumber}` : "", chapterName].filter(Boolean).join(" · ") || "Untitled notes"
        : fileName.replace(/\.pdf$/i, ""));

    const key = buildFileKey(user.id, type === "notes" ? "notes" : type, fileName);
    await putFile(key, await blob.arrayBuffer(), "application/pdf");

    const id = newId("doc");
    await run(
      `INSERT INTO notes (id, owner_id, subject_id, title, chapter_name, chapter_number, file_key, file_name, file_size, mime, doc_type, visibility, status, source_name, extracted_text, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'application/pdf', ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        user.id,
        subjectId,
        title,
        chapterName || null,
        chapterNumber || null,
        key,
        fileName,
        blob.size,
        type,
        visibility,
        staged ? "staged" : "ready",
        originalName,
        extractedText,
        nowISO(),
        nowISO(),
      ],
    );

    const note = await getNote(user.id, id);
    return NextResponse.json({ ok: true, note });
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
    if (!id) return jsonError("Document id is required.");
    const row = await getNoteRow(id);
    if (!row || String(row.owner_id) !== user.id) return jsonError("Document not found.", 404);

    const sets: string[] = [];
    const params: unknown[] = [];

    if (body.visibility !== undefined) {
      sets.push("visibility = ?");
      params.push(body.visibility === "public" ? "public" : "private");
    }
    if (body.title !== undefined) {
      const title = String(body.title).trim();
      if (!title) return jsonError("The title can't be empty.");
      sets.push("title = ?");
      params.push(title);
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
    }
    if (body.chapterName !== undefined) {
      sets.push("chapter_name = ?");
      params.push(body.chapterName ? String(body.chapterName).trim() : null);
    }
    if (body.chapterNumber !== undefined) {
      sets.push("chapter_number = ?");
      params.push(body.chapterNumber ? String(body.chapterNumber).trim() : null);
    }

    if (!sets.length) return jsonError("Nothing to update.");
    sets.push("updated_at = ?");
    params.push(nowISO());
    params.push(id, user.id);
    await run(`UPDATE notes SET ${sets.join(", ")} WHERE id = ? AND owner_id = ?`, params);

    // Keep descriptive file names in sync with the folder metadata.
    if (row.doc_type === "notes" && (body.subjectId !== undefined || body.chapterName !== undefined || body.chapterNumber !== undefined)) {
      const fresh = await getNote(user.id, id);
      if (fresh && fresh.subjectName) {
        const fileName = noteFileName(fresh.subjectName, fresh.chapterNumber ?? "", fresh.chapterName ?? "");
        await run(`UPDATE notes SET file_name = ? WHERE id = ? AND owner_id = ?`, [fileName, id, user.id]);
      }
    }

    return NextResponse.json({ ok: true, note: await getNote(user.id, id) });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(req: Request) {
  try {
    const user = await requireApiUser();
    if (!user) return unauthorized();
    const id = new URL(req.url).searchParams.get("id");
    if (!id) return jsonError("Document id is required.");
    const row = await getNoteRow(id);
    if (!row || String(row.owner_id) !== user.id) return jsonError("Document not found.", 404);

    await run(`UPDATE exam_syllabus_items SET linked_note_id = NULL WHERE linked_note_id = ?`, [id]);
    await run(`DELETE FROM notes WHERE id = ? AND owner_id = ?`, [id, user.id]);
    await deleteFile(String(row.file_key));

    const remaining = await all<{ id: string }>(
      `SELECT id FROM notes WHERE owner_id = ? AND file_key = ?`,
      [user.id, String(row.file_key)],
    );
    return NextResponse.json({ ok: true, sharedFileStillReferenced: remaining.length > 0 });
  } catch (err) {
    return handleApiError(err);
  }
}
