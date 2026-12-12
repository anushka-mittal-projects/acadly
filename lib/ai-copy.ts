/**
 * Client-safe copy for the "AI not connected" setup card.
 *
 * Kept free of server imports so the chat panel and the API error can share the
 * same instructions. The model endpoint is Freebuff's own OpenAI-compatible
 * API, so a Freebuff key is all that is needed — never an OpenAI account.
 */
export const AI_PROVIDER_NAME = "Freebuff";
export const AI_KEY_URL = "https://freebuff.com/account/api";

export const AI_SETUP_TITLE = "AI isn't connected yet";

export const AI_SETUP_DETAIL =
  "ACADLY's assistant needs a Freebuff API key on the server. Create one at freebuff.com/account/api (Account → Developer API) and add it as the FREEBUFF_API_KEY project secret. That endpoint is OpenAI-compatible, so no OpenAI account or OpenAI billing is involved.";

export const AI_SETUP_FOOTNOTE =
  "Everything else keeps working: you can add assignments, upload files and edit your calendar by hand.";
