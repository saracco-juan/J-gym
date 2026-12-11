import type { MealEntry } from "@/core/mappers";
import { dailyTotals, recentMealsForReuse, reuseMeal, REUSE_LIST_LIMIT } from "../meal-history";

const meal = (over: Partial<MealEntry> & { id: string }): MealEntry => ({
    eatenOn: "2026-12-10",
    name: "Milanesa con puré",
    ingredients: [{ name: "Milanesa", grams: 150, matched: true }],
    kcal: 600,
    protein: 30,
    carbs: 50,
    fat: 20,
    source: "photo",
    ...over,
});

describe("reuseMeal", () => {
    it("copies the meal to today as a reused entry with a new id", () => {
        const source = meal({ id: "old" });
        const copy = reuseMeal(source, new Date("2026-12-12T15:00:00Z"), "new");
        expect(copy).toEqual({ ...source, id: "new", eatenOn: "2026-12-12", source: "reused" });
        expect(copy.ingredients).not.toBe(source.ingredients);
        expect(source.id).toBe("old");
    });

    it("uses the Buenos Aires day, not the UTC day", () => {
        expect(reuseMeal(meal({ id: "a" }), new Date("2026-12-12T01:00:00Z"), "b").eatenOn).toBe("2026-12-11");
    });
});

describe("recentMealsForReuse", () => {
    it("returns the most recent first and drops repeats of the same name and kcal", () => {
        const entries = [
            meal({ id: "1", eatenOn: "2026-12-08", name: "Ensalada", kcal: 300 }),
            meal({ id: "2", eatenOn: "2026-12-10", name: "Milanesa", kcal: 600 }),
            meal({ id: "3", eatenOn: "2026-12-09", name: "  milanesa ", kcal: 600 }),
            meal({ id: "4", eatenOn: "2026-12-09", name: "Milanesa", kcal: 650 }),
        ];
        expect(recentMealsForReuse(entries).map((e) => e.id)).toEqual(["2", "4", "1"]);
    });

    it("keeps the given order among meals of the same day", () => {
        const entries = [
            meal({ id: "a", name: "A", kcal: 1 }),
            meal({ id: "b", name: "B", kcal: 2 }),
        ];
        expect(recentMealsForReuse(entries).map((e) => e.id)).toEqual(["a", "b"]);
    });

    it("caps the list", () => {
        const entries = Array.from({ length: 40 }, (_, i) => meal({ id: String(i), name: `Plato ${i}`, kcal: i }));
        expect(recentMealsForReuse(entries)).toHaveLength(REUSE_LIST_LIMIT);
        expect(recentMealsForReuse(entries, 5)).toHaveLength(5);
    });

    it("does not mutate the input", () => {
        const entries = [meal({ id: "1", eatenOn: "2026-12-01" }), meal({ id: "2", name: "Otro", eatenOn: "2026-12-05" })];
        const copy = [...entries];
        recentMealsForReuse(entries);
        expect(entries).toEqual(copy);
    });
});

describe("dailyTotals", () => {
    it("sums kcal and macros and rounds for display", () => {
        const totals = dailyTotals([
            meal({ id: "1", kcal: 500.4, protein: 20.04, carbs: 40.06, fat: 10 }),
            meal({ id: "2", kcal: 300.4, protein: 5.03, carbs: 10, fat: 0.05 }),
        ]);
        expect(totals).toEqual({ kcal: 801, protein: 25.1, carbs: 50.1, fat: 10.1 });
    });

    it("is zero with no meals", () => {
        expect(dailyTotals([])).toEqual({ kcal: 0, protein: 0, carbs: 0, fat: 0 });
    });
});
