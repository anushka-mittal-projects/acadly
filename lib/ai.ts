import { aiConfig } from "./db";
import type { AiConfig } from "./env";
import { AI_PROVIDER_NAME, AI_SETUP_DETAIL, AI_SETUP_TITLE } from "./ai-copy";

export class AiNotConfiguredError extends Error {
  code = "ai_not_configured";
  constructor() {
    super(`${AI_SETUP_TITLE}. ${AI_SETUP_DETAIL}`);
  }
}

export class AiRequestError extends Error {
  code = "ai_request_failed";
  status: number;
  constructor(message: string, status = 502) {
    super(message);
    this.status = status;
  }
}

export type ChatTurn = {
  role: "system" | "user" | "assistant" | "tool";
  content: unknown;
  tool_calls?: ToolCall[];
  tool_call_id?: string;
};

export type ToolCall = {
  id: string;
  type: "function";
  function: { name: string; arguments: string };
};

export type AiReply = { content: string; toolCalls: ToolCall[]; raw: unknown };

/**
 * Names a caller is allowed to request explicitly. Server-side AI_MODEL is
 * trusted and bypasses this list; anything else comes from the live catalog.
 */
const ALLOWED_MODELS = new Set([
  "gpt-4o-mini",
  "gpt-4o",
  "gpt-4.1-mini",
  "gpt-4.1",
  "gpt-5",
  "gpt-5-mini",
]);

/** Cheap-first preferences used when the catalog has to pick a model for us. */
const CHEAP_HINTS = [
  /(flash|mini|nano|lite|haiku|turbo|small)/i,
  /deepseek/i,
  /gpt/i,
  /claude/i,
];

type Catalog = { ids: string[]; visionIds: string[]; at: number };
let catalog: Catalog | null = null;
let catalogFailedAt = 0;
const CATALOG_TTL = 10 * 60 * 1000;
const CATALOG_RETRY = 60 * 1000;

/**
 * The endpoint publishes its own model list, so asking for a hardcoded
 * OpenAI-only name is how a valid key ends up failing. Read it once, cache it,
 * and let a transient failure retry later.
 */
async function loadCatalog(cfg: AiConfig): Promise<Catalog | null> {
  const now = Date.now();
  if (catalog && now - catalog.at < CATALOG_TTL) return catalog;
  if (catalogFailedAt && now - catalogFailedAt < CATALOG_RETRY) return null;
  try {
    const res = await fetch(`${cfg.baseUrl}/models`, {
      headers: { Authorization: `Bearer ${cfg.apiKey}` },
    });
    if (!res.ok) throw new Error(`catalog ${res.status}`);
    const data = (await res.json()) as { data?: Record<string, unknown>[] };
    const rows = Array.isArray(data?.data) ? data.data : [];
    const ids = rows.map((row) => String(row?.id ?? "")).filter(Boolean);
    if (!ids.length) throw new Error("catalog empty");
    const visionIds = rows
      .filter((row) => /image|vision|multimodal/i.test(JSON.stringify(row)))
      .map((row) => String(row?.id ?? ""))
      .filter(Boolean);
    catalog = { ids, visionIds, at: now };
    catalogFailedAt = 0;
    return catalog;
  } catch {
    catalogFailedAt = now;
    return null;
  }
}

function firstMatch(ids: string[], hints: RegExp[]): string | null {
  for (const re of hints) {
    const hit = ids.find((id) => re.test(id));
    if (hit) return hit;
  }
  return ids[0] ?? null;
}

async function resolveModelName(
  cfg: AiConfig,
  opts: { requested?: string; vision?: boolean },
): Promise<string> {
  const requested = (opts.requested ?? "").trim();
  if (requested && ALLOWED_MODELS.has(requested)) return requested;

  const configured = (opts.vision ? cfg.visionModel : cfg.model) || "auto";
  if (configured !== "auto") return configured;

  const cat = await loadCatalog(cfg);
  if (cat) {
    const pool = opts.vision && cat.visionIds.length ? cat.visionIds : cat.ids;
    const picked = firstMatch(pool, CHEAP_HINTS);
    if (picked) return picked;
  }
  return "gpt-4o-mini";
}

