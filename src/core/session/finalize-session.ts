/**
 * Pure finalize pipeline: evaluate the session, build the log, apply the
 * overload suggestions to the routine and detect personal records.
 * The caller persists the results (log and routine through the local
 * repositories, which enqueue them) and clears the active session.
 *
 * Weight is never calculated: an `increase_weight` suggestion only changes
 * the routine when the user supplied the new weight in `weightOverrides`.
 */

import type { IRoutineExercise, IRoutineTemplate } from "../domain/routine-template";
import type { IWorkoutLog } from "../domain/workout-log";
import type { IOverloadStrategy, IOverloadSuggestion } from "../strategies/overload-strategy.interface";
import { detectPersonalRecords } from "../use-cases/detect-personal-records";
import { evaluateSession, type SessionEvaluation } from "./evaluate-session";
import type { SessionState } from "./types";

export interface FinalizeInput {
    state: SessionState;
    routine: IRoutineTemplate;
    userId: string;
    logId: string;
    /** Local calendar date of the workout (YYYY-MM-DD). */
    date: string;
    completedAtIso: string;
    strategy: IOverloadStrategy;
    /**
     * Manual new weights by planned exercise key: one weight for every set,
     * or one per set (in set order) when the plan varies per set.
     */
    weightOverrides: Readonly<WeightOverrides>;
    /** Personal bests before this session, keyed like `detectPersonalRecords`. */
    previousBests: ReadonlyMap<string, number>;
}

/** Typed new weights by planned exercise key (see `FinalizeInput.weightOverrides`). */
export type WeightOverrides = Record<string, readonly number[]>;

export interface FinalizeResult {
    log: IWorkoutLog;
    /** Routine with the suggestions applied, or null when nothing changed. */
    updatedRoutine: IRoutineTemplate | null;
    newPRs: string[];
}

/** Keys of planned exercises whose next weight must be typed by the user. */
export function pendingWeightKeys(evaluation: SessionEvaluation): string[] {
    return Object.entries(evaluation.suggestions)
        .filter(([, s]) => s.type === "increase_weight")
        .map(([key]) => key);
}

export interface WeightPrompt {
    /** True when each set needs its own weight (the plan varied per set). */
    perSet: boolean;
    /** Sets of the next scheme, in order. */
    setNumbers: number[];
}

/**
 * What the user must type for an `increase_weight` suggestion: one weight
 * when every set carried the same weight, else one per set. The current
 * weights are never offered as values: the inputs start empty.
 */
export function weightPrompt(suggestion: IOverloadSuggestion): WeightPrompt {
    const weights = suggestion.nextSets.map((s) => s.targetWeight);
    return {
        perSet: weights.some((w) => w !== weights[0]),
        setNumbers: suggestion.nextSets.map((s) => s.setNumber),
    };
}

function applySuggestion(
    exercise: IRoutineExercise,
    suggestion: IOverloadSuggestion,
    manualWeights: readonly number[] | undefined
): IRoutineExercise {
    if (suggestion.type === "increase_weight") {
        const count = suggestion.nextSets.length;
        if (!manualWeights || (manualWeights.length !== 1 && manualWeights.length !== count)) {
            return exercise;
        }
        return {
            ...exercise,
            sets: suggestion.nextSets.map((s, i) => ({
                ...s,
                targetWeight: manualWeights.length === 1 ? manualWeights[0] : manualWeights[i],
            })),
        };
    }
    return { ...exercise, sets: suggestion.nextSets.map((s) => ({ ...s })) };
}

export function finalizeSession(input: FinalizeInput): FinalizeResult {
    const evaluation = evaluateSession(input.state, input.strategy);

    const log: IWorkoutLog = {
        id: input.logId,
        userId: input.userId,
        templateId: input.routine.id,
        date: input.date,
        exercises: evaluation.exercises,
        completedAt: input.completedAtIso,
    };

    let changed = false;
    const exercises = input.routine.exercises.map((exercise) => {
        const suggestion = evaluation.suggestions[exercise.exercise.id];
        if (!suggestion) return exercise;
        const next = applySuggestion(exercise, suggestion, input.weightOverrides[exercise.exercise.id]);
        if (next !== exercise) changed = true;
        return next;
    });

    return {
        log,
        updatedRoutine: changed ? { ...input.routine, exercises } : null,
        newPRs: detectPersonalRecords(evaluation.exercises, input.previousBests),
    };
}
