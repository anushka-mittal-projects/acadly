import { appEnv } from "./db";
import { newId } from "./db";

export function safeFileName(name: string): string {
  return name
    .replace(/[^\w.\- ]+/g, "")
    .replace(/\s+/g, "_")
    .replace(/_+/g, "_")
    .slice(0, 90);
}

/** R2 keys are never exposed to clients; access always goes through /api/files. */
export function buildFileKey(ownerId: string, kind: string, fileName: string): string {
  return `${ownerId}/${kind}/${newId()}-${safeFileName(fileName) || "document.pdf"}`;
}

export async function putFile(
  key: string,
  data: ArrayBuffer | Uint8Array,
  contentType: string,
): Promise<void> {
  const env = await appEnv();
  if (!env.FILES) throw new Error("File storage binding FILES is not available.");
  await env.FILES.put(key, data, { httpMetadata: { contentType } });
}

export async function getFile(key: string): Promise<{ body: ArrayBuffer; contentType: string; size: number } | null> {
  const env = await appEnv();
  if (!env.FILES) throw new Error("File storage binding FILES is not available.");
  const obj = await env.FILES.get(key);
  if (!obj) return null;
  return {
    body: await obj.arrayBuffer(),
    contentType: obj.httpMetadata?.contentType || "application/pdf",
    size: obj.size,
  };
}

export async function deleteFile(key: string | null | undefined): Promise<void> {
  if (!key) return;
  const env = await appEnv();
  if (!env.FILES) return;
  await env.FILES.delete(key);
}

export function contentDisposition(fileName: string, download: boolean): string {
  const safe = fileName.replace(/["\\]/g, "_");
  return `${download ? "attachment" : "inline"}; filename="${safe}"; filename*=UTF-8''${encodeURIComponent(safe)}`;
}
