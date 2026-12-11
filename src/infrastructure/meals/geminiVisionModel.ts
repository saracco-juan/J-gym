/**
 * Gemini vision adapter: implements the `VisionModel` port over the REST API.
 *
 * Retries overloaded/rate-limited answers with backoff, falls back to a second
 * model, and keeps the whole call inside a deadline so the serverless function
 * never outlives the platform limit. The API key travels in a header, never in
 * the URL, and is never part of an error or a log line.
 */

import type { VisionModel, VisionModelInput, VisionModelResult } from "@/core/nutrition";

const ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/models";

/** Overloaded or rate limited: worth waiting and trying again. */
const RETRYABLE_STATUSES: ReadonlySet<number> = new Set([429, 503, 529]);

export const DEFAULT_BACKOFF_MS: readonly number[] = [2000, 4000, 8000];
export const DEFAULT_ATTEMPT_TIMEOUT_MS = 20_000;
export const DEFAULT_DEADLINE_MS = 50_000;

export interface GeminiVisionConfig {
    apiKey: string;
    primaryModel: string;
    fallbackModel: string;
    /** Waits between attempts on one model; its length is the retry count. */
    backoffMs?: readonly number[];
    attemptTimeoutMs?: number;
    /** Budget for the whole call, across retries and both models. */
    deadlineMs?: number;
}

/** Side effects injected so tests run instantly. */
export interface GeminiVisionDeps {
    fetch: typeof fetch;
    sleep: (ms: number) => Promise<void>;
    now: () => number;
}

/** How one model ended after its attempts. */
type ModelOutcome =
    | { kind: "ok"; body: unknown }
    /** Still 429/503/529 or unreachable after every retry, or out of time. */
    | { kind: "exhausted" }
    /** The model id does not exist: the fallback may still work. */
    | { kind: "not_found" }
    | { kind: "failed"; detail: string };

function buildRequestBody(input: VisionModelInput): string {
    return JSON.stringify({
        contents: [
            {
                parts: [{ text: input.prompt }, { inline_data: { mime_type: input.mimeType, data: input.imageBase64 } }],
            },
        ],
        generationConfig: { responseMimeType: "application/json" },
    });
}

export function createGeminiVisionModel(config: GeminiVisionConfig, deps: GeminiVisionDeps): VisionModel {
    const backoff = config.backoffMs ?? DEFAULT_BACKOFF_MS;
    const attemptTimeoutMs = config.attemptTimeoutMs ?? DEFAULT_ATTEMPT_TIMEOUT_MS;
    const deadlineMs = config.deadlineMs ?? DEFAULT_DEADLINE_MS;

    async function attempt(model: string, body: string, timeoutMs: number): Promise<ModelOutcome> {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), timeoutMs);
        try {
            const response = await deps.fetch(`${ENDPOINT}/${encodeURIComponent(model)}:generateContent`, {
                method: "POST",
                headers: { "Content-Type": "application/json", "x-goog-api-key": config.apiKey },
                body,
                signal: controller.signal,
            });
            if (response.ok) return { kind: "ok", body: await response.json() };
            if (RETRYABLE_STATUSES.has(response.status)) return { kind: "exhausted" };
            if (response.status === 404) return { kind: "not_found" };
            return { kind: "failed", detail: `http ${response.status}` };
        } catch {
            // Network error, timeout or a body cut short: transient, like a 503.
            return { kind: "exhausted" };
        } finally {
            clearTimeout(timer);
        }
    }

    async function tryModel(model: string, body: string, deadline: number): Promise<ModelOutcome> {
        for (let index = 0; index <= backoff.length; index += 1) {
            const left = deadline - deps.now();
            if (left <= 0) return { kind: "exhausted" };

            const outcome = await attempt(model, body, Math.min(attemptTimeoutMs, left));
            // `exhausted` is the only outcome worth another attempt on the same model.
            if (outcome.kind !== "exhausted") return outcome;
            if (index === backoff.length) return outcome;

            const wait = backoff[index];
            if (deps.now() + wait >= deadline) return outcome;
            await deps.sleep(wait);
        }
        return { kind: "exhausted" };
    }

    return {
        async analyze(input: VisionModelInput): Promise<VisionModelResult> {
            const deadline = deps.now() + deadlineMs;
            const body = buildRequestBody(input);
            const models =
                config.fallbackModel !== "" && config.fallbackModel !== config.primaryModel
                    ? [config.primaryModel, config.fallbackModel]
                    : [config.primaryModel];

            let sawExhausted = false;
            let last: ModelOutcome = { kind: "exhausted" };
            for (const model of models) {
                last = await tryModel(model, body, deadline);
                if (last.kind === "ok") return { ok: true, body: last.body, model };
                if (last.kind === "failed") return { ok: false, kind: "error", detail: last.detail };
                if (last.kind === "exhausted") sawExhausted = true;
            }

            if (sawExhausted) return { ok: false, kind: "unavailable" };
            return { ok: false, kind: "error", detail: "model_not_found" };
        },
    };
}
