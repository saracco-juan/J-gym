import type { NutritionEntry } from "../types";

/** Small table for unit tests. Values are round numbers, not real data. */
export const TEST_TABLE: readonly NutritionEntry[] = [
    {
        name: "Arroz blanco cocido",
        kcal: 130,
        protein: 2.5,
        carbs: 28,
        fat: 0.3,
        source: "USDA FoodData Central",
        aliases: ["arroz hervido"],
        verified: true,
    },
    {
        name: "Pechuga de pollo a la plancha",
        kcal: 165,
        protein: 31,
        carbs: 0,
        fat: 3.6,
        source: "USDA FoodData Central",
        verified: true,
    },
    {
        name: "Ñoquis de papa",
        kcal: 130,
        protein: 3,
        carbs: 27,
        fat: 0.5,
        source: "ARGENFOODS",
        aliases: ["Gnocchi"],
        verified: false,
    },
    {
        name: "Aceite vegetal",
        kcal: 884,
        protein: 0,
        carbs: 0,
        fat: 100,
        source: "USDA FoodData Central",
        verified: true,
    },
];
