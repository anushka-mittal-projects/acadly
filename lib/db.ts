import { getCloudflareContext } from "@opennextjs/cloudflare";
import type { AiConfig, AppEnv, D1Database } from "./env";
import { ensureSchema } from "./schema";

/**
 * Bindings come from the Worker env. `getCloudflareContext` also works in
 * `next dev` once initOpenNextCloudflareForDev() is enabled in next.config.ts.
 */
export async function appEnv(): Promise<AppEnv> {
  const { env } = await getCloudflareContext({ async: true });
  return env as unknown as AppEnv;
}

let schemaReady: Promise<void> | null = null;

export async function db(): Promise<D1Database> {
  const env = await appEnv();
  if (!env.DB) {
    throw new Error("Database binding DB is not available. Configure D1 for this environment.");
  }
  if (!schemaReady) schemaReady = ensureSchema(env.DB);
  await schemaReady;
  return env.DB;
}

function sanitize(params: unknown[]): unknown[] {
  return params.map((p) => (p === undefined ? null : p));
}

export async function all<T = Record<string, unknown>>(
  sql: string,
  params: unknown[] = [],
): Promise<T[]> {
  const database = await db();
  const res = await database
    .prepare(sql)
    .bind(...sanitize(params))
    .all<T>();
  return res.results ?? [];
}

export async function first<T = Record<string, unknown>>(
  sql: string,
  params: unknown[] = [],
): Promise<T | null> {
  const database = await db();
  return database
    .prepare(sql)
    .bind(...sanitize(params))
    .first<T>();
}

export async function run(sql: string, params: unknown[] = []): Promise<void> {
  const database = await db();
  await database
    .prepare(sql)
    .bind(...sanitize(params))
    .run();
}

/** Runs multiple statements as one D1 batch (best effort transactional). */
export async function runBatch(statements: { sql: string; params?: unknown[] }[]): Promise<void> {
  if (!statements.length) return;
  const database = await db();
  const prepared = statements.map((s) =>
    database.prepare(s.sql).bind(...sanitize(s.params ?? [])),
  );
  await database.batch(prepared);
}

/**
 * Model provider configuration.
 *
 * The default endpoint is Freebuff's own OpenAI-compatible API, so the only
 * credential required is a Freebuff key (freebuff.com/account/api). An OpenAI
 * account is never needed, and pointing at a different OpenAI-compatible
 * provider is a matter of setting AI_BASE_URL + AI_MODEL.
 *
 * `model` / `visionModel` of "auto" mean "pick from the endpoint's catalog".
 */
export async function aiConfig(): Promise<AiConfig | null> {
  const env = await appEnv().catch(() => ({}) as AppEnv);
  const apiKey =
    env.FREEBUFF_API_KEY ||
    process.env.FREEBUFF_API_KEY ||
    env.AI_API_KEY ||
    process.env.AI_API_KEY ||
    env.OPENAI_API_KEY ||
    process.env.OPENAI_API_KEY ||
    "";
  if (!apiKey.trim()) return null;
  const explicitModel = (env.AI_MODEL || process.env.AI_MODEL || "").trim();
  const explicitVision = (env.AI_VISION_MODEL || process.env.AI_VISION_MODEL || "").trim();
  return {
    apiKey: apiKey.trim(),
    baseUrl: (env.AI_BASE_URL ||
      process.env.AI_BASE_URL ||
      env.FREEBUFF_API_BASE ||
      process.env.FREEBUFF_API_BASE ||
      "https://freebuff.com/api/v1/paid"
    ).replace(/\/+$/, ""),
    model: explicitModel || "auto",
    visionModel: explicitVision || explicitModel || "auto",
  };
}

export function newId(prefix = ""): string {
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  let hex = "";
  for (const b of bytes) hex += b.toString(16).padStart(2, "0");
  return prefix ? `${prefix}_${hex}` : hex;
}

export function nowISO(): string {
  return new Date().toISOString();
}
