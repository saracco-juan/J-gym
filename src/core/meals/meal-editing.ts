/**
 * Editing rules of the meal review screen: the lines of a meal (from the photo
 * analysis, from the table or typed by the user), their validation and the
 * entry that gets saved. Pure functions: ids come from the caller.
 */

import type { MealEntry, MealSource } from "../mappers/meal-entry-mapper";
import {
    calculateMeal,
    findEntry,
    MAX_KCAL_PER_100G,
    quotaDayKey,
    roundTotals,
    type AnalyzedIngredient,
    type IngredientNutrition,
    type MealTotals,
    type NutritionEntry,
} from "../nutrition";

export const MAX_LINE_GRAMS = 3000;
export const MAX_FOOD_NAME_LENGTH = 60;
export const MAX_MEAL_NAME_LENGTH = 80;
export const DEFAULT_MEAL_NAME = "Comida";

/** One editable ingredient of the meal under review. */
export interface ReviewLine {
    id: string;
    ingredient: AnalyzedIngredient;
    /** True when the user typed the food and its kcal (not the model, not the table). */
    userDefined: boolean;
}

export type GramsError = "invalid" | "too-much";

export function validateGrams(grams: number): GramsError | null {
    if (!Number.isFinite(grams) || grams <= 0) return "invalid";
    if (grams > MAX_LINE_GRAMS) return "too-much";
    return null;
}

/** Where the numbers of a line come from, for the flag shown next to it. */
export type LineFlag = "table" | "ai-estimate" | "user-estimate" | "no-data";

export function lineFlag(line: ReviewLine): LineFlag {
    const { ingredient } = line;
    if (ingredient.matched) return "table";
    if (ingredient.modelKcalPer100g === undefined) return "no-data";
    return line.userDefined ? "user-estimate" : "ai-estimate";
}

/** Lines of an analysis result. The model estimate per 100 g is recovered from the line's kcal. */
export function linesFromAnalysis(lines: readonly IngredientNutrition[], newId: () => string): ReviewLine[] {
    return lines.map((line) => {
        const ingredient: AnalyzedIngredient = { name: line.name, grams: line.grams, matched: line.matched };
        if (!line.matched && line.estimate === "model" && line.grams > 0) {
            ingredient.modelKcalPer100g = Math.round(((line.kcal * 100) / line.grams) * 10) / 10;
        }
        return { id: newId(), ingredient, userDefined: false };
    });
}

export function setLineGrams(lines: readonly ReviewLine[], id: string, grams: number): ReviewLine[] {
    const safe = Number.isFinite(grams) ? grams : 0;
    return lines.map((line) =>
        line.id === id ? { ...line, ingredient: { ...line.ingredient, grams: safe } } : line
    );
}

export function removeLine(lines: readonly ReviewLine[], id: string): ReviewLine[] {
    return lines.filter((line) => line.id !== id);
}

export type AddFoodError = "invalid-grams" | "too-much-grams" | "unknown-food" | "empty-name" | "invalid-kcal";
export type AddFoodResult = { ok: true; lines: ReviewLine[] } | { ok: false; error: AddFoodError };

function gramsError(grams: number): AddFoodError | null {
    const problem = validateGrams(grams);
    if (problem === "invalid") return "invalid-grams";
    if (problem === "too-much") return "too-much-grams";
    return null;
}

/** Adds a food of the nutrition table (the name is resolved to the canonical one). */
export function addTableFood(
    lines: readonly ReviewLine[],
    name: string,
    grams: number,
    table: readonly NutritionEntry[],
    newId: () => string
): AddFoodResult {
    const badGrams = gramsError(grams);
    if (badGrams) return { ok: false, error: badGrams };
    const entry = findEntry(table, name);
    if (!entry) return { ok: false, error: "unknown-food" };
    const line: ReviewLine = {
        id: newId(),
        ingredient: { name: entry.name, grams, matched: true },
        userDefined: false,
    };
    return { ok: true, lines: [...lines, line] };
}

/** Adds a food that is not in the table, with the kcal per 100 g the user typed. */
export function addFreeFood(
    lines: readonly ReviewLine[],
    name: string,
    grams: number,
    kcalPer100g: number,
    newId: () => string
): AddFoodResult {
    const cleanName = name.trim().slice(0, MAX_FOOD_NAME_LENGTH).trim();
    if (cleanName === "") return { ok: false, error: "empty-name" };
    const badGrams = gramsError(grams);
    if (badGrams) return { ok: false, error: badGrams };
    if (!Number.isFinite(kcalPer100g) || kcalPer100g < 0 || kcalPer100g > MAX_KCAL_PER_100G) {
        return { ok: false, error: "invalid-kcal" };
    }
    const line: ReviewLine = {
        id: newId(),
        ingredient: { name: cleanName, grams, matched: false, modelKcalPer100g: kcalPer100g },
        userDefined: true,
    };
    return { ok: true, lines: [...lines, line] };
}

export interface ReviewSummary {
    lines: IngredientNutrition[];
    /** Rounded for display and storage. */
    totals: MealTotals;
}

export function summarizeLines(lines: readonly ReviewLine[], table: readonly NutritionEntry[]): ReviewSummary {
    const calculation = calculateMeal(
        lines.map((line) => line.ingredient),
        table
    );
    return { lines: calculation.lines, totals: roundTotals(calculation.totals) };
}

export type MealError = "no-lines" | "bad-grams";

export function validateMeal(lines: readonly ReviewLine[]): MealError | null {
    if (lines.length === 0) return "no-lines";
    if (lines.some((line) => validateGrams(line.ingredient.grams) !== null)) return "bad-grams";
    return null;
}

export interface BuildMealInput {
    id: string;
    name: string;
    lines: readonly ReviewLine[];
    source: MealSource;
    table: readonly NutritionEntry[];
    now: Date;
}

export type BuildMealResult = { ok: true; entry: MealEntry } | { ok: false; error: MealError };

/** The entry to save: today's Buenos Aires day, the confirmed ingredients and rounded totals. */
export function buildMealEntry(input: BuildMealInput): BuildMealResult {
    const error = validateMeal(input.lines);
    if (error) return { ok: false, error };
    const { totals } = summarizeLines(input.lines, input.table);
    const name = input.name.trim().slice(0, MAX_MEAL_NAME_LENGTH).trim();
    return {
        ok: true,
        entry: {
            id: input.id,
            eatenOn: quotaDayKey(input.now),
            name: name === "" ? DEFAULT_MEAL_NAME : name,
            ingredients: input.lines.map((line) => ({ ...line.ingredient })),
            kcal: totals.kcal,
            protein: totals.protein,
            carbs: totals.carbs,
            fat: totals.fat,
            source: input.source,
        },
    };
}
