import { analyzeMeal } from "../analyze-meal";
import type {
    AnalysisLogger,
    AnalysisQuota,
    AnalyzeMealInput,
    QuotaReservation,
    VisionModel,
    VisionModelInput,
    VisionModelResult,
} from "../analyze-meal";
import { buildAnalysisPrompt } from "../prompt";
import { TEST_TABLE } from "../__fixtures__/test-table";
import type { NutritionEntry } from "../types";

const RESERVATION_ID = "res-1";

function geminiBody(payload: unknown) {
    return { candidates: [{ content: { parts: [{ text: JSON.stringify(payload) }] } }] };
}

const GOOD_BODY = geminiBody({
    name: "Pollo con arroz",
    ingredients: [
        { name: "Arroz blanco cocido", grams: 150 },
        { name: "Pechuga de pollo a la plancha", grams: 120 },
    ],
});

interface Harness {
    quota: AnalysisQuota & { consume: jest.Mock; release: jest.Mock; reserve: jest.Mock; remaining: jest.Mock };
    model: VisionModel & { analyze: jest.Mock };
    logger: AnalysisLogger & { warn: jest.Mock };
}

function harness(overrides: {
    reserve?: QuotaReservation;
    model?: VisionModelResult | Error;
    remaining?: number | Error;
    consume?: Error;
    release?: Error;
} = {}): Harness {
    const reserve = jest.fn().mockResolvedValue(overrides.reserve ?? { ok: true, id: RESERVATION_ID });
    const consume = jest.fn(async () => {
        if (overrides.consume) throw overrides.consume;
    });
    const release = jest.fn(async () => {
        if (overrides.release) throw overrides.release;
    });
    const remaining = jest.fn(async () => {
        const value = overrides.remaining ?? 4;
        if (value instanceof Error) throw value;
        return value;
    });
    const modelResult = overrides.model ?? { ok: true, body: GOOD_BODY, model: "model-a" };
    const analyze = jest.fn<Promise<VisionModelResult>, [VisionModelInput]>(async () => {
        if (modelResult instanceof Error) throw modelResult;
        return modelResult;
    });
    return {
        quota: { reserve, consume, release, remaining },
        model: { analyze },
        logger: { warn: jest.fn() },
    };
}

const INPUT: AnalyzeMealInput = {
    imageBase64: "QUJD",
    mimeType: "image/jpeg",
    description: "almuerzo",
    fat: "tbsp",
};

const run = (h: Harness, input: AnalyzeMealInput = INPUT) =>
    analyzeMeal(input, { quota: h.quota, model: h.model, table: TEST_TABLE, logger: h.logger });

describe("analyzeMeal success", () => {
    it("returns the dish, lines with the fat line, rounded totals, model and remaining uses", async () => {
        const h = harness();
        const result = await run(h);

        expect(result.ok).toBe(true);
        if (!result.ok) return;
        expect(result.name).toBe("Pollo con arroz");
        expect(result.model).toBe("model-a");
        expect(result.remaining).toBe(4);
        expect(result.lines.map((l) => l.name)).toEqual([
            "Arroz blanco cocido",
            "Pechuga de pollo a la plancha",
            "Aceite vegetal",
        ]);
        // 150 g rice (195) + 120 g chicken (198) + 14 g oil (123.76) = 516.76
        expect(result.totals.kcal).toBe(517);
        expect(result.totals.grams).toBe(284);
    });

    it("adds no fat line when the answer is none", async () => {
        const h = harness();
        const result = await run(h, { ...INPUT, fat: "none" });
        expect(result.ok && result.lines.map((l) => l.name)).toEqual([
            "Arroz blanco cocido",
            "Pechuga de pollo a la plancha",
        ]);
    });

    it("keeps unmatched ingredients with the model estimate", async () => {
        const body = geminiBody({
            name: "Postre raro",
            ingredients: [{ name: "Postre desconocido", grams: 100, kcal_per_100g: 250 }],
        });
        const h = harness({ model: { ok: true, body, model: "model-a" } });
        const result = await run(h, { ...INPUT, fat: "none" });
        expect(result.ok).toBe(true);
        if (!result.ok) return;
        expect(result.lines[0]).toMatchObject({ matched: false, kcal: 250, estimate: "model" });
    });

    it("consumes the reservation exactly once and never releases it", async () => {
        const h = harness();
        await run(h);
        expect(h.quota.consume).toHaveBeenCalledTimes(1);
        expect(h.quota.consume).toHaveBeenCalledWith(RESERVATION_ID);
        expect(h.quota.release).not.toHaveBeenCalled();
    });

    it("reads remaining uses after consuming", async () => {
        const order: string[] = [];
        const h = harness();
        h.quota.consume.mockImplementation(async () => void order.push("consume"));
        h.quota.remaining.mockImplementation(async () => {
            order.push("remaining");
            return 3;
        });
        const result = await run(h);
        expect(order).toEqual(["consume", "remaining"]);
        expect(result.ok && result.remaining).toBe(3);
    });

    it("omits remaining when the read fails, without failing the request", async () => {
        const h = harness({ remaining: new Error("boom") });
        const result = await run(h);
        expect(result.ok).toBe(true);
        if (result.ok) expect(result).not.toHaveProperty("remaining");
    });

    it("still succeeds when consume throws, and reports it to the logger", async () => {
        const h = harness({ consume: new Error("db down") });
        const result = await run(h);
        expect(result.ok).toBe(true);
        expect(h.logger.warn).toHaveBeenCalledWith("consume_failed", expect.anything());
        expect(h.quota.release).not.toHaveBeenCalled();
    });

    it("works without a logger", async () => {
        const h = harness({ consume: new Error("db down") });
        const result = await analyzeMeal(INPUT, { quota: h.quota, model: h.model, table: TEST_TABLE });
        expect(result.ok).toBe(true);
    });
});

