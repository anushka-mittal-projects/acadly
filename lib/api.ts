import { NextResponse } from "next/server";
import { currentUser } from "./auth";
import { AiNotConfiguredError, AiRequestError } from "./ai";
import type { SessionUser } from "./types";

export function jsonError(message: string, status = 400): NextResponse {
  return NextResponse.json({ error: message }, { status });
}

export function unauthorized(): NextResponse {
  return NextResponse.json({ error: "Please sign in to continue." }, { status: 401 });
}

export async function requireApiUser(): Promise<SessionUser | null> {
  return currentUser();
}

export function handleApiError(err: unknown): NextResponse {
  if (err instanceof AiNotConfiguredError) {
    return NextResponse.json({ error: err.message, code: err.code }, { status: 503 });
  }
  if (err instanceof AiRequestError) {
    return NextResponse.json({ error: err.message, code: err.code }, { status: 502 });
  }
  const message = err instanceof Error ? err.message : "Something went wrong.";
  const isSetup = /binding|not available|no such table/i.test(message);
  return NextResponse.json(
    { error: message },
    { status: isSetup ? 503 : 500 },
  );
}

export async function readJSON<T = Record<string, unknown>>(req: Request): Promise<T> {
  try {
    const text = await req.text();
    if (!text.trim()) return {} as T;
    return JSON.parse(text) as T;
  } catch {
    return {} as T;
  }
}
