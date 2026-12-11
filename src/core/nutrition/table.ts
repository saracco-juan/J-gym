import data from "./data/nutrition-table.json";
import type { NutritionEntry } from "./types";

/** The versioned nutrition table, per 100 g of food as eaten. See `data/nutrition-table.json`. */
export const NUTRITION_TABLE: readonly NutritionEntry[] = data;

export const NUTRITION_TABLE_NAMES: readonly string[] = NUTRITION_TABLE.map((entry) => entry.name);