describe("analyzeMeal model call", () => {
    it("sends the image, mime type and a prompt built from table names, description and fat answer", async () => {
        const h = harness();
        await run(h);
        const names = TEST_TABLE.map((entry) => entry.name);
        expect(h.model.analyze).toHaveBeenCalledWith({
            imageBase64: "QUJD",
            mimeType: "image/jpeg",
            prompt: buildAnalysisPrompt(names, "almuerzo", "tbsp"),
        });
    });

    it("receives no user identifier: the input carries only image, description and fat", async () => {
        const h = harness();
        await run(h);
        const sent = h.model.analyze.mock.calls[0][0];
        expect(Object.keys(sent).sort()).toEqual(["imageBase64", "mimeType", "prompt"]);
        expect(Object.keys(INPUT).sort()).toEqual(["description", "fat", "imageBase64", "mimeType"]);
    });
});

describe("analyzeMeal reservation failures", () => {
    it.each([
        ["daily_limit_reached"],
        ["anonymous_not_allowed"],
        ["unauthenticated"],
    ] as const)("%s never calls the model, consumes or releases", async (reason) => {
        const h = harness({ reserve: { ok: false, reason } });
        const result = await run(h);
        expect(result).toMatchObject({ ok: false, error: reason });
        expect(h.model.analyze).not.toHaveBeenCalled();
        expect(h.quota.consume).not.toHaveBeenCalled();
        expect(h.quota.release).not.toHaveBeenCalled();
    });

    it("reports zero remaining uses when the limit is reached", async () => {
        const h = harness({ reserve: { ok: false, reason: "daily_limit_reached" } });
        const result = await run(h);
        expect(result).toEqual({ ok: false, error: "daily_limit_reached", remaining: 0 });
    });

    it("maps an unexpected reserve error to analysis_failed without calling the model", async () => {
        const h = harness({ reserve: { ok: false, reason: "error" } });
        const result = await run(h);
        expect(result).toMatchObject({ ok: false, error: "analysis_failed" });
        expect(h.model.analyze).not.toHaveBeenCalled();
    });
});

