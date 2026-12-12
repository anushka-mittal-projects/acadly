import type { NextConfig } from "next";
import { initOpenNextCloudflareForDev } from "@opennextjs/cloudflare";

// Gives `next dev` access to the local D1 + R2 bindings declared in wrangler.jsonc.
if (process.env.NODE_ENV === "development") {
  void initOpenNextCloudflareForDev({ configPath: "./wrangler.jsonc" });
}

// Extra hosts allowed to reach the dev server (cloud preview proxy).
const allowedDevOrigins = (process.env.NEXT_ALLOWED_ORIGINS ?? "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

const nextConfig: NextConfig = {
  allowedDevOrigins,
  // pdf-lib / pdfjs are client-side only; keep them out of the worker bundle.
  serverExternalPackages: [],
};

export default nextConfig;
