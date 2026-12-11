import { mealEntryFromRow, mealEntryToRow, type MealEntryWithUser } from "../meal-entry-mapper";

const MEAL: MealEntryWithUser = {
    id: "m1",
    userId: "u1",
    eatenOn: "2026-12-10",
    name: "Milanesa con arroz",
    ingredients: [
        { name: "Milanesa de pollo al horno", grams: 180, matched: true },
        { name: "Salsa rara", grams: 40, matched: false, modelKcalPer100g: 120 },
    ],
    kcal: 612,
    protein: 41.5,
    carbs: 58.2,
    fat: 21,
    source: "photo",
};

describe("meal entry mapper", () => {
    it("round-trips a meal", () => {
        expect(mealEntryFromRow(mealEntryToRow(MEAL))).toEqual(MEAL);
    });

    it("writes snake_case columns and leaves timestamps to the server", () => {
        const row = mealEntryToRow(MEAL);
        expect(row).toEqual({
            id: "m1",
            user_id: "u1",
            eaten_on: "2026-12-10",
            name: "Milanesa con arroz",
            ingredients: [
                { name: "Milanesa de pollo al horno", grams: 180, matched: true },
                { name: "Salsa rara", grams: 40, matched: false, model_kcal_per_100g: 120 },
            ],
            kcal: 612,
            protein: 41.5,
            carbs: 58.2,
            fat: 21,
            source: "photo",
        });
        expect(row).not.toHaveProperty("created_at");
        expect(row).not.toHaveProperty("updated_at");
    });

    it("reads numeric columns that arrive as strings (Postgres numeric)", () => {
        const meal = mealEntryFromRow({
            id: "m1",
            user_id: "u1",
            eaten_on: "2026-12-10",
            name: "x",
            ingredients: [],
            kcal: "612.50",
            protein: "41.5",
            carbs: "58.2",
            fat: "21",
            source: "manual",
        });
        expect(meal.kcal).toBe(612.5);
        expect(meal.protein).toBe(41.5);
        expect(meal.source).toBe("manual");
    });

    it("tolerates garbage rows without throwing", () => {
        expect(mealEntryFromRow(null)).toEqual({
            id: "",
            userId: "",
            eatenOn: "",
            name: "",
            ingredients: [],
            kcal: 0,
            protein: 0,
            carbs: 0,
            fat: 0,
            source: "manual",
        });
        expect(mealEntryFromRow({ source: "bogus" }).source).toBe("manual");
    });

    it("drops malformed ingredients and keeps valid ones", () => {
        const meal = mealEntryFromRow({
            ingredients: [
                { name: "Arroz blanco cocido", grams: "150", matched: true },
                "nope",
                { name: "", grams: 10 },
                { name: "Sin gramos" },
                { name: "Negativo", grams: -5 },
                { name: "Salsa", grams: 20, matched: false, model_kcal_per_100g: "90" },
                { name: "Cruda", grams: 30, matched: "yes", model_kcal_per_100g: -3 },
            ],
        });
        expect(meal.ingredients).toEqual([
            { name: "Arroz blanco cocido", grams: 150, matched: true },
            { name: "Salsa", grams: 20, matched: false, modelKcalPer100g: 90 },
            { name: "Cruda", grams: 30, matched: false },
        ]);
    });

    it("tolerates a non-array ingredients column", () => {
        expect(mealEntryFromRow({ ingredients: "oops" }).ingredients).toEqual([]);
        expect(mealEntryFromRow({ ingredients: { a: 1 } }).ingredients).toEqual([]);
    });
});
