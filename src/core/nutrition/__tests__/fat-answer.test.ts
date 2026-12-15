import { TEST_TABLE } from "../__fixtures__/test-table";
import {
    COOKING_OIL_NAME,
    FAT_ANSWERS,
    FAT_GRAMS,
    FAT_OPTIONS,
    fatAnswerToIngredient,
    isFatAnswer,
} from "../fat-answer";

describe("fat answer", () => {
    it("maps each answer to the agreed grams", () => {
        expect(FAT_GRAMS).toEqual({ none: 0, drizzle: 5, tbsp: 14, tbsp2plus: 28 });
    });

    it("exports an option list the UI can render, one per answer, in order", () => {
        expect(FAT_OPTIONS.map((o) => o.value)).toEqual([...FAT_ANSWERS]);
        expect(FAT_OPTIONS.map((o) => o.grams)).toEqual([0, 5, 14, 28]);
        for (const option of FAT_OPTIONS) expect(option.label.trim()).not.toBe("");
    });

    it("turns 'none' into no ingredient line", () => {
        expect(fatAnswerToIngredient("none")).toBeNull();
    });

    it("turns the other answers into an explicit matched oil line", () => {
        expect(fatAnswerToIngredient("drizzle")).toEqual({ name: COOKING_OIL_NAME, grams: 5, matched: true });
        expect(fatAnswerToIngredient("tbsp")).toEqual({ name: COOKING_OIL_NAME, grams: 14, matched: true });
        expect(fatAnswerToIngredient("tbsp2plus")).toEqual({ name: COOKING_OIL_NAME, grams: 28, matched: true });
    });

    it("names an entry that exists in the table", () => {
        expect(TEST_TABLE.some((e) => e.name === COOKING_OIL_NAME)).toBe(true);
    });

    it("validates raw values", () => {
        expect(isFatAnswer("tbsp")).toBe(true);
        expect(isFatAnswer("lots")).toBe(false);
        expect(isFatAnswer(undefined)).toBe(false);
    });
});
