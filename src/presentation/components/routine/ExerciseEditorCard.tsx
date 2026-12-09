"use client";

/**
 * ExerciseEditorCard — one exercise of a routine day: move up or down, remove,
 * and edit its targets, either the same for every set (sets, reps, weight)
 * or one per set ("Por serie", e.g. a pyramid). Presentational: invalid
 * fields show their specific message inline.
 */

import { ArrowDown, ArrowUp, Trash } from "@phosphor-icons/react";
import type { DraftExercise, DraftIssue, DraftSetRow } from "@/core/routine";
import { weightFieldLabel } from "@/core/session";
import SetTargetsEditor from "./SetTargetsEditor";

interface ExerciseEditorCardProps {
    exercise: DraftExercise;
    isFirst: boolean;
    isLast: boolean;
    /** Issues of this exercise only. */
    issues: readonly DraftIssue[];
    onChange: (patch: Partial<Pick<DraftExercise, "sets" | "reps" | "weight">>) => void;
    onMove: (direction: "up" | "down") => void;
    onRemove: () => void;
    onSetPerSet: (perSet: boolean) => void;
    onChangeRow: (index: number, patch: Partial<DraftSetRow>) => void;
    onAddRow: () => void;
    onRemoveRow: (index: number) => void;
}

const FIELDS = [
    { key: "sets", label: "Series", inputMode: "numeric" },
    { key: "reps", label: "Reps", inputMode: "numeric" },
    { key: "weight", label: "Peso (kg)", inputMode: "decimal" },
] as const;

export default function ExerciseEditorCard({
    exercise,
    isFirst,
    isLast,
    issues,
    onChange,
    onMove,
    onRemove,
    onSetPerSet,
    onChangeRow,
    onAddRow,
    onRemoveRow,
}: ExerciseEditorCardProps) {
    const issueOf = (field: string) => issues.find((i) => i.field === field && i.setIndex === undefined);
    const weightLabel = weightFieldLabel(exercise.isBodyweight);

    return (
        <section
            className="flex flex-col gap-3 rounded-xl border border-surface-border bg-surface-raised p-3"
            aria-label={exercise.name}
        >
            <div className="flex items-center justify-between gap-2">
                <h3 className="title-3 min-w-0 text-text-primary">{exercise.name}</h3>
                <div className="-my-2 -mr-2 flex shrink-0">
                    <button
                        type="button"
                        onClick={() => onMove("up")}
                        disabled={isFirst}
                        className="btn-icon"
                        aria-label={`Subir ${exercise.name}`}
                    >
                        <ArrowUp size={24} weight="bold" />
                    </button>
                    <button
                        type="button"
                        onClick={() => onMove("down")}
                        disabled={isLast}
                        className="btn-icon"
                        aria-label={`Bajar ${exercise.name}`}
                    >
                        <ArrowDown size={24} weight="bold" />
                    </button>
                    <button
                        type="button"
                        onClick={onRemove}
                        className="btn-icon text-danger-text hover:enabled:text-danger-text"
                        aria-label={`Quitar ${exercise.name}`}
                    >
                        <Trash size={24} weight="bold" />
                    </button>
                </div>
            </div>

            <div className="grid grid-cols-2 gap-1 rounded-lg bg-surface-overlay p-1" role="group" aria-label={`Objetivo de ${exercise.name}`}>
                {([false, true] as const).map((perSet) => (
                    <button
                        key={String(perSet)}
                        type="button"
                        onClick={() => onSetPerSet(perSet)}
                        aria-pressed={exercise.perSet === perSet}
                        className={`interactive caption-3 min-h-10 rounded-md ${
                            exercise.perSet === perSet
                                ? "bg-surface-strong text-text-primary"
                                : "text-text-secondary hover:text-text-primary"
                        }`}
                    >
                        {perSet ? "Por serie" : "Igual en todas"}
                    </button>
                ))}
            </div>

            {exercise.perSet ? (
                <SetTargetsEditor
                    exerciseId={exercise.id}
                    exerciseName={exercise.name}
                    weightLabel={weightLabel}
                    rows={exercise.rows}
                    issues={issues}
                    onChangeRow={onChangeRow}
                    onAddRow={onAddRow}
                    onRemoveRow={onRemoveRow}
                />
            ) : (
                <div className="grid grid-cols-3 gap-2">
                    {FIELDS.map(({ key, label, inputMode }) => {
                        const id = `${exercise.id}-${key}`;
                        const issue = issueOf(key);
                        return (
                            <div key={key} className="flex flex-col gap-1">
                                <label htmlFor={id} className="caption-4 text-text-secondary">
                                    {key === "weight" ? weightLabel : label}
                                </label>
                                <input
                                    id={id}
                                    type="text"
                                    inputMode={inputMode}
                                    autoComplete="off"
                                    placeholder={key === "weight" ? "0" : "—"}
                                    value={exercise[key]}
                                    onChange={(e) => onChange({ [key]: e.target.value })}
                                    aria-invalid={issue ? true : undefined}
                                    aria-describedby={issue ? `${id}-error` : undefined}
                                    className="field no-spin text-center aria-invalid:border-danger-border"
                                />
                            </div>
                        );
                    })}
                </div>
            )}

            {issues.length > 0 && (
                <ul className="flex flex-col gap-1">
                    {issues.map((issue) => (
                        <li
                            key={`${issue.field}-${issue.setIndex ?? ""}`}
                            id={`${exercise.id}-${issue.field}${issue.setIndex !== undefined ? `-${issue.setIndex}` : ""}-error`}
                            role="alert"
                            className="caption-5 text-danger-text"
                        >
                            {issue.message}
                        </li>
                    ))}
                </ul>
            )}
        </section>
    );
}
