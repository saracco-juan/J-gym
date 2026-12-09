/**
 * StandardHypertrophyStrategy
 *
 * Implementación concreta de la regla de sobrecarga 3x12 → 4x8
 * definida en docs/specs/overload-rules.md.
 *
 * Escenarios:
 * 1. Éxito:    Cumple reps objetivo → sube sets (3→4), baja reps (12→8), mismo peso.
 * 2. Evolución: Ya en 4 sets y cumple 4x12 → sugiere subir peso, reduce a 3x8.
 * 3. Fallo:    No alcanza reps mínimas → mantiene esquema actual.
 *
 * Plans may carry one target per set (pyramids): each set is compared with
 * its own target reps and keeps its own weight when the scheme changes.
 */

import type { ISetPlan } from "../domain/exercises";
import { describePlanLoad, describePlanScheme } from "../domain/set-plan";
import type {
    IOverloadStrategy,
    IPlannedExerciseData,
    IActualExerciseData,
    IOverloadSuggestion,
} from "./overload-strategy.interface";

/** Umbrales configurables para la estrategia de hipertrofia estándar. */
interface HypertrophyConfig {
    /** Sets iniciales (por defecto 3). */
    initialSets: number;
    /** Sets máximos antes de subir peso (por defecto 4). */
    maxSets: number;
    /** Reps objetivo en fase inicial (por defecto 12). */
    targetRepsHigh: number;
    /** Reps reducidas al subir sets o peso (por defecto 8). */
    targetRepsLow: number;
}

const DEFAULT_CONFIG: HypertrophyConfig = {
    initialSets: 3,
    maxSets: 4,
    targetRepsHigh: 12,
    targetRepsLow: 8,
};

export class StandardHypertrophyStrategy implements IOverloadStrategy {
    private config: HypertrophyConfig;

    constructor(config: Partial<HypertrophyConfig> = {}) {
        this.config = { ...DEFAULT_CONFIG, ...config };
    }

    evaluate(
        planned: IPlannedExerciseData,
        actual: IActualExerciseData
    ): IOverloadSuggestion {
        const { initialSets, maxSets, targetRepsHigh, targetRepsLow } = this.config;

        const plannedSets = planned.sets;
        const plannedSetsCount = plannedSets.length;
        // The phase (3x12, 4x8, ...) is read from the first set.
        const targetReps = plannedSets[0]?.targetReps ?? targetRepsHigh;
        const scheme = describePlanScheme(plannedSets);
        const load = describePlanLoad(plannedSets);

        // Every planned set must reach its own target reps (sets compare by position).
        const allSetsCompleted =
            actual.sets.length >= plannedSetsCount &&
            plannedSets.every((plan, i) => actual.sets[i].actualReps >= plan.targetReps);

        // --- Escenario de FALLO ---
        if (!allSetsCompleted) {
            return {
                type: "maintain",
                nextSets: plannedSets.map((s) => ({ ...s })),
                message: `No se alcanzaron las repeticiones objetivo. Mantener ${scheme} con ${load}.`,
            };
        }

        // --- Escenario de EVOLUCIÓN ---
        // Ya está en sets máximos Y alcanzó las reps altas → subir peso
        if (plannedSetsCount >= maxSets && targetReps >= targetRepsHigh) {
            // Each set keeps its current weight only as a placeholder: the new
            // weight of every set is always typed by the user.
            const nextSets = withReps(plannedSets, initialSets, targetRepsLow);
            return {
                type: "increase_weight",
                nextSets,
                message: `¡Excelente! Completaste ${scheme} con ${load}. Subí el peso y arrancá con ${initialSets}x${targetRepsLow}.`,
            };
        }

        // --- Escenario de ÉXITO ---
        // Cumplió el objetivo → agregar una serie, bajar reps
        const nextSetCount = Math.min(plannedSetsCount + 1, maxSets);
        const nextSets = withReps(plannedSets, nextSetCount, targetRepsLow);
        return {
            type: "progress",
            nextSets,
            message: `¡Bien! Completaste ${scheme}. Progresá a ${nextSetCount}x${targetRepsLow} con ${describePlanLoad(nextSets)}.`,
        };
    }
}

/**
 * `count` sets with `reps`, each keeping the weight of the planned set at its
 * position. A set beyond the plan repeats the last planned weight (a value
 * the user entered, never a computed one).
 */
function withReps(planned: readonly ISetPlan[], count: number, reps: number): ISetPlan[] {
    const lastWeight = planned[planned.length - 1]?.targetWeight ?? 0;
    return Array.from({ length: count }, (_, i) => ({
        setNumber: i + 1,
        targetReps: reps,
        targetWeight: planned[i]?.targetWeight ?? lastWeight,
    }));
}
