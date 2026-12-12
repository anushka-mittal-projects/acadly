import { NextResponse } from "next/server";
import { first, newId, nowISO, run } from "@/lib/db";
import { listExams } from "@/lib/queries";
import { buildFileKey, putFile } from "@/lib/storage";
import { applySyllabus, type ParsedSyllabus } from "@/lib/syllabus";
import { syllabusFileName } from "@/lib/naming";
import { handleApiError, jsonError, readJSON, requireApiUser, unauthorized } from "@/lib/api";

export async function GET() {
  try {
    const user = await requireApiUser();
    if (!user) return unauthorized();
    return NextResponse.json({ exams: await listExams(user.id) });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: Request) {
  try {
    const user = await requireApiUser();
    if (!user) return unauthorized();
    const contentType = req.headers.get("content-type") ?? "";

    if (contentType.includes("multipart/form-data")) {
      const form = await req.formData();
      const file = form.get("file");
      if (!file || typeof file === "string" || typeof (file as Blob).arrayBuffer !== "function") {
        return jsonError("Attach the syllabus PDF.");
      }
      const blob = file as File;
      if (blob.size > 15 * 1024 * 1024) return jsonError("That file is larger than 15 MB.");

      const examId = String(form.get("examId") ?? "");
      const examName = String(form.get("examName") ?? "").trim();
      const examType = form.get("examType") === "end_sem_exam" ? "end_sem_exam" : "in_sem_exam";
      const examDate = String(form.get("examDate") ?? "").slice(0, 10);
      const extractedText = String(form.get("extractedText") ?? "");
      let parsed: ParsedSyllabus[] | undefined;
      const rawParsed = form.get("parsed");
      if (typeof rawParsed === "string" && rawParsed.trim()) {
        try {
          const value = JSON.parse(rawParsed);
          if (Array.isArray(value)) parsed = value as ParsedSyllabus[];
        } catch {
          parsed = undefined;
        }
      }

      let exam = examId
        ? await first<Record<string, unknown>>(
            `SELECT * FROM examinations WHERE id = ? AND user_id = ?`,
            [examId, user.id],
          )
        : null;
      if (!exam && examName) {
        exam = await first<Record<string, unknown>>(
          `SELECT * FROM examinations WHERE user_id = ? AND LOWER(exam_name) = LOWER(?)`,
          [user.id, examName],
        );
        if (!exam) {
          if (!/^\d{4}-\d{2}-\d{2}$/.test(examDate)) {
            return jsonError("Which exam is this for? Pick an existing exam or give the exam name and date.");
          }
          const id = newId("exm");
          await run(
            `INSERT INTO examinations (id, user_id, exam_name, exam_type, exam_date, created_at) VALUES (?, ?, ?, ?, ?, ?)`,
            [id, user.id, examName, examType, examDate, nowISO()],
          );
          exam = await first<Record<string, unknown>>(`SELECT * FROM examinations WHERE id = ?`, [id]);
        }
      }
      if (!exam) return jsonError("Choose the examination this syllabus belongs to.");

      const fileName = syllabusFileName(String(exam.exam_name));
      const key = buildFileKey(user.id, "syllabus", fileName);
      await putFile(key, await blob.arrayBuffer(), "application/pdf");
      const noteId = newId("doc");
      await run(
        `INSERT INTO notes (id, owner_id, subject_id, title, chapter_name, chapter_number, file_key, file_name, file_size, mime, doc_type, visibility, status, source_name, extracted_text, created_at, updated_at)
         VALUES (?, ?, NULL, ?, NULL, NULL, ?, ?, ?, 'application/pdf', 'syllabus', 'private', 'ready', ?, ?, ?, ?)`,
        [
          noteId,
          user.id,
          fileName.replace(/\.pdf$/i, ""),
          key,
          fileName,
          blob.size,
          String(form.get("sourceName") ?? blob.name ?? ""),
          extractedText.slice(0, 60000),
          nowISO(),
          nowISO(),
        ],
      );

      const result = await applySyllabus({
        userId: user.id,
        examId: String(exam.id),
        noteId,
        fileKey: key,
        fileName,
        parsed,
        text: extractedText,
      });
      return NextResponse.json({ ok: true, result, examId: String(exam.id), noteId });
    }

    const body = await readJSON<Record<string, unknown>>(req);
    const examName = String(body.examName ?? "").trim();
    const examDate = String(body.examDate ?? "").slice(0, 10);
    const examType = body.examType === "end_sem_exam" ? "end_sem_exam" : "in_sem_exam";
    if (!examName) return jsonError("Give the examination a name.");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(examDate)) return jsonError("Pick the examination date.");
    const id = newId("exm");
    await run(
      `INSERT INTO examinations (id, user_id, exam_name, exam_type, exam_date, created_at) VALUES (?, ?, ?, ?, ?, ?)`,
      [id, user.id, examName, examType, examDate, nowISO()],
    );
    return NextResponse.json({ ok: true, examId: id, exams: await listExams(user.id) });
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
    if (!id) return jsonError("Exam id is required.");
    const exam = await first<{ id: string }>(
      `SELECT id FROM examinations WHERE id = ? AND user_id = ?`,
      [id, user.id],
    );
    if (!exam) return jsonError("Exam not found.", 404);
    const sets: string[] = [];
    const params: unknown[] = [];
    if (body.examName !== undefined) {
      const name = String(body.examName).trim();
      if (!name) return jsonError("The exam name can't be empty.");
      sets.push("exam_name = ?");
      params.push(name);
    }
    if (body.examDate !== undefined) {
      const date = String(body.examDate).slice(0, 10);
      if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) return jsonError("Pick a valid exam date.");
      sets.push("exam_date = ?");
      params.push(date || null);
    }
    if (body.examType !== undefined) {
      sets.push("exam_type = ?");
      params.push(body.examType === "end_sem_exam" ? "end_sem_exam" : "in_sem_exam");
    }
    if (!sets.length) return jsonError("Nothing to update.");
    params.push(id, user.id);
    await run(`UPDATE examinations SET ${sets.join(", ")} WHERE id = ? AND user_id = ?`, params);
    return NextResponse.json({ ok: true, exams: await listExams(user.id) });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(req: Request) {
  try {
    const user = await requireApiUser();
    if (!user) return unauthorized();
    const id = new URL(req.url).searchParams.get("id");
    if (!id) return jsonError("Exam id is required.");
    const exam = await first<{ id: string }>(
      `SELECT id FROM examinations WHERE id = ? AND user_id = ?`,
      [id, user.id],
    );
    if (!exam) return jsonError("Exam not found.", 404);
    await run(`DELETE FROM exam_syllabus_items WHERE examination_id = ?`, [id]);
    await run(
      `DELETE FROM revision_tasks WHERE plan_id IN (SELECT id FROM revision_plans WHERE examination_id = ? AND user_id = ?)`,
      [id, user.id],
    );
    await run(`DELETE FROM revision_plans WHERE examination_id = ? AND user_id = ?`, [id, user.id]);
    await run(`DELETE FROM examinations WHERE id = ? AND user_id = ?`, [id, user.id]);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
}
