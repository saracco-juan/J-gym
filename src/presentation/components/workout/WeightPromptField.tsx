"use client";

/**
 * WeightPromptField — new weight inputs for one exercise of the weight modal.
 *
 * One input when every set used the same weight, one per set when the plan
 * varied per set (pyramid). Presentational: owns only the typed text.
 *
 * RULE: inputs start EMPTY — a weight is never suggested.
 */

import { useState } from "react";

interface WeightPromptFieldProps {
    exerciseKey: string;
    name: string;
    perSet: boolean;
    setNumbers: readonly number[];
    onConfirm: (weights: number[]) => void;
}

function parseWeight(text: string): number | null {
    const value = Number(text.trim().replace(",", "."));
    return text.trim() !== "" && Number.isFinite(value) && value > 0 ? value : null;
}

export default function WeightPromptField({
    exerciseKey,
    name,
    perSet,
    setNumbers,
    onConfirm,
}: WeightPromptFieldProps) {
    const labels = perSet ? setNumbers.map((n) => `Serie ${n}`) : [null];
    const [values, setValues] = useState<string[]>(() => labels.map(() => ""));

    const parsed = values.map(parseWeight);
    const ready = parsed.every((v) => v !== null);

    const handleConfirm = () => {
        if (!ready) return;
        onConfirm(parsed.filter((v): v is number => v !== null));
    };

    return (
        <fieldset className="flex flex-col gap-2">
            <legend className="body-5 mb-2 text-text-secondary">{name}</legend>
            {labels.map((label, i) => {
                const id = `weight-${exerciseKey}-${i}`;
                return (
                    <div key={id} className="flex items-center gap-2">
                        {label && (
                            <label htmlFor={id} className="caption-4 w-16 shrink-0 text-text-muted">
                                {label}
                            </label>
                        )}
                        <input
                            id={id}
                            type="text"
                            inputMode="decimal"
                            autoComplete="off"
                            value={values[i]}
                            onChange={(e) =>
                                setValues((prev) => prev.map((v, j) => (j === i ? e.target.value : v)))
                            }
                            className="field no-spin min-w-0 flex-1"
                            aria-label={
                                label
                                    ? `Nuevo peso de la ${label.toLowerCase()} de ${name} en kilogramos`
                                    : `Nuevo peso para ${name} en kilogramos`
                            }
                        />
                        <span className="body-5 text-text-muted">kg</span>
                    </div>
                );
            })}
            <button
                type="button"
                onClick={handleConfirm}
                disabled={!ready}
                className="btn-primary button-sm self-end"
                aria-label={`Confirmar peso para ${name}`}
            >
                Confirmar
            </button>
        </fieldset>
    );
}
