import { parseGeminiResponse } from "../parse-analysis";

function body(text: string, extraParts: unknown[] = []) {
    return { candidates: [{ content: { parts: [...extraParts, { text }] } }] };
}

const VALID = {
    name: "Milanesa con arroz",
    ingredients: [
        { name: "Milanesa de pollo al horno", grams: 180 },
        { name: "Arroz blanco cocido", grams: 150, kcal_per_100g: 130 },
    ],
};

describe("parseGeminiResponse", () => {
    it("parses a valid response", () => {
        const result = parseGeminiResponse(body(JSON.stringify(VALID)));
        expect(result).toEqual({
            ok: true,
            value: {
                name: "Milanesa con arroz",
                ingredients: [
                    { name: "Milanesa de pollo al horno", grams: 180 },
                    { name: "Arroz blanco cocido", grams: 150, kcalPer100g: 130 },
                ],
            },
        });
    });

    it("skips thought parts and concatenates text parts", () => {
        const text = JSON.stringify(VALID);
        const half = Math.floor(text.length / 2);
        const result = parseGeminiResponse({
            candidates: [
                {
                    content: {
                        parts: [
                            { text: "thinking about {not json", thought: true },
                            { text: text.slice(0, half) },
                            { text: text.slice(half) },
                        ],
                    },
                },
            ],
        });
        expect(result.ok).toBe(true);
    });

    it("strips accidental markdown fences", () => {
        const fenced = "```json\n" + JSON.stringify(VALID) + "\n```";
        expect(parseGeminiResponse(body(fenced)).ok).toBe(true);
        const bare = "```\n" + JSON.stringify(VALID) + "\n```";
        expect(parseGeminiResponse(body(bare)).ok).toBe(true);
    });

    it("reports no_candidates for missing or empty candidates", () => {
        expect(parseGeminiResponse(null)).toEqual({ ok: false, reason: "no_candidates" });
        expect(parseGeminiResponse("x")).toEqual({ ok: false, reason: "no_candidates" });
        expect(parseGeminiResponse({})).toEqual({ ok: false, reason: "no_candidates" });
        expect(parseGeminiResponse({ candidates: [] })).toEqual({ ok: false, reason: "no_candidates" });
        expect(parseGeminiResponse({ candidates: [{}] })).toEqual({ ok: false, reason: "no_candidates" });
        expect(parseGeminiResponse({ candidates: [{ content: { parts: "x" } }] })).toEqual({
            ok: false,
            reason: "no_candidates",
        });
    });

    it("reports empty_text when only thoughts or blanks are present", () => {
        expect(parseGeminiResponse(body("   "))).toEqual({ ok: false, reason: "empty_text" });
        expect(
            parseGeminiResponse({ candidates: [{ content: { parts: [{ text: "hmm", thought: true }] } }] })
        ).toEqual({ ok: false, reason: "empty_text" });
        expect(parseGeminiResponse({ candidates: [{ content: { parts: [{ inlineData: {} }] } }] })).toEqual({
            ok: false,
            reason: "empty_text",
        });
    });

    it("reports invalid_json without throwing", () => {
        expect(parseGeminiResponse(body("{not json"))).toEqual({ ok: false, reason: "invalid_json" });
        expect(parseGeminiResponse(body("Sure! Here is the meal."))).toEqual({ ok: false, reason: "invalid_json" });
    });

    it.each([
        ["not an object", "[1,2]"],
        ["missing name", JSON.stringify({ ingredients: VALID.ingredients })],
        ["name not a string", JSON.stringify({ name: 3, ingredients: VALID.ingredients })],
        ["ingredients missing", JSON.stringify({ name: "x" })],
        ["ingredients empty", JSON.stringify({ name: "x", ingredients: [] })],
        ["ingredient not an object", JSON.stringify({ name: "x", ingredients: ["rice"] })],
        ["ingredient name missing", JSON.stringify({ name: "x", ingredients: [{ grams: 10 }] })],
        ["ingredient name blank", JSON.stringify({ name: "x", ingredients: [{ name: " ", grams: 10 }] })],
        ["grams as string", JSON.stringify({ name: "x", ingredients: [{ name: "a", grams: "10" }] })],
        ["grams zero", JSON.stringify({ name: "x", ingredients: [{ name: "a", grams: 0 }] })],
        ["grams negative", JSON.stringify({ name: "x", ingredients: [{ name: "a", grams: -5 }] })],
        ["one bad ingredient among good ones", JSON.stringify({ name: "x", ingredients: [{ name: "a", grams: 10 }, { name: "b", grams: -1 }] })],
        ["kcal above 900", JSON.stringify({ name: "x", ingredients: [{ name: "a", grams: 10, kcal_per_100g: 901 }] })],
        ["kcal negative", JSON.stringify({ name: "x", ingredients: [{ name: "a", grams: 10, kcal_per_100g: -1 }] })],
        ["kcal as string", JSON.stringify({ name: "x", ingredients: [{ name: "a", grams: 10, kcal_per_100g: "100" }] })],
    ])("reports invalid_shape: %s", (_label, text) => {
        expect(parseGeminiResponse(body(text))).toEqual({ ok: false, reason: "invalid_shape" });
    });

    it("rejects non-finite grams (null from NaN/Infinity)", () => {
        const text = '{"name":"x","ingredients":[{"name":"a","grams":null}]}';
        expect(parseGeminiResponse(body(text))).toEqual({ ok: false, reason: "invalid_shape" });
    });

    it("treats a null kcal_per_100g as absent", () => {
        const text = JSON.stringify({ name: "x", ingredients: [{ name: "a", grams: 10, kcal_per_100g: null }] });
        const result = parseGeminiResponse(body(text));
        expect(result).toEqual({ ok: true, value: { name: "x", ingredients: [{ name: "a", grams: 10 }] } });
    });

    it("accepts a total of exactly 3000 g and rejects more", () => {
        const make = (g: number) => JSON.stringify({ name: "x", ingredients: [{ name: "a", grams: g }] });
        expect(parseGeminiResponse(body(make(3000))).ok).toBe(true);
        expect(parseGeminiResponse(body(make(3000.5)))).toEqual({ ok: false, reason: "implausible_total" });
        const split = JSON.stringify({
            name: "x",
            ingredients: [{ name: "a", grams: 2000 }, { name: "b", grams: 1500 }],
        });
        expect(parseGeminiResponse(body(split))).toEqual({ ok: false, reason: "implausible_total" });
    });

    it("accepts kcal_per_100g at the 0 and 900 bounds", () => {
        const make = (k: number) =>
            JSON.stringify({ name: "x", ingredients: [{ name: "a", grams: 10, kcal_per_100g: k }] });
        expect(parseGeminiResponse(body(make(0))).ok).toBe(true);
        expect(parseGeminiResponse(body(make(900))).ok).toBe(true);
    });
});