describe("analyzeMeal failures after reserving", () => {
    const failures: Array<[string, Harness, string]> = [
        ["models unavailable", harness({ model: { ok: false, kind: "unavailable" } }), "models_unavailable"],
        ["model error", harness({ model: { ok: false, kind: "error", detail: "http 400" } }), "analysis_failed"],
        ["model throws", harness({ model: new Error("network") }), "analysis_failed"],
        [
            "invalid JSON from the model",
            harness({ model: { ok: true, body: { candidates: [{ content: { parts: [{ text: "not json" }] } }] }, model: "m" } }),
            "analysis_failed",
        ],
        ["no candidates", harness({ model: { ok: true, body: {}, model: "m" } }), "analysis_failed"],
    ];

    it.each(failures)("%s releases exactly once and never consumes", async (_label, h, error) => {
        const result = await run(h);
        expect(result).toMatchObject({ ok: false, error });
        expect(h.quota.release).toHaveBeenCalledTimes(1);
        expect(h.quota.release).toHaveBeenCalledWith(RESERVATION_ID);
        expect(h.quota.consume).not.toHaveBeenCalled();
    });

    it("logs the parse reason", async () => {
        const h = harness({ model: { ok: true, body: {}, model: "m" } });
        await run(h);
        expect(h.logger.warn).toHaveBeenCalledWith("parse_failed", { reason: "no_candidates", model: "m" });
    });

    it("still returns the failure when release throws, and logs it", async () => {
        const h = harness({ model: { ok: false, kind: "unavailable" }, release: new Error("db down") });
        const result = await run(h);
        expect(result).toMatchObject({ ok: false, error: "models_unavailable" });
        expect(h.logger.warn).toHaveBeenCalledWith("release_failed", expect.anything());
    });

    it("reports remaining uses on failure when it can be read", async () => {
        const h = harness({ model: { ok: false, kind: "unavailable" }, remaining: 6 });
        const result = await run(h);
        expect(result).toEqual({ ok: false, error: "models_unavailable", remaining: 6 });
    });
});

describe("analyzeMeal cooking fats", () => {
    // The user reports cooking fat with the fat question, so fats the model lists
    // would be counted twice (seen with a real photo: model oil 5 g + answer 5 g).
    const FAT_TABLE: readonly NutritionEntry[] = [
        ...TEST_TABLE.map((entry) => (entry.name === "Aceite vegetal" ? { ...entry, cookingFat: true } : entry)),
        { name: "Aceite de girasol", kcal: 884, protein: 0, carbs: 0, fat: 100, source: "test", verified: true, cookingFat: true },
        { name: "Manteca", kcal: 717, protein: 0.9, carbs: 0.1, fat: 81, source: "test", aliases: ["mantequilla"], verified: true, cookingFat: true },
    ];

    const bodyWith = (extra: Array<{ name: string; grams: number }>) =>
        geminiBody({
            name: "Pollo con arroz",
            ingredients: [{ name: "Arroz blanco cocido", grams: 150 }, ...extra],
        });

    const runWith = (h: Harness, fat: AnalyzeMealInput["fat"]) =>
        analyzeMeal({ ...INPUT, fat }, { quota: h.quota, model: h.model, table: FAT_TABLE, logger: h.logger });

    it("drops cooking fats listed by the model and keeps the user's fat line", async () => {
        const h = harness({ model: { ok: true, body: bodyWith([{ name: "Aceite de girasol", grams: 5 }]), model: "m" } });
        const result = await runWith(h, "drizzle");

        expect(result.ok).toBe(true);
        if (!result.ok) return;
        expect(result.lines.map((line) => line.name)).toEqual(["Arroz blanco cocido", "Aceite vegetal"]);
        expect(result.lines.find((line) => line.name === "Aceite vegetal")?.grams).toBe(5);
    });

    it("drops a cooking fat matched through an alias", async () => {
        const h = harness({ model: { ok: true, body: bodyWith([{ name: "MANTEQUILLA", grams: 10 }]), model: "m" } });
        const result = await runWith(h, "none");

        expect(result.ok).toBe(true);
        if (!result.ok) return;
        expect(result.lines.map((line) => line.name)).toEqual(["Arroz blanco cocido"]);
    });

    it("logs how many fat lines it dropped", async () => {
        const h = harness({
            model: {
                ok: true,
                body: bodyWith([
                    { name: "Aceite de girasol", grams: 5 },
                    { name: "Manteca", grams: 10 },
                ]),
                model: "m",
            },
        });
        await runWith(h, "tbsp");
        expect(h.logger.warn).toHaveBeenCalledWith("dropped_cooking_fat", { count: 2, model: "m" });
    });

    it("fails and releases the use when only cooking fats were found and the user reported none", async () => {
        const body = geminiBody({ name: "Aceite", ingredients: [{ name: "Aceite de girasol", grams: 14 }] });
        const h = harness({ model: { ok: true, body, model: "m" } });
        const result = await runWith(h, "none");

        expect(result).toMatchObject({ ok: false, error: "analysis_failed" });
        expect(h.quota.release).toHaveBeenCalledTimes(1);
        expect(h.quota.consume).not.toHaveBeenCalled();
    });
});
