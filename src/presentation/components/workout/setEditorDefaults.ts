/**
 * Defaults of the inline set editor of an exercise card. Presentation helper.
 */

import { formatWeight, type SessionSet } from "@/core/session";

export function firstUnlogged(sets: SessionSet[]): number {
    return sets.find((s) => s.logged === null)?.setNumber ?? sets.length + 1;
}

/** Initial editor text: logged values, else the target, else the previous set. */
export function editorDefaults(sets: SessionSet[], setNumber: number): { reps: string; weight: string } {
    const set = sets.find((s) => s.setNumber === setNumber);
    if (set?.logged) {
        return { reps: String(set.logged.reps), weight: formatWeight(set.logged.weight) };
    }
    const previous = [...sets]
        .filter((s) => s.setNumber < setNumber && s.logged !== null)
        .sort((a, b) => b.setNumber - a.setNumber)[0]?.logged;
    const reps = set && set.targetReps > 0 ? set.targetReps : previous?.reps;
    const weight = set && set.targetWeight > 0 ? set.targetWeight : previous?.weight;
    return {
        reps: reps !== undefined ? String(reps) : "",
        weight: weight !== undefined && weight > 0 ? formatWeight(weight) : "",
    };
}
