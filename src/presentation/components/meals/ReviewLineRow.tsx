"use client";

/** One ingredient of the meal under review: name, flag, editable grams and a remove button. */

import { useState } from "react";
import { Trash } from "@phosphor-icons/react";
import { lineFlag, MAX_LINE_GRAMS, validateGrams, type LineFlag, type ReviewLine } from "@/core/meals";
import type { IngredientNutrition } from "@/core/nutrition";

const FLAG_TEXT: Readonly<Record<LineFlag, string | null>> = {
    table: null,
    "ai-estimate": "Estimado por la IA",
    "user-estimate": "Cargado por vos",
    "no-data": "Sin datos",
};

interface ReviewLineRowProps {
    line: ReviewLine;
    nutrition: IngredientNutrition | undefined;
    onGrams: (id: string, grams: number) => void;
    onRemove: (id: string) => void;
}

function gramsMessage(grams: number): string | null {
    const problem = validateGrams(grams);
    if (problem === "invalid") return "Ingresá un peso mayor a 0.";
    if (problem === "too-much") return `Hasta ${MAX_LINE_GRAMS} g por alimento.`;
    return null;
}

export default function ReviewLineRow({ line, nutrition, onGrams, onRemove }: ReviewLineRowProps) {
    const [text, setText] = useState(String(line.ingredient.grams));
    const flag = lineFlag(line);
    const flagText = FLAG_TEXT[flag];
    const error = gramsMessage(line.ingredient.grams);
    const inputId = `grams-${line.id}`;
    const errorId = `${inputId}-error`;

    return (
        <li className="flex flex-col gap-2 rounded-xl border border-surface-border bg-surface-raised p-3">
            <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                    <p className="body-4 text-text-primary">{line.ingredient.name}</p>
                    {flagText && (
                        <p className={`caption-4 ${flag === "no-data" ? "text-warning-text" : "text-info-text"}`}>
                            {flagText}
                        </p>
                    )}
                </div>
                <button
                    type="button"
                    onClick={() => onRemove(line.id)}
                    className="btn-icon -mr-1 -mt-1"
                    aria-label={`Quitar ${line.ingredient.name}`}
                >
                    <Trash size={20} weight="bold" aria-hidden="true" />
                </button>
            </div>
            <div className="flex items-center gap-3">
                <label htmlFor={inputId} className="caption-4 text-text-muted">
                    Gramos
                </label>
                <input
                    id={inputId}
                    type="text"
                    inputMode="decimal"
                    autoComplete="off"
                    value={text}
                    onChange={(e) => {
                        setText(e.target.value);
                        onGrams(line.id, Number(e.target.value.replace(",", ".")));
                    }}
                    aria-invalid={error !== null}
                    aria-describedby={error ? errorId : undefined}
                    className="field no-spin w-28 font-mono"
                />
                <p className="caption-5 ml-auto font-mono text-text-secondary">
                    {nutrition ? `${Math.round(nutrition.kcal)} kcal` : ""}
                </p>
            </div>
            {error && (
                <p id={errorId} role="alert" className="caption-5 text-danger-text">
                    {error}
                </p>
            )}
        </li>
    );
}
