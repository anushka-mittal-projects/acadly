// Minimal Cloudflare binding typings (avoids depending on workers-types globally).
export type D1Result<T = Record<string, unknown>> = {
  results?: T[];
  success: boolean;
};

export interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  all<T = Record<string, unknown>>(): Promise<D1Result<T>>;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  run(): Promise<unknown>;
}

export interface D1Database {
  prepare(query: string): D1PreparedStatement;
  exec(query: string): Promise<unknown>;
  batch(statements: D1PreparedStatement[]): Promise<unknown>;
}

export interface R2ObjectBody {
  size: number;
  httpMetadata?: { contentType?: string };
  arrayBuffer(): Promise<ArrayBuffer>;
}

export interface R2Bucket {
  put(
    key: string,
    value: ArrayBuffer | Uint8Array | string,
    options?: { httpMetadata?: { contentType?: string; contentDisposition?: string } },
  ): Promise<unknown>;
  get(key: string): Promise<R2ObjectBody | null>;
  delete(key: string): Promise<void>;
}

export type AppEnv = {
  DB: D1Database;
  FILES: R2Bucket;
  /** Preferred name: a key from freebuff.com/account/api. */
  FREEBUFF_API_KEY?: string;
  /** Legacy alias, still honoured so existing deployments keep working. */
  OPENAI_API_KEY?: string;
  AI_API_KEY?: string;
  AI_BASE_URL?: string;
  FREEBUFF_API_BASE?: string;
  AI_MODEL?: string;
  AI_VISION_MODEL?: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
};

export type AiConfig = {
  apiKey: string;
  baseUrl: string;
  model: string;
  visionModel: string;
};
