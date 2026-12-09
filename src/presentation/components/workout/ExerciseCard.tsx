"use client";

/**
 * ExerciseCard — one exercise of the session.
 *
 * Presentational: receives the session exercise and callbacks, owns only the
 * UI state of the inline set editor. One tap on a set logs it as planned; the
 * editor opens on demand, and automatically when the exercise has no usable
 * targets (one tap cannot log zeros). Each set shows the same set of the last
 * session, when there is one.
 */

import { useState } from "react";
import { Plus } from "@phosphor-icons/react";
import type { ISetResult } from "@/core/domain";
import { needsFirstInput, type SessionExercise, type SessionSet } from "@/core/session";
import ExerciseCardHeader from "./ExerciseCardHeader";
import SetEditor from "./SetEditor";
import SetRow from "./SetRow";
import { editorDefaults, firstUnlogged } from "./setEditorDefaults";

interface ExerciseCardProps {
    exercise: SessionExercise;
    /** Name of the planned exercise this one replaces, when it is a replacement. */
    replacesName?: string;
    personalRecord?: number;
    /** The last three sessions of this exercise all failed. */
    stagnant?: boolean;
    /** Sets of the last session of this exercise, to compare set by set. */
    previousSets?: readonly ISetResult[];
    onCompleteSet: (setNumber: number) => void;
    onClearSet: (setNumber: number) => void;
    onLogSet: (setNumber: number, reps: number, weight: number, toFailure: boolean) => void;
    onCompleteAll: () => void;
    onSkip: () => void;
    /** Hidden when absent (e.g. added exercises cannot be replaced). */
    onReplace?: () => void;
    /** Hidden when absent (custom exercises have no tips). */
    onShowTips?: () => void;
}

const SECONDARY_BUTTON = "btn-secondary button-sm min-w-0 flex-auto";

export default function ExerciseCard({
    exercise,
    replacesName,
    personalRecord,
    stagnant = false,
    previousSets,
    onCompleteSet,
    onClearSet,
    onLogSet,
    onCompleteAll,
    onSkip,
    onReplace,
    onShowTips,
}: ExerciseCardProps) {
    const [editing, setEditing] = useState<number | null>(() =>
        needsFirstInput(exercise) ? firstUnlogged(exercise.sets) : null
    );

    const { sets, isBodyweight } = exercise;
    const allLogged = sets.length > 0 && sets.every((s) => s.logged !== null);
    const firstInputMode = needsFirstInput(exercise);

    const handleToggle = (set: SessionSet) => {
        if (set.logged) {
            onClearSet(set.setNumber);
        } else if (firstInputMode) {
            setEditing(set.setNumber);
        } else {
            onCompleteSet(set.setNumber);
        }
    };

    const handleCompleteAll = () => {
        if (firstInputMode) {
            setEditing(firstUnlogged(sets));
        } else {
            onCompleteAll();
        }
    };

    const handleSave = (setNumber: number, reps: number, weight: number, toFailure: boolean) => {
        onLogSet(setNumber, reps, weight, toFailure);
        // Without usable targets every set needs typed values: keep going.
        const next = firstInputMode
            ? sets.find((s) => s.setNumber > setNumber && s.logged === null)
            : undefined;
        setEditing(next ? next.setNumber : null);
    };

    const extraSetNumber = sets.length + 1;

    const renderEditor = (setNumber: number) => {
        const defaults = editorDefaults(sets, setNumber);
        return (
            <SetEditor
                key={`${setNumber}-edit`}
                setNumber={setNumber}
                isBodyweight={isBodyweight}
                initialReps={defaults.reps}
                initialWeight={defaults.weight}
                initialToFailure={
                    sets.find((s) => s.setNumber === setNumber)?.logged?.toFailure ?? false
                }
                onSave={(reps, weight, toFailure) => handleSave(setNumber, reps, weight, toFailure)}
                onCancel={() => setEditing(null)}
            />
        );
    };

    return (
        <section
            className="overflow-hidden rounded-2xl border border-surface-border bg-surface-raised"
            aria-label={exercise.name}
        >
            <ExerciseCardHeader
                exercise={exercise}
                replacesName={replacesName}
                personalRecord={personalRecord}
                stagnant={stagnant}
                onShowTips={onShowTips}
            />

            <div className="flex flex-col gap-2 p-4">
                {sets.map((set) =>
                    editing === set.setNumber ? (
                        renderEditor(set.setNumber)
                    ) : (
                        <SetRow
                            key={set.setNumber}
                            setNumber={set.setNumber}
                            targetReps={set.targetReps}
                            targetWeight={set.targetWeight}
                            isBodyweight={isBodyweight}
                            logged={set.logged}
                            previous={previousSets?.find((p) => p.setNumber === set.setNumber)}
                            onToggle={() => handleToggle(set)}
                            onEdit={() => setEditing(set.setNumber)}
                        />
                    )
                )}

                {editing === extraSetNumber && renderEditor(extraSetNumber)}

                {!allLogged && sets.length > 0 && (
                    <button
                        type="button"
                        onClick={handleCompleteAll}
                        className="btn-primary mt-1 button-md"
                        aria-label={`Completar todas las series de ${exercise.name}`}
                    >
                        Completar todo
                    </button>
                )}

                <div className="flex gap-2">
                    <button
                        type="button"
                        onClick={() => setEditing(extraSetNumber)}
                        className={SECONDARY_BUTTON}
                        aria-label={`Agregar serie a ${exercise.name}`}
                    >
                        <Plus size={16} weight="bold" /> Serie
                    </button>
                    {!exercise.skipped && (
                        <button
                            type="button"
                            onClick={onSkip}
                            className={SECONDARY_BUTTON}
                            aria-label={`Saltear ${exercise.name}`}
                        >
                            Saltear
                        </button>
                    )}
                    {onReplace && (
                        <button
                            type="button"
                            onClick={onReplace}
                            className={SECONDARY_BUTTON}
                            aria-label={`Reemplazar ${exercise.name}`}
                        >
                            Reemplazar
                        </button>
                    )}
                </div>
            </div>
        </section>
    );
}
