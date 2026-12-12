import { NextResponse } from "next/server";
import { listPublicNotes } from "@/lib/queries";
import { handleApiError, requireApiUser, unauthorized } from "@/lib/api";

export async function GET(req: Request) {
  try {
    const user = await requireApiUser();
    if (!user) return unauthorized();
    const q = new URL(req.url).searchParams.get("q") ?? "";
    return NextResponse.json({ notes: await listPublicNotes(q) });
  } catch (err) {
    return handleApiError(err);
  }
}
