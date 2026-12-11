import type { AnalyzedIngredient } from "./types";

/** The one question about hidden fats: oil, butter or dressing not visible in the photo. */
export const FAT_ANSWERS = ["none", "drizzle", "tbsp", "tbsp2plus"] as const;
export type FatAnswer = (typeof FAT_ANSWERS)[number];

/** Grams of cooking fat each answer stands for. */
export const FAT_GRAMS: Readonly<Record<FatAnswer, number>> = {
    none: 0,
    drizzle: 5,
    tbsp: 14,
    tbsp2plus: 28,
};

export interface FatOption {
    value: FatAnswer;
    grams: number;
    /** User-facing label (Spanish, voseo). */
    label: string;
}

/** Options in display order, for the UI to render. */
export const FAT_OPTIONS: readonly FatOption[] = [
    { value: "none", grams: FAT_GRAMS.none, label: "Nada de aceite ni manteca" },
    { value: "drizzle", grams: FAT_GRAMS.drizzle, label: "Un chorrito" },
    { value: "tbsp", grams: FAT_GRAMS.tbsp, label: "Una cucharada" },
    { value: "tbsp2plus", grams: FAT_GRAMS.tbsp2plus, label: "Dos cucharadas o más" },
];

/** Table entry that stands for the reported fat. Must exist in the nutrition table. */
export const COOKING_OIL_NAME = "Aceite vegetal";

export function isFatAnswer(value: unknown): value is FatAnswer {
    return typeof value === "string" && (FAT_ANSWERS as readonly string[]).includes(value);
}

/** The explicit ingredient line for an answer; "none" adds no line. */
export function fatAnswerToIngredient(answer: FatAnswer): AnalyzedIngredient | null {
    const grams = FAT_GRAMS[answer];
    if (grams <= 0) return null;
    return { name: COOKING_OIL_NAME, grams, matched: true };
}
