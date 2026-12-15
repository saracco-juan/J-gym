import type { AnalyzedIngredient } from "../nutrition/types";
import { asArray, asNumber, asRecord, asString } from "./coerce";

export type MealSource = "photo" | "manual" | "reused";

const MEAL_SOURCES: readonly MealSource[] = ["photo", "manual", "reused"];

/** A saved meal: ingredients and totals as the user confirmed them. */
export interface MealEntry {
    id: string;
    /** Buenos Aires calendar day the meal counts for (YYYY-MM-DD). */
    eatenOn: string;
    name: string;
    ingredients: AnalyzedIngredient[];
    kcal: number;
    protein: number;
    carbs: number;
    fat: number;
    source: MealSource;
}

export type MealEntryWithUser = MealEntry & { userId: string };

export interface MealIngredientRow {
    name: string;
    grams: number;
    matched: boolean;
    model_kcal_per_100g?: number;
}

export interface MealEntryRow {
    id: string;
    user_id: string;
    eaten_on: string;
    name: string;
    ingredients: MealIngredientRow[];
    kcal: number;
    protein: number;
    carbs: number;
    fat: number;
    source: MealSource;
}

function ingredientFromRow(value: unknown): AnalyzedIngredient | null {
    const rec = asRecord(value);
    const name = asString(rec.name);
    const grams = asNumber(rec.grams);
    if (name === "" || grams <= 0) return null;
    const ingredient: AnalyzedIngredient = { name, grams, matched: rec.matched === true };
    const kcal = asNumber(rec.model_kcal_per_100g);
    if (rec.model_kcal_per_100g !== undefined && rec.model_kcal_per_100g !== null && kcal > 0) {
        ingredient.modelKcalPer100g = kcal;
    }
    return ingredient;
}

function ingredientToRow(ingredient: AnalyzedIngredient): MealIngredientRow {
    const row: MealIngredientRow = {
        name: ingredient.name,
        grams: ingredient.grams,
        matched: ingredient.matched,
    };
    if (ingredient.modelKcalPer100g !== undefined) row.model_kcal_per_100g = ingredient.modelKcalPer100g;
    return row;
}

/** Never throws. Postgres `numeric` may arrive as a string; bad ingredients are dropped. */
export function mealEntryFromRow(row: unknown): MealEntryWithUser {
    const rec = asRecord(row);
    return {
        id: asString(rec.id),
        userId: asString(rec.user_id),
        eatenOn: asString(rec.eaten_on),
        name: asString(rec.name),
        ingredients: asArray(rec.ingredients)
            .map(ingredientFromRow)
            .filter((i): i is AnalyzedIngredient => i !== null),
        kcal: asNumber(rec.kcal),
        protein: asNumber(rec.protein),
        carbs: asNumber(rec.carbs),
        fat: asNumber(rec.fat),
        source: MEAL_SOURCES.find((s) => s === rec.source) ?? "manual",
    };
}

/** `created_at` and `updated_at` are maintained by the server, so they are not sent. */
export function mealEntryToRow(meal: MealEntryWithUser): MealEntryRow {
    return {
        id: meal.id,
        user_id: meal.userId,
        eaten_on: meal.eatenOn,
        name: meal.name,
        ingredients: meal.ingredients.map(ingredientToRow),
        kcal: meal.kcal,
        protein: meal.protein,
        carbs: meal.carbs,
        fat: meal.fat,
        source: meal.source,
    };
}
