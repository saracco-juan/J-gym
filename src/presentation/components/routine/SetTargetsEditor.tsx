"use client";

/**
 * SetTargetsEditor — per-set targets of a routine exercise: one row of reps
 * and weight per set (e.g. a pyramid 12/10/8 at 20/25/30kg), plus adding and
 * removing sets. Presentational: invalid fields show their message inline.
 */

import { Minus, Plus } from "@phosphor-icons/react";
import { MAX_SETS, type DraftIssue, type DraftSetRow } from "@/core/routine";

interface SetTargetsEditorProps {
    exerciseId: string;
    exerciseName: string;
    weightLabel: string;
    rows: readonly DraftSetRow[];
    /** Issues of this exercise only. */
    issues: readonly DraftIssue[];
    onChangeRow: (index: number, patch: Partial<DraftSetRow>) => void;
    onAddRow: () => void;
    onRemoveRow: (index: number) => void;
}

const FIELDS = [
    { key: "reps", inputMode: "numeric", placeholder: "—" },
    { key: "weight", inputMode: "decimal", placeholder: "0" },
] as const;

export default function SetTargetsEditor({
    exerciseId,
    exerciseName,
    weightLabel,
    rows,
    issues,
    onChangeRow,
    onAddRow,
    onRemoveRow,
}: SetTargetsEditorProps) {
    const issueOf = (index: number, field: string) =>
        issues.find((i) => i.setIndex === index && i.field === field);

    return (
        <div className="flex flex-col gap-2">
            <div className="caption-4 grid grid-cols-[2rem_1fr_1fr_3rem] items-center gap-2 text-text-secondary">
                <span>Serie</span>
                <span>Reps</span>
                <span>{weightLabel}</span>
                <span className="sr-only">Quitar</span>
            </div>

            {rows.map((row, index) => (
                <div key={index} className="grid grid-cols-[2rem_1fr_1fr_3rem] items-center gap-2">
                    <span className="caption-3 text-text-muted">S{index + 1}</span>
                    {FIELDS.map(({ key, inputMode, placeholder }) => {
                        const id = `${exerciseId}-set-${index}-${key}`;
                        const issue = issueOf(index, key);
                        return (
                            <input
                                key={key}
                                id={id}
                                type="text"
                                inputMode={inputMode}
                                autoComplete="off"
                                placeholder={placeholder}
                                value={row[key]}
                                onChange={(e) => onChangeRow(index, { [key]: e.target.value })}
                                aria-label={`${key === "reps" ? "Repeticiones" : weightLabel} serie ${index + 1} de ${exerciseName}`}
                                aria-invalid={issue ? true : undefined}
                                className="field no-spin min-w-0 text-center aria-invalid:border-danger-border"
                            />
                        );
                    })}
                    <button
                        type="button"
                        onClick={() => onRemoveRow(index)}
                        disabled={rows.length <= 1}
                        className="btn-icon"
                        aria-label={`Quitar serie ${index + 1} de ${exerciseName}`}
                    >
                        <Minus size={20} weight="bold" />
                    </button>
                </div>
            ))}

            <button
                type="button"
                onClick={onAddRow}
                disabled={rows.length >= MAX_SETS}
                className="btn-secondary button-sm"
                aria-label={`Agregar serie a ${exerciseName}`}
            >
                <Plus size={16} weight="bold" /> Serie
            </button>
        </div>
    );
}
