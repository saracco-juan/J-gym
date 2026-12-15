import { createGeminiVisionModel } from "../geminiVisionModel";

const KEY = "test-key-123";
const INPUT = { imageBase64: "QUJD", mimeType: "image/jpeg", prompt: "describe" };
const OK_BODY = { candidates: [] };

type Reply = number | "network" | "hang";

/** Fake fetch: replies are consumed in order, one per call. */
function setup(replies: Reply[], options: { attemptTimeoutMs?: number; deadlineMs?: number } = {}) {
    let clock = 0;
    const calls: Array<{ url: string; init: RequestInit }> = [];
    const waits: number[] = [];
    const queue = [...replies];

    const fakeFetch = jest.fn(async (url: string | URL | Request, init?: RequestInit) => {
        calls.push({ url: String(url), init: init ?? {} });
        const reply = queue.shift();
        if (reply === undefined) throw new Error("no reply scripted");
        if (reply === "network") throw new TypeError("fetch failed");
        if (reply === "hang") {
            return new Promise<Response>((_resolve, reject) => {
                init?.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
            });
        }
        return new Response(JSON.stringify(OK_BODY), { status: reply });
    });

    const model = createGeminiVisionModel(
        {
            apiKey: KEY,
            primaryModel: "primary",
            fallbackModel: "fallback",
            ...options,
        },
        {
            fetch: fakeFetch as unknown as typeof fetch,
            sleep: async (ms) => {
                waits.push(ms);
                clock += ms;
            },
            now: () => clock,
        }
    );
    return { model, calls, waits, remaining: () => queue.length };
}

const modelOf = (call: { url: string }) => /models\/([^:]+):generateContent/.exec(call.url)?.[1];

describe("createGeminiVisionModel request", () => {
    it("posts the prompt and the image to generateContent with the key in a header", async () => {
        const { model, calls } = setup([200]);
        const result = await model.analyze(INPUT);

        expect(result).toEqual({ ok: true, body: OK_BODY, model: "primary" });
        expect(calls).toHaveLength(1);
        const { url, init } = calls[0];
        expect(url).toBe("https://generativelanguage.googleapis.com/v1beta/models/primary:generateContent");
        expect(init.method).toBe("POST");
        expect((init.headers as Record<string, string>)["x-goog-api-key"]).toBe(KEY);
        expect(JSON.parse(String(init.body))).toEqual({
            contents: [
                { parts: [{ text: "describe" }, { inline_data: { mime_type: "image/jpeg", data: "QUJD" } }] },
            ],
            generationConfig: { responseMimeType: "application/json" },
        });
    });

    it("never puts the key in the URL", async () => {
        const { model, calls } = setup([503, 503, 503, 503, 200]);
        await model.analyze(INPUT);
        for (const call of calls) expect(call.url).not.toContain(KEY);
    });
});

describe("createGeminiVisionModel retries", () => {
    it.each([429, 503, 529])("retries HTTP %i with 2, 4 and 8 second waits", async (status) => {
        const { model, waits, calls } = setup([status, status, status, 200]);
        const result = await model.analyze(INPUT);
        expect(result).toMatchObject({ ok: true, model: "primary" });
        expect(waits).toEqual([2000, 4000, 8000]);
        expect(calls.map(modelOf)).toEqual(["primary", "primary", "primary", "primary"]);
    });

    it("retries network errors", async () => {
        const { model, waits } = setup(["network", 200]);
        const result = await model.analyze(INPUT);
        expect(result).toMatchObject({ ok: true, model: "primary" });
        expect(waits).toEqual([2000]);
    });

    it("retries an attempt that times out", async () => {
        const { model, waits } = setup(["hang", 200], { attemptTimeoutMs: 5 });
        const result = await model.analyze(INPUT);
        expect(result).toMatchObject({ ok: true, model: "primary" });
        expect(waits).toEqual([2000]);
    });
});

describe("createGeminiVisionModel fallback", () => {
    it("falls back to the second model after the primary stays overloaded", async () => {
        const { model, calls, waits } = setup([503, 503, 503, 503, 200]);
        const result = await model.analyze(INPUT);
        expect(result).toEqual({ ok: true, body: OK_BODY, model: "fallback" });
        expect(calls.map(modelOf)).toEqual(["primary", "primary", "primary", "primary", "fallback"]);
        expect(waits).toEqual([2000, 4000, 8000]);
    });

    it("returns unavailable when both models stay overloaded", async () => {
        const { model, calls } = setup([429, 429, 429, 429, 503, 503, 529, 503]);
        const result = await model.analyze(INPUT);
        expect(result).toEqual({ ok: false, kind: "unavailable" });
        expect(calls).toHaveLength(8);
    });

    it("tries the fallback when the primary id is not found", async () => {
        const { model, calls, waits } = setup([404, 200]);
        const result = await model.analyze(INPUT);
        expect(result).toMatchObject({ ok: true, model: "fallback" });
        expect(calls.map(modelOf)).toEqual(["primary", "fallback"]);
        expect(waits).toEqual([]);
    });

    it("returns unavailable when the primary is overloaded and the fallback id is not found", async () => {
        const { model } = setup([503, 503, 503, 503, 404]);
        expect(await model.analyze(INPUT)).toEqual({ ok: false, kind: "unavailable" });
    });

    it("returns error when neither model id exists", async () => {
        const { model } = setup([404, 404]);
        expect(await model.analyze(INPUT)).toMatchObject({ ok: false, kind: "error" });
    });

    it.each([400, 401, 403, 500])("returns error on HTTP %i without retrying or falling back", async (status) => {
        const { model, calls, waits } = setup([status]);
        const result = await model.analyze(INPUT);
        expect(result).toEqual({ ok: false, kind: "error", detail: `http ${status}` });
        expect(calls).toHaveLength(1);
        expect(waits).toEqual([]);
    });

    it("skips the fallback when it is the same model as the primary", async () => {
        const { model, calls } = (() => {
            const calls: string[] = [];
            const m = createGeminiVisionModel(
                { apiKey: KEY, primaryModel: "same", fallbackModel: "same", backoffMs: [] },
                {
                    fetch: (async (url: string) => {
                        calls.push(url);
                        return new Response("{}", { status: 503 });
                    }) as unknown as typeof fetch,
                    sleep: async () => undefined,
                    now: () => 0,
                }
            );
            return { model: m, calls };
        })();
        expect(await model.analyze(INPUT)).toEqual({ ok: false, kind: "unavailable" });
        expect(calls).toHaveLength(1);
    });
});

describe("createGeminiVisionModel deadline", () => {
    it("does not wait past the deadline and reports unavailable", async () => {
        // Waits of 2 s and 4 s fit in 7 s; the 8 s wait would not.
        const { model, waits, calls } = setup([503, 503, 503, 503, 503, 503, 503, 503], { deadlineMs: 7000 });
        const result = await model.analyze(INPUT);
        expect(result).toEqual({ ok: false, kind: "unavailable" });
        expect(waits).toEqual([2000, 4000]);
        // Three attempts on the primary; 1 s is left, so the fallback gets one
        // attempt and its 2 s wait would pass the deadline.
        expect(calls.map(modelOf)).toEqual(["primary", "primary", "primary", "fallback"]);
    });

    it("makes no call at all when the budget is already spent", async () => {
        const { model, calls } = setup([200], { deadlineMs: 0 });
        expect(await model.analyze(INPUT)).toEqual({ ok: false, kind: "unavailable" });
        expect(calls).toHaveLength(0);
    });
});
