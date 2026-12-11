import { TEST_TABLE } from "../__fixtures__/test-table";
import { findEntry, matchIngredients } from "../match";

describe("findEntry", () => {
    it("matches the exact name", () => {
        expect(findEntry(TEST_TABLE, "Arroz blanco cocido")?.name).toBe("Arroz blanco cocido");
    });

    it("matches ignoring case and accents", () => {
        expect(findEntry(TEST_TABLE, "ARROZ BLANCO COCIDO")?.name).toBe("Arroz blanco cocido");
        expect(findEntry(TEST_TABLE, "noquis de papa")?.name).toBe("Ñoquis de papa");
    });

    it("matches an alias ignoring case and accents", () => {
        expect(findEntry(TEST_TABLE, "Arroz Hervido")?.name).toBe("Arroz blanco cocido");
        expect(findEntry(TEST_TABLE, "gnocchi")?.name).toBe("Ñoquis de papa");
    });

    it("prefers an exact name over a normalized match", () => {
        const table = [
            { ...TEST_TABLE[0], name: "pan", aliases: undefined },
            { ...TEST_TABLE[1], name: "Pan" },
        ];
        expect(findEntry(table, "Pan")?.name).toBe("Pan");
    });

    it("returns undefined when nothing matches", () => {
        expect(findEntry(TEST_TABLE, "Milanesa napolitana")).toBeUndefined();
        expect(findEntry(TEST_TABLE, "")).toBeUndefined();
    });
});

describe("matchIngredients", () => {
    it("uses the canonical table name for matches", () => {
        const [line] = matchIngredients([{ name: "arroz hervido", grams: 150 }], TEST_TABLE);
        expect(line).toEqual({ name: "Arroz blanco cocido", grams: 150, matched: true });
    });

    it("keeps unmatched ingredients flagged, with the model estimate when present", () => {
        const lines = matchIngredients(
            [
                { name: "Milanesa napolitana", grams: 200, kcalPer100g: 250 },
                { name: "Salsa rara", grams: 40 },
            ],
            TEST_TABLE
        );
        expect(lines).toEqual([
            { name: "Milanesa napolitana", grams: 200, matched: false, modelKcalPer100g: 250 },
            { name: "Salsa rara", grams: 40, matched: false },
        ]);
    });

    it("ignores the model estimate when the ingredient matches", () => {
        const [line] = matchIngredients([{ name: "Arroz blanco cocido", grams: 100, kcalPer100g: 999 }], TEST_TABLE);
        expect(line.modelKcalPer100g).toBeUndefined();
        expect(line.matched).toBe(true);
    });
});
