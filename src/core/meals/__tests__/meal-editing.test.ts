import { NUTRITION_TABLE, type IngredientNutrition } from "@/core/nutrition";
import {
    addFreeFood,
    addTableFood,
    buildMealEntry,
    lineFlag,
    linesFromAnalysis,
    MAX_LINE_GRAMS,
    removeLine,
    setLineGrams,
    summarizeLines,
    validateGrams,
    validateMeal,
    type ReviewLine,
} from "../meal-editing";

const table = NUTRITION_TABLE;
const rice = table.find((e) => e.name === "Arroz blanco cocido") ?? table[0];

let counter = 0;
const newId = (): string => `id-${++counter}`;

const tableLine = (grams: number, id = "a"): ReviewLine => ({
    id,
    ingredient: { name: rice.name, grams, matched: true },
    userDefined: false,
});

describe("validateGrams", () => {
    it.each([
        [1, null],
        [150, null],
        [MAX_LINE_GRAMS, null],
        [0, "invalid"],
        [-5, "invalid"],
        [Number.NaN, "invalid"],
        [Number.POSITIVE_INFINITY, "invalid"],
        [MAX_LINE_GRAMS + 1, "too-much"],
    ])("%p -> %p", (grams, expected) => {
        expect(validateGrams(grams)).toBe(expected);
    });
});

describe("linesFromAnalysis", () => {
    const lines: IngredientNutrition[] = [
        { name: rice.name, grams: 100, matched: true, kcal: 130, protein: 2, carbs: 28, fat: 0.3, estimate: "table", macrosKnown: true },
        { name: "Milanesa casera", grams: 50, matched: false, kcal: 100, protein: 0, carbs: 0, fat: 0, estimate: "model", macrosKnown: false },
        { name: "Salsa rara", grams: 30, matched: false, kcal: 0, protein: 0, carbs: 0, fat: 0, estimate: "none", macrosKnown: false },
    ];

    it("keeps the table name for matched lines and derives the model estimate per 100 g", () => {
        const result = linesFromAnalysis(lines, newId);
        expect(result.map((l) => l.ingredient)).toEqual([
            { name: rice.name, grams: 100, matched: true },
            { name: "Milanesa casera", grams: 50, matched: false, modelKcalPer100g: 200 },
            { name: "Salsa rara", grams: 30, matched: false },
        ]);
        expect(result.every((l) => !l.userDefined)).toBe(true);
        expect(new Set(result.map((l) => l.id)).size).toBe(3);
    });
});

describe("lineFlag", () => {
    it("tells where the numbers of a line come from", () => {
        expect(lineFlag(tableLine(100))).toBe("table");
        expect(lineFlag({ id: "b", ingredient: { name: "X", grams: 10, matched: false, modelKcalPer100g: 100 }, userDefined: false })).toBe("ai-estimate");
        expect(lineFlag({ id: "c", ingredient: { name: "X", grams: 10, matched: false }, userDefined: false })).toBe("no-data");
        expect(lineFlag({ id: "d", ingredient: { name: "X", grams: 10, matched: false, modelKcalPer100g: 100 }, userDefined: true })).toBe("user-estimate");
    });
});

describe("setLineGrams and removeLine", () => {
    it("changes only the targeted line and does not mutate", () => {
        const lines = [tableLine(100, "a"), tableLine(50, "b")];
        const next = setLineGrams(lines, "b", 80);
        expect(next[1].ingredient.grams).toBe(80);
        expect(next[0]).toBe(lines[0]);
        expect(lines[1].ingredient.grams).toBe(50);
    });

    it("stores 0 for a non finite value so the line fails validation", () => {
        expect(setLineGrams([tableLine(100, "a")], "a", Number.NaN)[0].ingredient.grams).toBe(0);
    });

    it("removes a line by id", () => {
        expect(removeLine([tableLine(1, "a"), tableLine(2, "b")], "a").map((l) => l.id)).toEqual(["b"]);
    });
});

describe("addTableFood", () => {
    it("adds a matched line with the canonical table name", () => {
        const result = addTableFood([], rice.name.toLowerCase(), 120, table, newId);
        expect(result.ok).toBe(true);
        if (result.ok) {
            expect(result.lines).toHaveLength(1);
            expect(result.lines[0].ingredient).toEqual({ name: rice.name, grams: 120, matched: true });
            expect(result.lines[0].userDefined).toBe(false);
        }
    });

    it("rejects bad grams and unknown foods", () => {
        expect(addTableFood([], rice.name, 0, table, newId)).toEqual({ ok: false, error: "invalid-grams" });
        expect(addTableFood([], rice.name, MAX_LINE_GRAMS + 1, table, newId)).toEqual({ ok: false, error: "too-much-grams" });
        expect(addTableFood([], "no existe este alimento", 100, table, newId)).toEqual({ ok: false, error: "unknown-food" });
    });
});

