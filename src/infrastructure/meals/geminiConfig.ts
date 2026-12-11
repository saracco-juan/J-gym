/**
 * Server-only Gemini settings. None of these names may start with
 * NEXT_PUBLIC_: Next.js would inline them into the client bundle.
 */

// UNVERIFIED defaults: confirm both ids with `GET /v1beta/models` and the real key
// before relying on them. A wrong id answers 404 and the adapter moves to the fallback.
export const DEFAULT_PRIMARY_MODEL = "gemini-3.5-flash-lite";
export const DEFAULT_FALLBACK_MODEL = "gemini-3.1-flash-lite";

export interface GeminiSettings {
    apiKey: string;
    primaryModel: string;
    fallbackModel: string;
}

type Env = Readonly<Record<string, string | undefined>>;

const clean = (value: string | undefined): string => (value ?? "").trim();

/** Returns null when the key is missing: the route then answers service_not_configured. */
export function readGeminiSettings(env: Env = process.env): GeminiSettings | null {
    const apiKey = clean(env.GEMINI_API_KEY);
    if (apiKey === "") return null;
    return {
        apiKey,
        primaryModel: clean(env.GEMINI_MODEL_PRIMARY) || DEFAULT_PRIMARY_MODEL,
        fallbackModel: clean(env.GEMINI_MODEL_FALLBACK) || DEFAULT_FALLBACK_MODEL,
    };
}
