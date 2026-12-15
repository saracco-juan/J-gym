import { COOKING_OIL_NAME } from "../fat-answer";
import { normalizeName } from "../normalize";
import { NUTRITION_TABLE } from "../table";

describe("nutrition table data", () => {
    it("has a sensible number of rows", () => {
        expect(NUTRITION_TABLE.length).toBeGreaterThanOrEqual(150);
        expect(NUTRITION_TABLE.length).toBeLessThanOrEqual(260);
    });

    it("has unique names and aliases, ignoring case and accents", () => {
        const seen = new Map<string, string>();
        const clashes: string[] = [];
        for (const entry of NUTRITION_TABLE) {
            for (const label of [entry.name, ...(entry.aliases ?? [])]) {
                const key = normalizeName(label);
                const owner = seen.get(key);
                if (owner !== undefined) clashes.push(`"${label}" (${entry.name}) clashes with ${owner}`);
                else seen.set(key, entry.name);
            }
        }
        expect(clashes).toEqual([]);
    });

    it("has finite non-negative numbers and at most 900 kcal per 100 g", () => {
        for (const e of NUTRITION_TABLE) {
            for (const value of [e.kcal, e.protein, e.carbs, e.fat]) {
                expect(Number.isFinite(value)).toBe(true);
                expect(value).toBeGreaterThanOrEqual(0);
            }
            expect(e.kcal).toBeLessThanOrEqual(900);
        }
    });

    it("keeps the macro energy close to kcal (Atwater factors)", () => {
        const offenders: string[] = [];
        for (const e of NUTRITION_TABLE) {
            const fromMacros = 4 * e.protein + 4 * e.carbs + 9 * e.fat;
            const tolerance = Math.max(0.25 * e.kcal, 40);
            if (Math.abs(fromMacros - e.kcal) > tolerance) {
                offenders.push(`${e.name}: kcal ${e.kcal} vs macros ${fromMacros.toFixed(0)}`);
            }
        }
        expect(offenders).toEqual([]);
    });

    it("has a source, a trimmed name and a verified flag on every row", () => {
        for (const e of NUTRITION_TABLE) {
            expect(e.name).toBe(e.name.trim());
            expect(e.name).not.toBe("");
            expect(e.source.trim()).not.toBe("");
            expect(typeof e.verified).toBe("boolean");
            expect(
                e.source.startsWith("USDA FoodData Central") || e.source.startsWith("ARGENFOODS")
            ).toBe(true);
        }
    });

    it("contains the cooking oil used by the fat answer", () => {
        const oil = NUTRITION_TABLE.find((e) => e.name === COOKING_OIL_NAME);
        expect(oil).toBeDefined();
        expect(oil?.fat).toBeGreaterThanOrEqual(99);
    });

    it("covers the Argentine staples", () => {
        const names = NUTRITION_TABLE.map((e) => normalizeName(e.name)).join("|");
        for (const food of ["milanesa", "empanada", "asado de tira", "vacio", "matambre", "chorizo", "morcilla", "entrana", "medialuna", "dulce de leche", "mate", "pan frances", "noquis", "provoleta", "alfajor", "choripan", "pizza"]) {
            expect(names).toContain(food);
        }
    });
});
