/**
 * Display helpers for the workout screen: pure formatting and input parsing.
 * User-facing strings are Spanish; no framework imports.
 */

import type { ISetPlan } from "../domain/exercises";
import type { ExerciseLogStatus } from "../domain/log-status";
import { deriveExerciseStatus } from "./derive-exercise-status";
import type { SessionExercise, SessionState } from "./types";

export type StatusTone = "success" | "warning" | "muted" | "info";

export interface StatusLabel {
    label: string;
    tone: StatusTone;
}

/** 20 -> "20", 22.5 -> "22.5". */
export function formatWeight(weight: number): string {
    return String(Math.round(weight * 100) / 100);
}

function formatLoad(weight: number, isBodyweight: boolean): string {
    if (isBodyweight) return weight > 0 ? `+${formatWeight(weight)}kg` : "peso corporal";
    return `${formatWeight(weight)}kg`;
}

/** One set, e.g. "8 × 20kg" or "10 × +10kg". */
export function formatSetValue(reps: number, weight: number, isBodyweight: boolean): string {
    return `${reps} × ${formatLoad(weight, isBodyweight)}`;
}

/**
 * Planned target of one set, e.g. "8 × 20kg". A weighted lift without a
 * target weight yet (fresh seed routine) shows only its reps, "8 reps".
 * Null when there are no target reps.
 */
export function formatSetTarget(reps: number, weight: number, isBodyweight: boolean): string | null {
    if (reps <= 0) return null;
    if (!isBodyweight && weight <= 0) return `${reps} reps`;
    return formatSetValue(reps, weight, isBodyweight);
}

/** Sets and reps of a plan: "4×8", or "3×(12/10/8)" when the reps vary per set. */
export function formatPlanReps(sets: readonly ISetPlan[]): string {
    const reps = sets.map((s) => s.targetReps);
    const same = reps.every((r) => r === reps[0]);
    return `${sets.length}×${same ? reps[0] : `(${reps.join("/")})`}`;
}

/** "20kg", or "20→30kg" (first to last set) when the weight varies per set. */
function formatPlanLoad(sets: readonly ISetPlan[], isBodyweight: boolean): string {
    const weights = sets.map((s) => s.targetWeight);
    const first = weights[0];
    const last = weights[weights.length - 1];
    if (weights.every((w) => w === first)) {
        if (!isBodyweight) return formatLoad(first, false);
        return first > 0 ? `${formatLoad(first, true)} lastre` : "peso corporal";
    }
    const range = `${formatWeight(first)}→${formatWeight(last)}kg`;
    return isBodyweight ? `+${range} lastre` : range;
}

/**
 * Plan of an exercise, e.g. "4×8 · 20kg", "3×(12/10/8) · 20→30kg", or "3×8"
 * for a weighted lift without a target weight yet.
 */
export function formatPlanScheme(sets: readonly ISetPlan[], isBodyweight: boolean): string {
    if (sets.length === 0) return "Sin series";
    if (sets.every((s) => s.targetReps <= 0 && s.targetWeight <= 0)) return "Sin objetivo";
    if (!isBodyweight && sets.every((s) => s.targetWeight <= 0)) return formatPlanReps(sets);
    return `${formatPlanReps(sets)} · ${formatPlanLoad(sets, isBodyweight)}`;
}

/** Scheme of the planned sets of a session exercise (see `formatPlanScheme`). */
export function formatExerciseScheme(exercise: SessionExercise): string {
    return formatPlanScheme(
        exercise.sets.filter((s) => s.planned),
        exercise.isBodyweight
    );
}

const STATUS_LABELS: Record<ExerciseLogStatus, StatusLabel> = {
    completed: { label: "Completado", tone: "success" },
    failed: { label: "Incompleto", tone: "warning" },
    skipped: { label: "Salteado", tone: "muted" },
    replaced: { label: "Reemplazado", tone: "muted" },
    added: { label: "Agregado", tone: "info" },
};

export function exerciseStatusLabel(status: ExerciseLogStatus): StatusLabel {
    return STATUS_LABELS[status];
}

/**
 * Status badge for an exercise card, or null while the exercise is untouched
 * (nothing logged and not skipped on purpose), so fresh cards stay clean.
 */
export function exerciseCardStatus(exercise: SessionExercise): StatusLabel | null {
    const touched = exercise.skipped || exercise.sets.some((s) => s.logged !== null);
    if (!touched) return null;
    return exerciseStatusLabel(deriveExerciseStatus(exercise));
}

/**
 * Visible exercises (not swapped out) with nothing logged that the user did
 * not skip on purpose. Finishing saves them as skipped.
 */
export function countUnloggedExercises(state: SessionState): number {
    return state.exercises.filter(
        (e) => e.replacedBy === null && !e.skipped && e.sets.every((s) => s.logged === null)
    ).length;
}

/** For bodyweight lifts the weight is optional added load ("lastre"). */
export function weightFieldLabel(isBodyweight: boolean): string {
    return isBodyweight ? "Lastre (kg)" : "Peso (kg)";
}

/**
 * Parses the typed reps and weight of a set. Returns null when invalid.
 * Reps must be a positive integer. Weight must be positive, except on
 * bodyweight lifts where empty or zero means "no added weight".
 */
export function parseSetInput(
    repsText: string,
    weightText: string,
    isBodyweight: boolean
): { reps: number; weight: number } | null {
    const repsRaw = repsText.trim();
    if (!/^\d+$/.test(repsRaw)) return null;
    const reps = Number(repsRaw);
    if (reps < 1) return null;

    const weightRaw = weightText.trim().replace(",", ".");
    if (weightRaw === "") return isBodyweight ? { reps, weight: 0 } : null;
    if (!/^\d+(\.\d+)?$/.test(weightRaw)) return null;
    const weight = Number(weightRaw);
    if (weight === 0 && !isBodyweight) return null;
    return { reps, weight };
}
