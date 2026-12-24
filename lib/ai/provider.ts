/**
 * Minimal server-only client for an OpenAI-compatible chat completions endpoint.
 * Optional: when no key is configured, every feature uses its deterministic
 * offline fallback. No prompts, responses or keys are logged.
 */
export type AiConfig = {
  AI_API_KEY?: string;
  AI_BASE_URL?: string;
  AI_MODEL?: string;
  AI_TIMEOUT_MS?: string | number;
};
export type AiMessage = {
  role: "system" | "user" | "assistant";
  content: string;
};
export type AiCompletion = {
  ok: boolean;
  text?: string;
  model?: string;
  error?: string;
};
export const DEFAULT_AI_MODEL = "gpt-4o-mini";
export const DEFAULT_AI_BASE_URL = "https://api.openai.com/v1";
export function aiApiKey(config?: AiConfig) {
  const key = config?.AI_API_KEY?.trim();
  return key ? key : "";
}
export function aiEnabled(config?: AiConfig) {
  return !!aiApiKey(config);
}
export function aiModel(config?: AiConfig) {
  return config?.AI_MODEL?.trim() || DEFAULT_AI_MODEL;
}
/** Changes whenever the provider configuration changes so cached output is not reused across models. */
export function aiFingerprint(config?: AiConfig) {
  return aiEnabled(config)
    ? `${aiModel(config)}|${config?.AI_BASE_URL?.trim() || DEFAULT_AI_BASE_URL}`
    : "offline-fallback";
}
export function aiTimeoutMs(config?: AiConfig) {
  const value = Number(config?.AI_TIMEOUT_MS ?? 8000);
  return Number.isFinite(value) && value >= 500 && value <= 30000
    ? Math.floor(value)
    : 8000;
}
function completionsUrl(config?: AiConfig) {
  const raw = config?.AI_BASE_URL?.trim() || DEFAULT_AI_BASE_URL;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.username || url.password || url.search || url.hash) return null;
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (url.protocol !== "https:" && !(local && url.protocol === "http:"))
    return null;
  return url.toString().replace(/\/+$/, "") + "/chat/completions";
}
export async function completeChat(
  config: AiConfig | undefined,
  messages: AiMessage[],
  options: { maxTokens?: number; temperature?: number } = {},
): Promise<AiCompletion> {
  const key = aiApiKey(config);
  if (!key) return { ok: false, error: "not_configured" };
  const url = completionsUrl(config);
  if (!url) return { ok: false, error: "invalid_base_url" };
  const model = aiModel(config);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), aiTimeoutMs(config));
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${key}`,
      },
      body: JSON.stringify({
        model,
        messages,
        temperature: options.temperature ?? 0.2,
        max_tokens: options.maxTokens ?? 320,
      }),
      signal: controller.signal,
    });
    if (!response.ok) return { ok: false, error: `http_${response.status}` };
    const data = (await response.json()) as {
      choices?: { message?: { content?: unknown } }[];
    };
    const text = data?.choices?.[0]?.message?.content;
    if (typeof text !== "string" || !text.trim() || text.length > 12000)
      return { ok: false, error: "invalid_response" };
    return { ok: true, text, model };
  } catch (e) {
    return {
      ok: false,
      error: (e as { name?: string })?.name === "AbortError" ? "timeout" : "network_error",
    };
  } finally {
    clearTimeout(timer);
  }
}
/** Extracts one JSON object even when a compatible provider wraps it in a fenced block. */
export function parseJsonObject(text: string): Record<string, unknown> | null {
  const trimmed = text
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/```\s*$/i, "");
  const start = trimmed.indexOf("{");
  const end = trimmed.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    const value = JSON.parse(trimmed.slice(start, end + 1));
    return value && typeof value === "object" && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}
/** Removes control characters and lightweight markdown, then bounds length. */
export function cleanText(value: unknown, max: number): string {
  if (typeof value !== "string") return "";
  const cleaned = value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, " ")
    .replace(/\*\*|__|`|^#+\s*/gm, "")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned.length > max ? cleaned.slice(0, max).trim() : cleaned;
}
