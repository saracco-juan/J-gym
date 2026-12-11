/**
 * Saved meals: reusing one for today, the list of recent meals worth reusing
 * and the day's totals. Pure functions.
 */

import type { MealEntry } from "../mappers/meal-entry-mapper";
import { normalizeName, quotaDayKey } from "../nutrition";

export const REUSE_LIST_LIMIT = 20;

/** A copy of a saved meal for today. No recomputation: it keeps the stored totals. */
export function reuseMeal(meal: MealEntry, now: Date, newId: string): MealEntry {
    return {
        ...meal,
        id: newId,
        eatenOn: quotaDayKey(now),
        ingredients: meal.ingredients.map((ingredient) => ({ ...ingredient })),
        source: "reused",
    };
}

/**
 * Distinct meals (same name and kcal count once), most recent first, capped.
 * Meals of the same day keep the order they came in.
 */
export function recentMealsForReuse(meals: readonly MealEntry[], limit: number = REUSE_LIST_LIMIT): MealEntry[] {
    const sorted = [...meals].sort((a, b) => (a.eatenOn < b.eatenOn ? 1 : a.eatenOn > b.eatenOn ? -1 : 0));
    const seen = new Set<string>();
    const result: MealEntry[] = [];
    for (const meal of sorted) {
        const key = `${normalizeName(meal.name)}|${meal.kcal}`;
        if (seen.has(key)) continue;
        seen.add(key);
        result.push(meal);
        if (result.length >= limit) break;
    }
    return result;
}

export interface DailyTotals {
    kcal: number;
    protein: number;
    carbs: number;
    fat: number;
}

const round1 = (value: number): number => Math.round(value * 10) / 10;

/** Sum of a day's meals, rounded for display: whole kcal, one decimal for macros. */
export function dailyTotals(meals: readonly MealEntry[]): DailyTotals {
    const sum = meals.reduce(
        (total, meal) => ({
            kcal: total.kcal + meal.kcal,
            protein: total.protein + meal.protein,
            carbs: total.carbs + meal.carbs,
            fat: total.fat + meal.fat,
        }),
        { kcal: 0, protein: 0, carbs: 0, fat: 0 }
    );
    return { kcal: Math.round(sum.kcal), protein: round1(sum.protein), carbs: round1(sum.carbs), fat: round1(sum.fat) };
}