export async function aiChat(opts: {
  messages: ChatTurn[];
  tools?: unknown[];
  model?: string;
  temperature?: number;
  json?: boolean;
  maxTokens?: number;
  vision?: boolean;
}): Promise<AiReply> {
  const cfg = await aiConfig();
  if (!cfg) throw new AiNotConfiguredError();

  const body: Record<string, unknown> = {
    model: await resolveModelName(cfg, { requested: opts.model, vision: opts.vision }),
    messages: opts.messages,
    temperature: opts.temperature ?? 0.3,
  };
  if (opts.tools && opts.tools.length) {
    body.tools = opts.tools;
    body.tool_choice = "auto";
  }
  if (opts.json) body.response_format = { type: "json_object" };
  if (opts.maxTokens) body.max_tokens = opts.maxTokens;

  let res: Response;
  try {
    res = await fetch(`${cfg.baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${cfg.apiKey}`,
      },
      body: JSON.stringify(body),
    });
  } catch (err) {
    throw new AiRequestError(`Could not reach the AI service: ${(err as Error).message}`);
  }

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    const hint =
      res.status === 401 || res.status === 403
        ? ` The ${AI_PROVIDER_NAME} API key was rejected — check the FREEBUFF_API_KEY secret.`
        : "";
    throw new AiRequestError(
      `The AI service returned ${res.status}. ${text.slice(0, 240)}${hint}`.trim(),
      res.status === 401 || res.status === 403 ? 502 : res.status,
    );
  }

  const data = (await res.json()) as {
    choices?: { message?: { content?: unknown; tool_calls?: ToolCall[] } }[];
  };
  const message = data.choices?.[0]?.message ?? {};
  let content = "";
  if (typeof message.content === "string") content = message.content;
  else if (Array.isArray(message.content)) {
    content = (message.content as { text?: string }[])
      .map((part) => part?.text ?? "")
      .join("")
      .trim();
  }
  return { content, toolCalls: message.tool_calls ?? [], raw: data };
}

/** Tolerant JSON extraction from model output. */
export function extractJSON<T>(text: string): T | null {
  if (!text) return null;
  const trimmed = text.trim().replace(/^```(?:json)?/i, "").replace(/```$/, "").trim();
  try {
    return JSON.parse(trimmed) as T;
  } catch {
    const start = trimmed.indexOf("{");
    const end = trimmed.lastIndexOf("}");
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(trimmed.slice(start, end + 1)) as T;
      } catch {
        return null;
      }
    }
    return null;
  }
}

/** One-shot structured analysis of a document (text and/or a rendered page image). */
export async function aiAnalyzeJSON<T>(opts: {
  system: string;
  instruction: string;
  text?: string;
  imageDataUrl?: string;
}): Promise<T> {
  const cfg = await aiConfig();
  if (!cfg) throw new AiNotConfiguredError();

  const parts: Record<string, unknown>[] = [{ type: "text", text: opts.instruction }];
  if (opts.text && opts.text.trim()) {
    parts.push({
      type: "text",
      text: `Document text (may be partial):\n"""\n${opts.text.slice(0, 12000)}\n"""`,
    });
  }
  if (opts.imageDataUrl) {
    parts.push({ type: "image_url", image_url: { url: opts.imageDataUrl } });
  }

  const reply = await aiChat({
    messages: [
      { role: "system", content: opts.system },
      { role: "user", content: parts },
    ],
    vision: Boolean(opts.imageDataUrl),
    json: true,
    temperature: 0.1,
  });

  const parsed = extractJSON<T>(reply.content);
  if (!parsed) {
    throw new AiRequestError("The AI reply was not valid JSON. Please try again.");
  }
  return parsed;
}
