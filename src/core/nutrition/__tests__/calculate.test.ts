import { TEST_TABLE } from "../__fixtures__/test-table";
import { calculateMeal, roundTotals, sumLines } from "../calculate";
import type { AnalyzedIngredient } from "../types";

describe("calculateMeal", () => {
    it("computes kcal and macros from the table, per gram", () => {
        const ingredients: AnalyzedIngredient[] = [{ name: "Arroz blanco cocido", grams: 200, matched: true }];
        const { lines, totals } = calculateMeal(ingredients, TEST_TABLE);
        expect(lines[0]).toMatchObject({ name: "Arroz blanco cocido", grams: 200, matched: true, estimate: "table" });
        expect(totals).toEqual({ kcal: 260, protein: 5, carbs: 56, fat: 0.6, grams: 200 });
    });

    it("sums several lines without rounding", () => {
        const { totals } = calculateMeal(
            [
                { name: "Arroz blanco cocido", grams: 133, matched: true },
                { name: "Pechuga de pollo a la plancha", grams: 117, matched: true },
            ],
            TEST_TABLE
        );
        expect(totals.kcal).toBeCloseTo(133 * 1.3 + 117 * 1.65, 10);
        expect(totals.grams).toBe(250);
    });

    it("uses the model estimate for unmatched ingredients, with macros unknown", () => {
        const { lines, totals } = calculateMeal(
            [{ name: "Milanesa napolitana", grams: 200, matched: false, modelKcalPer100g: 250 }],
            TEST_TABLE
        );
        expect(lines[0]).toMatchObject({
            matched: false,
            kcal: 500,
            protein: 0,
            carbs: 0,
            fat: 0,
            estimate: "model",
            macrosKnown: false,
        });
        expect(totals).toEqual({ kcal: 500, protein: 0, carbs: 0, fat: 0, grams: 200 });
    });

    it("keeps unmatched ingredients with no estimate at 0 kcal, flagged", () => {
        const { lines, totals } = calculateMeal(
            [{ name: "Salsa rara", grams: 40, matched: false }],
            TEST_TABLE
        );
        expect(lines[0]).toMatchObject({ kcal: 0, estimate: "none", macrosKnown: false, matched: false });
        expect(totals.kcal).toBe(0);
        expect(totals.grams).toBe(40);
    });

    it("treats a matched line whose entry vanished from the table as unmatched", () => {
        const { lines } = calculateMeal([{ name: "Ghost food", grams: 50, matched: true }], TEST_TABLE);
        expect(lines[0]).toMatchObject({ matched: false, estimate: "none", kcal: 0 });
    });

    it("returns zero totals for no ingredients", () => {
        expect(calculateMeal([], TEST_TABLE).totals).toEqual({ kcal: 0, protein: 0, carbs: 0, fat: 0, grams: 0 });
    });

    it("includes the fat line like any other ingredient", () => {
        const { totals } = calculateMeal(
            [
                { name: "Pechuga de pollo a la plancha", grams: 100, matched: true },
                { name: "Aceite vegetal", grams: 14, matched: true },
            ],
            TEST_TABLE
        );
        expect(totals.kcal).toBeCloseTo(165 + 14 * 8.84, 10);
        expect(totals.fat).toBeCloseTo(3.6 + 14, 10);
    });
});

describe("sumLines", () => {
    it("sums line values", () => {
        const total = sumLines([
            { name: "a", grams: 10, matched: true, kcal: 1, protein: 2, carbs: 3, fat: 4, estimate: "table", macrosKnown: true },
            { name: "b", grams: 5, matched: true, kcal: 10, protein: 20, carbs: 30, fat: 40, estimate: "table", macrosKnown: true },
        ]);
        expect(total).toEqual({ kcal: 11, protein: 22, carbs: 33, fat: 44, grams: 15 });
    });
});

describe("roundTotals", () => {
    it("rounds kcal to whole numbers and macros to one decimal", () => {
        expect(roundTotals({ kcal: 412.5, protein: 31.04, carbs: 12.96, fat: 9.25, grams: 250.04 })).toEqual({
            kcal: 413,
            protein: 31,
            carbs: 13,
            fat: 9.3,
            grams: 250,
        });
    });

    it("does not change the input", () => {
        const totals = { kcal: 1.4, protein: 1.44, carbs: 1.46, fat: 1.5, grams: 9 };
        roundTotals(totals);
        expect(totals.kcal).toBe(1.4);
    });
});
