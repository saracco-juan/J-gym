/**
 * Saved routines ("decks"): a user keeps up to three routines and trains
 * one, the active one. Each day template carries its slot. Pure rules.
 */

import type { IRoutineExercise, IRoutineTemplate } from "../domain";
import { exerciseKey } from "../use-cases/detect-personal-records";

export const ROUTINE_SLOTS = [1, 2, 3] as const;
export type RoutineSlot = (typeof ROUTINE_SLOTS)[number];

/** Which routine is active and the names given to each slot ("" = default). */
export interface RoutineSettings {
    activeSlot: RoutineSlot;
    /** One entry per slot, in order. */
    names: string[];
}

export const DEFAULT_ROUTINE_SETTINGS: RoutineSettings = { activeSlot: 1, names: ["", "", ""] };
export const DECK_NAME_MAX_LENGTH = 24;

export function isRoutineSlot(value: unknown): value is RoutineSlot {
    return value === 1 || value === 2 || value === 3;
}

export function slotOf(template: Pick<IRoutineTemplate, "slot">): RoutineSlot {
    return isRoutineSlot(template.slot) ? template.slot : 1;
}

export function templatesOfSlot<T extends Pick<IRoutineTemplate, "slot">>(
    templates: readonly T[],
    slot: RoutineSlot
): T[] {
    return templates.filter((t) => slotOf(t) === slot);
}

export function deckName(settings: RoutineSettings, slot: RoutineSlot): string {
    return settings.names[slot - 1]?.trim() || `Rutina ${slot}`;
}

export interface DeckSummary {
    slot: RoutineSlot;
    name: string;
    active: boolean;
    /** Training days (days with at least one exercise). */
    dayCount: number;
    exerciseCount: number;
    empty: boolean;
}

export function summarizeDecks(
    templates: readonly IRoutineTemplate[],
    settings: RoutineSettings
): DeckSummary[] {
    return ROUTINE_SLOTS.map((slot) => {
        const days = templatesOfSlot(templates, slot).filter((t) => t.exercises.length > 0);
        return {
            slot,
            name: deckName(settings, slot),
            active: settings.activeSlot === slot,
            dayCount: days.length,
            exerciseCount: days.reduce((n, d) => n + d.exercises.length, 0),
            empty: days.length === 0,
        };
    });
}

/**
 * Someone's routine copied into one of my slots: training days, exercises,
 * sets and reps. Weights start empty (the app never suggests weight) and a
 * custom exercise of the other user becomes a plain name.
 */
export function copyRoutine(input: {
    source: readonly IRoutineTemplate[];
    userId: string;
    slot: RoutineSlot;
    newId: () => string;
}): IRoutineTemplate[] {
    return input.source
        .filter((day) => day.exercises.length > 0)
        .map((day) => ({
            id: input.newId(),
            userId: input.userId,
            dayName: day.dayName,
            slot: input.slot,
            exercises: day.exercises.map(
                (ex): IRoutineExercise => ({
                    exercise: { ...ex.exercise },
                    ...(ex.ref && ex.ref.source === "catalog" ? { ref: { ...ex.ref } } : {}),
                    sets: ex.sets.map((s) => ({ ...s, targetWeight: 0 })),
                })
            ),
        }));
}

const sameSets = (a: IRoutineExercise, b: IRoutineExercise) => JSON.stringify(a.sets) === JSON.stringify(b.sets);

/**
 * Progress is shared between saved routines: when a finished workout changed
 * an exercise's scheme in its day (`before` -> `after`), the same exercise in
 * the other routines takes the new scheme. Days of the same routine keep
 * their own programming. Returns only the templates that changed.
 */
export function shareProgress(input: {
    before: IRoutineTemplate;
    after: IRoutineTemplate;
    templates: readonly IRoutineTemplate[];
}): IRoutineTemplate[] {
    const updates = new Map<string, IRoutineExercise>();
    for (const ex of input.after.exercises) {
        const key = exerciseKey(ex);
        const previous = input.before.exercises.find((b) => exerciseKey(b) === key);
        if (!previous || !sameSets(previous, ex)) updates.set(key, ex);
    }
    if (updates.size === 0) return [];

    const ownSlot = slotOf(input.after);
    const changed: IRoutineTemplate[] = [];
    for (const template of input.templates) {
        if (slotOf(template) === ownSlot) continue;
        let touched = false;
        const exercises = template.exercises.map((ex) => {
            const update = updates.get(exerciseKey(ex));
            if (!update || sameSets(update, ex)) return ex;
            touched = true;
            return { ...ex, sets: update.sets.map((s) => ({ ...s })) };
        });
        if (touched) changed.push({ ...template, exercises });
    }
    return changed;
}

/** A slot name as stored: trimmed, single spaces, at most DECK_NAME_MAX_LENGTH ("" = default name). */
export function normalizeDeckName(name: string): string {
    return name.trim().replace(/\s+/g, " ").slice(0, DECK_NAME_MAX_LENGTH).trim();
}
