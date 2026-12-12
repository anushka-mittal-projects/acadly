/**
 * Transactional email delivery.
 *
 * Sends through the SMTP2GO HTTP API (Workers cannot open raw SMTP sockets).
 * Configure SMTP2GO_API_KEY + SMTP2GO_SENDER_EMAIL as secrets; until then
 * `emailConfigured()` is false and callers must decide how to behave instead
 * of pretending a message went out.
 */
const SMTP2GO_ENDPOINT = "https://api.smtp2go.com/v3/email/send";

export function emailConfigured(): boolean {
  return Boolean(process.env.SMTP2GO_API_KEY?.trim() && process.env.SMTP2GO_SENDER_EMAIL?.trim());
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export async function sendPasswordResetEmail(to: string, resetUrl: string): Promise<boolean> {
  const apiKey = process.env.SMTP2GO_API_KEY?.trim();
  const sender = process.env.SMTP2GO_SENDER_EMAIL?.trim();
  if (!apiKey || !sender) return false;

  const safeUrl = escapeHtml(resetUrl);
  const text = [
    "Someone asked to reset the password for your ACADLY notebook.",
    "",
    `Reset it here (valid for 60 minutes): ${resetUrl}`,
    "",
    "If this wasn't you, you can ignore this email — your password stays the same.",
  ].join("\n");

  const html = `<!doctype html><html><body style="font-family:Inter,Helvetica,Arial,sans-serif;background:#f7f1e1;padding:24px;color:#1c2333">
  <div style="max-width:520px;margin:0 auto;background:#fdfaf1;border:1.6px solid rgba(28,35,51,.72);border-radius:16px 10px 18px 8px;padding:24px">
    <p style="font-family:'Patrick Hand',cursive;font-size:13px;letter-spacing:.18em;text-transform:uppercase;color:#55607a;margin:0 0 8px">ACADLY</p>
    <h1 style="font-family:'Caveat',cursive;font-size:28px;color:#1e3357;margin:0 0 12px">Reset your password</h1>
    <p style="font-size:15px;line-height:1.6;margin:0 0 16px">Someone asked to reset the password for your ACADLY notebook. This link works once and expires in 60 minutes.</p>
    <p style="margin:0 0 20px"><a href="${safeUrl}" style="display:inline-block;background:#1e3357;color:#fdfaf1;text-decoration:none;padding:10px 16px;border-radius:12px 7px 13px 6px;font-size:15px">Choose a new password</a></p>
    <p style="font-size:13px;color:#55607a;margin:0 0 6px">Or paste this link into your browser:</p>
    <p style="font-size:12px;word-break:break-all;color:#2d5b8e;margin:0 0 18px">${safeUrl}</p>
    <p style="font-size:13px;color:#55607a;margin:0">If this wasn't you, ignore this email — your password stays exactly as it is.</p>
  </div></body></html>`;

  const res = await fetch(SMTP2GO_ENDPOINT, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      api_key: apiKey,
      sender,
      to: [to],
      subject: "Reset your ACADLY password",
      text_body: text,
      html_body: html,
    }),
  });

  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(`SMTP2GO send failed (${res.status}): ${detail.slice(0, 300)}`);
  }
  const payload = (await res.json().catch(() => null)) as
    | { data?: { succeeded?: number; failures?: unknown[] } }
    | null;
  if (payload?.data && typeof payload.data.succeeded === "number" && payload.data.succeeded < 1) {
    throw new Error("SMTP2GO accepted the request but reported no delivered messages.");
  }
  return true;
}
