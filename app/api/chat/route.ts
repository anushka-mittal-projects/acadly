import { NextResponse } from "next/server";
import { aiConfig } from "@/lib/db";
import { AI_SETUP_DETAIL, AI_SETUP_TITLE } from "@/lib/ai-copy";
import { chatHistory, primeChat, runChatTurn, type ChatAttachmentInput } from "@/lib/chat";
import { ensureReminders } from "@/lib/reminders";
import { handleApiError, jsonError, readJSON, requireApiUser, unauthorized } from "@/lib/api";

export async function GET() {
  try {
    const user = await requireApiUser();
    if (!user) return unauthorized();
    await primeChat(user);
    const cfg = await aiConfig();
    return NextResponse.json({
      messages: await chatHistory(user.id),
      aiReady: Boolean(cfg),
      aiSetup: cfg ? null : `${AI_SETUP_TITLE}. ${AI_SETUP_DETAIL}`,
      notifyChat: user.profile.notifyChat,
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: Request) {
  try {
    const user = await requireApiUser();
    if (!user) return unauthorized();
    const body = await readJSON<{
      message?: string;
      attachments?: ChatAttachmentInput[];
      tzOffset?: number;
      today?: string;
    }>(req);
    const message = String(body.message ?? "").trim();
    if (!message) return jsonError("Write a message first.");
    if (message.length > 4000) return jsonError("That message is too long.");

    const result = await runChatTurn({
      user,
      message,
      attachments: Array.isArray(body.attachments) ? body.attachments.slice(0, 8) : [],
      tzOffset: Number(body.tzOffset ?? 0),
      today: body.today,
    });
    return NextResponse.json({
      ok: true,
      ...result,
      messages: await chatHistory(user.id),
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PUT() {
  try {
    const user = await requireApiUser();
    if (!user) return unauthorized();
    const created = await ensureReminders(user.id, user.profile);
    return NextResponse.json({ ok: true, created, messages: await chatHistory(user.id) });
  } catch (err) {
    return handleApiError(err);
  }
}
