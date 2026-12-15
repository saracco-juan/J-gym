import { FAT_GRAMS, type FatAnswer } from "./fat-answer";

export const DESCRIPTION_MAX_LENGTH = 300;

const FAT_TEXT: Readonly<Record<FatAnswer, string>> = {
    none: `none (${FAT_GRAMS.none} g)`,
    drizzle: `a drizzle, about ${FAT_GRAMS.drizzle} g of cooking oil or butter`,
    tbsp: `one tablespoon, about ${FAT_GRAMS.tbsp} g of cooking oil or butter`,
    tbsp2plus: `two tablespoons or more, about ${FAT_GRAMS.tbsp2plus} g of cooking oil or butter`,
};

/** One line, trimmed and capped, so user text cannot forge extra prompt lines. */
function cleanDescription(description: string | undefined): string {
    return (description ?? "").replace(/\s+/g, " ").trim().slice(0, DESCRIPTION_MAX_LENGTH).trim();
}

/**
 * Text prompt for the photo analysis. It takes only the table names, the
 * optional description and the fat answer: no user id, name or email can be
 * passed in, by construction.
 */
export function buildAnalysisPrompt(
    tableNames: readonly string[],
    description: string | undefined,
    fatAnswer: FatAnswer
): string {
    const lines = [
        "Identify every food on this plate and estimate the weight in grams of each one from its size.",
        "Do not add cooking oil, butter, dressings or sauces unless they are clearly visible; the user reports them separately.",
        "Read visible nutrition labels or scale weights when present and prefer them over visual estimates.",
        'For each food, set "name" to the closest match from the nutrition table names below, copied exactly.',
        'If nothing in the table matches, use your own name and add "kcal_per_100g" with your best estimate.',
        "Do not calculate meal calories.",
        "Reply with JSON only, no markdown:",
        '{"name":"dish name","ingredients":[{"name":"exact table name","grams":0}]}',
        "",
        "Nutrition table names:",
        ...tableNames,
        "",
    ];
    const context = cleanDescription(description);
    if (context !== "") lines.push(`Additional context from the user: ${context}`);
    lines.push(`Hidden fats reported by the user: ${FAT_TEXT[fatAnswer]}`);
    return lines.join("\n");
}
