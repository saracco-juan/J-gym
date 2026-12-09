/**
 * Helpers over the planned sets of one exercise. A plan may carry the same
 * target in every set (e.g. 3x10 at 40kg) or one target per set (a pyramid,
 * e.g. 12/10/8 at 20/25/30kg). Pure, no framework imports.
 */

import type { ISetPlan } from "./exercises";

function formatKg(weight: number): string {
    return `${Math.round(weight * 100) / 100}kg`;
}

function allEqual(values: readonly number[]): boolean {
    return values.every((v) => v === values[0]);
}

/** True when every set has the same target reps and weight. */
export function isUniformPlan(sets: readonly ISetPlan[]): boolean {
    return allEqual(sets.map((s) => s.targetReps)) && allEqual(sets.map((s) => s.targetWeight));
}

/** "3x10", or "3x(12/10/8)" when the reps vary per set. */
export function describePlanScheme(sets: readonly ISetPlan[]): string {
    const reps = sets.map((s) => s.targetReps);
    const repsText = allEqual(reps) ? String(reps[0] ?? 0) : `(${reps.join("/")})`;
    return `${sets.length}x${repsText}`;
}

/** "40kg", or "20→30kg" (first to last set) when the weight varies per set. */
export function describePlanLoad(sets: readonly ISetPlan[]): string {
    const weights = sets.map((s) => s.targetWeight);
    const first = weights[0] ?? 0;
    if (allEqual(weights)) return formatKg(first);
    return `${Math.round(first * 100) / 100}→${formatKg(weights[weights.length - 1])}`;
}
