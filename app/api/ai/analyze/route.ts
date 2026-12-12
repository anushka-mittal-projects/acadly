import { NextResponse } from "next/server";
import { aiAnalyzeJSON } from "@/lib/ai";
import { listSubjects } from "@/lib/queries";
import { handleApiError, jsonError, readJSON, requireApiUser, unauthorized } from "@/lib/api";

type Kind = "notes" | "assignment" | "calendar" | "syllabus";

/**
 * Real AI analysis of an uploaded document. The browser supplies the PDF text
 * layer (or a rendered page image for handwritten/scanned material); the model
 * receives that content and returns structured suggestions. No hardcoded
 * document metadata is used anywhere.
 */
export async function POST(req: Request) {
  try {
    const user = await requireApiUser();
    if (!user) return unauthorized();
    const body = await readJSON<{
      kind?: Kind;
      text?: string;
      imageDataUrl?: string;
      fileName?: string;
    }>(req);
    const kind = body.kind;
    if (!kind || !["notes", "assignment", "calendar", "syllabus"].includes(kind)) {
      return jsonError("Unknown document type.");
    }
    const text = String(body.text ?? "");
    const imageDataUrl = typeof body.imageDataUrl === "string" ? body.imageDataUrl : "";
    if (!text.trim() && !imageDataUrl) {
      return jsonError("No readable content was found in that file. Try a clearer scan or a text-based PDF.");
    }
    if (imageDataUrl && !imageDataUrl.startsWith("data:image/")) {
      return jsonError("Unsupported preview image.");
    }

    const subjects = await listSubjects(user.id);
    const subjectList = subjects.map((s) => s.name).join(", ") || "(none saved yet)";
    const today = new Date().toISOString().slice(0, 10);

    if (kind === "notes") {
      const suggestion = await aiAnalyzeJSON<Record<string, unknown>>({
        system:
          "You classify a student's class notes. Return strict JSON only. Never invent a chapter or unit that is not visible in the document. If the subject is unclear, return an empty string for subject.",
        instruction: `The student's subjects are: ${subjectList}.
Read the notes and return:
{"subject":"one of the student's subjects, or the subject written in the document, or empty string","chapter_name":"the chapter or unit title visible in the document, or empty string","chapter_number":"unit number as digits, or empty string","title":"short descriptive title","confidence":"high|medium|low","missing":["which of subject/chapter is unclear"]}
Use the document's own wording for the chapter title. Do not guess.`,
        text,
        imageDataUrl: imageDataUrl || undefined,
      });
      return NextResponse.json({ ok: true, suggestion });
    }

    if (kind === "assignment") {
      const suggestion = await aiAnalyzeJSON<Record<string, unknown>>({
        system:
          "You read a student's assignment sheet. Return strict JSON only. Never invent a deadline that is not printed in the document.",
        instruction: `The student's subjects are: ${subjectList}. Today is ${today}.
Return:
{"subject":"subject name or empty string","title":"short assignment title","details":"1-3 sentence summary of what must be submitted","deadline_date":"YYYY-MM-DD if a due date is printed, otherwise empty string","confidence":"high|medium|low"}`,
        text,
        imageDataUrl: imageDataUrl || undefined,
      });
      return NextResponse.json({ ok: true, suggestion });
    }

    if (kind === "calendar") {
      const suggestion = await aiAnalyzeJSON<Record<string, unknown>>({
        system:
          "You extract academic dates from a college academic calendar. Return strict JSON only. Never invent a date: if a date is unreadable or ambiguous, set uncertain to true and use your best literal reading. Every date must be YYYY-MM-DD.",
        instruction: `Today is ${today}. Extract in-semester exam dates, end-semester exam dates, holidays, academic events and any other relevant academic dates.
Return:
{"events":[{"title":"exact name from the calendar","type":"in_sem_exam|end_sem_exam|holiday|academic_event|other","date":"YYYY-MM-DD","description":"short note or empty","uncertain":false}]}
Name in-semester exams with their number when visible (e.g. "In-Semester Exam 1"). Skip rows without any readable date.`,
        text,
        imageDataUrl: imageDataUrl || undefined,
      });
      return NextResponse.json({ ok: true, suggestion });
    }

    const suggestion = await aiAnalyzeJSON<Record<string, unknown>>({
      system:
        "You read an examination syllabus. Return strict JSON only. Only list chapters and units that literally appear in the document. Never invent chapters.",
      instruction: `The student's subjects are: ${subjectList}.
Return:
{"exam_name":"exam name written on the document, or empty string","subjects":[{"subject":"subject name","chapters":[{"name":"chapter or unit title","number":"unit number digits or empty string"}]}]}
Keep the document's wording for chapter names. If the document is not a syllabus, return {"subjects":[]}.`,
      text,
      imageDataUrl: imageDataUrl || undefined,
    });
    return NextResponse.json({ ok: true, suggestion });
  } catch (err) {
    return handleApiError(err);
  }
}
