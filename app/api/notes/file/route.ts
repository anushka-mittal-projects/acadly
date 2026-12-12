import { NextResponse } from "next/server";
import { getNoteRow } from "@/lib/queries";
import { contentDisposition, getFile } from "@/lib/storage";
import { handleApiError, jsonError, requireApiUser, unauthorized } from "@/lib/api";

/**
 * Single secure entry point for every stored file. Ownership is verified for
 * private documents; only notes explicitly marked public are readable by other
 * signed-in students. R2 keys are never exposed.
 */
export async function GET(req: Request) {
  try {
    const user = await requireApiUser();
    if (!user) return unauthorized();
    const url = new URL(req.url);
    const id = url.searchParams.get("id");
    if (!id) return jsonError("File id is required.");
    const download = url.searchParams.get("download") === "1";

    const row = await getNoteRow(id);
    if (!row) return jsonError("File not found.", 404);

    const isOwner = String(row.owner_id) === user.id;
    const isPublicNote =
      row.visibility === "public" && row.doc_type === "notes" && row.status === "ready";
    if (!isOwner && !isPublicNote) {
      return jsonError("You don't have access to this document.", 403);
    }

    const file = await getFile(String(row.file_key));
    if (!file) return jsonError("The stored file could not be found.", 404);

    return new Response(file.body, {
      status: 200,
      headers: {
        "Content-Type": file.contentType || "application/pdf",
        "Content-Length": String(file.size),
        "Content-Disposition": contentDisposition(String(row.file_name), download),
        "Cache-Control": isOwner ? "private, max-age=0, no-store" : "private, max-age=60",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function HEAD(req: Request) {
  const res = await GET(req);
  return new NextResponse(null, { status: res.status, headers: res.headers });
}
