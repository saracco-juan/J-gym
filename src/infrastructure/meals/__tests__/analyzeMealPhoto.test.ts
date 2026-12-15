import { analyzeMealPhoto } from "../analyzeMealPhoto";

const line = { name: "Arroz blanco cocido", grams: 150, matched: true, kcal: 195, protein: 4, carbs: 42, fat: 0.4, estimate: "table", macrosKnown: true };
const totals = { kcal: 195, protein: 4, carbs: 42, fat: 0.4, grams: 150 };

function fakeFetch(body: unknown | Error, opts: { badJson?: boolean } = {}) {
    const requests: { url: string; init: { method: string; body: FormData } }[] = [];
    const fn = async (url: string, init: { method: string; body: FormData }) => {
        requests.push({ url, init });
        if (body instanceof Error) throw body;
        return { json: async () => (opts.badJson ? Promise.reject(new SyntaxError("bad")) : body) };
    };
    return { fn, requests };
}

const input = { image: new Blob(["x"], { type: "image/jpeg" }), description: "  almuerzo  ", fat: "tbsp" as const };

describe("analyzeMealPhoto", () => {
    it("posts the photo, the trimmed description and the fat answer as multipart", async () => {
        const { fn, requests } = fakeFetch({ ok: true, name: "Plato", lines: [line], totals, model: "m", remaining: 5 });
        await analyzeMealPhoto(input, fn);

        expect(requests).toHaveLength(1);
        expect(requests[0].url).toBe("/api/meals/analyze");
        expect(requests[0].init.method).toBe("POST");
        const form = requests[0].init.body;
        expect(form.get("image")).toBeInstanceOf(Blob);
        expect(form.get("description")).toBe("almuerzo");
        expect(form.get("fat")).toBe("tbsp");
    });

    it("omits an empty description", async () => {
        const { fn, requests } = fakeFetch({ ok: true, name: "Plato", lines: [line], totals, model: "m" });
        await analyzeMealPhoto({ ...input, description: "   " }, fn);
        expect(requests[0].init.body.has("description")).toBe(false);
    });

    it("returns the typed success", async () => {
        const { fn } = fakeFetch({ ok: true, name: "Plato", lines: [line], totals, model: "m", remaining: 5 });
        expect(await analyzeMealPhoto(input, fn)).toEqual({ ok: true, name: "Plato", lines: [line], totals, model: "m", remaining: 5 });
    });

    it.each([
        "invalid_input",
        "unauthenticated",
        "anonymous_not_allowed",
        "daily_limit_reached",
        "models_unavailable",
        "analysis_failed",
        "service_not_configured",
    ])("passes the %s code through", async (code) => {
        const { fn } = fakeFetch({ ok: false, error: code, remaining: 0 });
        expect(await analyzeMealPhoto(input, fn)).toEqual({ ok: false, error: code, remaining: 0 });
    });

    it("reports a rejected fetch as network", async () => {
        const { fn } = fakeFetch(new TypeError("Failed to fetch"));
        expect(await analyzeMealPhoto(input, fn)).toEqual({ ok: false, error: "network" });
    });

    it("treats an unknown code, a non JSON body and a malformed success as analysis_failed", async () => {
        expect(await analyzeMealPhoto(input, fakeFetch({ ok: false, error: "weird" }).fn)).toEqual({ ok: false, error: "analysis_failed" });
        expect(await analyzeMealPhoto(input, fakeFetch(null, { badJson: true }).fn)).toEqual({ ok: false, error: "analysis_failed" });
        expect(await analyzeMealPhoto(input, fakeFetch({ ok: true, name: "x", lines: [{ name: "a" }], totals }).fn)).toEqual({ ok: false, error: "analysis_failed" });
        expect(await analyzeMealPhoto(input, fakeFetch({ ok: true, name: "x", lines: [line] }).fn)).toEqual({ ok: false, error: "analysis_failed" });
    });
});
