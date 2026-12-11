"use client";

/**
 * The hidden fat question: a photo cannot show the oil or butter a meal was
 * cooked with, so it is always asked, with one tap and no default.
 */

import { FAT_OPTIONS, type FatAnswer } from "@/core/nutrition";

interface FatQuestionProps {
    value: FatAnswer | null;
    onChange: (value: FatAnswer) => void;
    disabled?: boolean;
}

export default function FatQuestion({ value, onChange, disabled = false }: FatQuestionProps) {
    return (
        <fieldset className="flex flex-col gap-2" disabled={disabled}>
            <legend className="body-5 mb-1 text-text-primary">¿Cuánto aceite o manteca usaste?</legend>
            <p className="caption-5 text-text-muted">La foto no muestra lo que se usó para cocinar.</p>
            <div role="radiogroup" aria-label="Aceite o manteca" className="flex flex-col gap-2">
                {FAT_OPTIONS.map((option) => {
                    const selected = option.value === value;
                    return (
                        <button
                            key={option.value}
                            type="button"
                            role="radio"
                            aria-checked={selected}
                            onClick={() => onChange(option.value)}
                            className={`pressable body-5 min-h-12 rounded-xl border px-4 py-2 text-left ${
                                selected
                                    ? "border-accent-hover bg-accent-soft text-accent-text"
                                    : "border-surface-border bg-surface-overlay text-text-primary hover:enabled:bg-surface-strong"
                            }`}
                        >
                            {option.label}
                        </button>
                    );
                })}
            </div>
        </fieldset>
    );
}
