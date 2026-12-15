import { normalizeName } from "./normalize";
import type { AnalyzedIngredient, ModelIngredient, NutritionEntry } from "./types";

/**
 * Finds a table entry: exact name first, then name or alias ignoring case and
 * accents. Returns undefined when nothing matches.
 */
export function findEntry(table: readonly NutritionEntry[], name: string): NutritionEntry | undefined {
    const exact = table.find((entry) => entry.name === name);
    if (exact) return exact;

    const key = normalizeName(name);
    if (key === "") return undefined;
    return (
        table.find((entry) => normalizeName(entry.name) === key) ??
        table.find((entry) => (entry.aliases ?? []).some((alias) => normalizeName(alias) === key))
    );
}

/**
 * Matches the model's ingredients to the table. Matched lines take the
 * canonical table name and drop the model's estimate (the table wins);
 * unmatched lines are kept, flagged, with the model's estimate when present.
 */
export function matchIngredients(
    ingredients: readonly ModelIngredient[],
    table: readonly NutritionEntry[]
): AnalyzedIngredient[] {
    return ingredients.map((ingredient) => {
        const entry = findEntry(table, ingredient.name);
        if (entry) return { name: entry.name, grams: ingredient.grams, matched: true };
        const line: AnalyzedIngredient = { name: ingredient.name, grams: ingredient.grams, matched: false };
        if (ingredient.kcalPer100g !== undefined) line.modelKcalPer100g = ingredient.kcalPer100g;
        return line;
    });
}
