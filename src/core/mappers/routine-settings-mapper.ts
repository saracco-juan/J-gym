import { DEFAULT_ROUTINE_SETTINGS, isRoutineSlot, ROUTINE_SLOTS, type RoutineSettings } from "../routine/decks";
import { asArray, asNumber, asRecord, asString } from "./coerce";

export const ROUTINE_SETTINGS_SCHEMA_VERSION = 1;

/** Saved routines of a user: which one is active and their names. */
export interface RoutineSettingsWithUser extends RoutineSettings {
    userId: string;
}

export interface RoutineSettingsRow {
    user_id: string;
    active_slot: number;
    deck_names: string[];
    schema_version: number;
}

function threeNames(names: readonly unknown[]): string[] {
    return ROUTINE_SLOTS.map((_, i) => (typeof names[i] === "string" ? (names[i] as string) : ""));
}

/** Never throws. */
export function routineSettingsFromRow(row: unknown): RoutineSettingsWithUser {
    const rec = asRecord(row);
    const slot = asNumber(rec.active_slot);
    return {
        userId: asString(rec.user_id),
        activeSlot: isRoutineSlot(slot) ? slot : DEFAULT_ROUTINE_SETTINGS.activeSlot,
        names: threeNames(asArray(rec.deck_names)),
    };
}

/** `updated_at` is maintained by the server trigger, so it is not sent. */
export function routineSettingsToRow(settings: RoutineSettingsWithUser): RoutineSettingsRow {
    return {
        user_id: settings.userId,
        active_slot: settings.activeSlot,
        deck_names: threeNames(settings.names),
        schema_version: ROUTINE_SETTINGS_SCHEMA_VERSION,
    };
}