describe("addFreeFood", () => {
    it("adds an unmatched user defined line with its kcal per 100 g", () => {
        const result = addFreeFood([], "  Alfajor casero ", 60, 450, newId);
        expect(result.ok).toBe(true);
        if (result.ok) {
            expect(result.lines[0].ingredient).toEqual({ name: "Alfajor casero", grams: 60, matched: false, modelKcalPer100g: 450 });
            expect(result.lines[0].userDefined).toBe(true);
        }
    });

    it("rejects an empty name, bad kcal and bad grams", () => {
        expect(addFreeFood([], "  ", 60, 450, newId)).toEqual({ ok: false, error: "empty-name" });
        expect(addFreeFood([], "X", 60, -1, newId)).toEqual({ ok: false, error: "invalid-kcal" });
        expect(addFreeFood([], "X", 60, 901, newId)).toEqual({ ok: false, error: "invalid-kcal" });
        expect(addFreeFood([], "X", 60, Number.NaN, newId)).toEqual({ ok: false, error: "invalid-kcal" });
        expect(addFreeFood([], "X", 0, 100, newId)).toEqual({ ok: false, error: "invalid-grams" });
    });

    it("accepts 0 kcal per 100 g (water, tea)", () => {
        expect(addFreeFood([], "Agua", 300, 0, newId).ok).toBe(true);
    });
});

describe("summarizeLines", () => {
    it("computes rounded totals from the table and the user estimates", () => {
        const free = addFreeFood([tableLine(200, "a")], "Alfajor", 50, 400, newId);
        if (!free.ok) throw new Error("setup");
        const summary = summarizeLines(free.lines, table);
        expect(summary.totals.kcal).toBe(Math.round(rice.kcal * 2 + 200));
        expect(summary.totals.kcal).toBe(Math.round(summary.totals.kcal));
        expect(summary.lines).toHaveLength(2);
    });

    it("is zero for no lines", () => {
        expect(summarizeLines([], table).totals).toEqual({ kcal: 0, protein: 0, carbs: 0, fat: 0, grams: 0 });
    });
});

describe("validateMeal", () => {
    it("needs at least one line", () => {
        expect(validateMeal([])).toBe("no-lines");
    });
    it("flags any line with bad grams", () => {
        expect(validateMeal([tableLine(100, "a"), tableLine(0, "b")])).toBe("bad-grams");
        expect(validateMeal([tableLine(MAX_LINE_GRAMS + 1, "a")])).toBe("bad-grams");
    });
    it("accepts valid lines", () => {
        expect(validateMeal([tableLine(100)])).toBeNull();
    });
});

describe("buildMealEntry", () => {
    const now = new Date("2026-12-12T02:30:00Z"); // 23:30 on the 11th in Buenos Aires

    it("builds an entry for the Buenos Aires day with rounded totals", () => {
        const result = buildMealEntry({ id: "m1", name: "  Arroz  ", lines: [tableLine(100)], source: "manual", table, now });
        expect(result.ok).toBe(true);
        if (result.ok) {
            expect(result.entry).toEqual({
                id: "m1",
                eatenOn: "2026-12-11",
                name: "Arroz",
                ingredients: [{ name: rice.name, grams: 100, matched: true }],
                kcal: Math.round(rice.kcal),
                protein: Math.round(rice.protein * 10) / 10,
                carbs: Math.round(rice.carbs * 10) / 10,
                fat: Math.round(rice.fat * 10) / 10,
                source: "manual",
            });
        }
    });

    it("falls back to a default name and caps a long one", () => {
        const blank = buildMealEntry({ id: "m", name: "   ", lines: [tableLine(100)], source: "photo", table, now });
        const long = buildMealEntry({ id: "m", name: "x".repeat(200), lines: [tableLine(100)], source: "photo", table, now });
        expect(blank.ok && blank.entry.name).toBe("Comida");
        expect(long.ok && long.entry.name.length).toBe(80);
    });

    it("refuses an invalid meal", () => {
        expect(buildMealEntry({ id: "m", name: "", lines: [], source: "manual", table, now })).toEqual({ ok: false, error: "no-lines" });
        expect(buildMealEntry({ id: "m", name: "", lines: [tableLine(0)], source: "manual", table, now })).toEqual({ ok: false, error: "bad-grams" });
    });
});
