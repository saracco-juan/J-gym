/**
 * Saved routines ("decks") against the local database: up to three routines,
 * one active. Writes go through the repositories (outbox); callers that need
 * the server to confirm them wrap the call in `saveOnline`.
 */

import type { IRoutineTemplate } from "@/core/domain";
import {
    copyRoutine,
    normalizeDeckName,
    summarizeDecks,
    type DeckSummary,
    type RoutineSettings,
    type RoutineSlot,
} from "@/core/routine";
import type { LocalRepositories } from "./localRepositories";

export interface DecksData {
    settings: RoutineSettings;
    decks: DeckSummary[];
}

export async function loadDecks(repos: LocalRepositories, userId: string): Promise<DecksData> {
    const [settings, templates] = await Promise.all([
        repos.routineSettings.get(userId),
        repos.routines.listByUser(userId),
    ]);
    return { settings, decks: summarizeDecks(templates, settings) };
}

export type DeckChange = { ok: true } | { ok: false; reason: "empty" | "active" };

/** Makes `slot` the routine the user trains. An empty routine cannot be active. */
export async function activateDeck(
    repos: LocalRepositories,
    userId: string,
    slot: RoutineSlot
): Promise<DeckChange> {
    const { settings, decks } = await loadDecks(repos, userId);
    if (decks[slot - 1].empty) return { ok: false, reason: "empty" };
    if (settings.activeSlot !== slot) {
        await repos.routineSettings.save({ ...settings, userId, activeSlot: slot });
    }
    return { ok: true };
}

export async function renameDeck(
    repos: LocalRepositories,
    userId: string,
    slot: RoutineSlot,
    name: string
): Promise<void> {
    const settings = await repos.routineSettings.get(userId);
    const names = [...settings.names];
    names[slot - 1] = normalizeDeckName(name);
    if (names[slot - 1] === settings.names[slot - 1]) return;
    await repos.routineSettings.save({ ...settings, userId, names });
}

/** Deletes every day of a saved routine. The active one cannot be emptied. */
export async function clearDeck(
    repos: LocalRepositories,
    userId: string,
    slot: RoutineSlot
): Promise<DeckChange> {
    const settings = await repos.routineSettings.get(userId);
    if (settings.activeSlot === slot) return { ok: false, reason: "active" };
    for (const day of await repos.routines.listSlot(userId, slot)) await repos.routines.remove(day.id);
    return { ok: true };
}

/**
 * Copies someone's routine into one of my slots (replacing what it held),
 * without weights. The copy keeps the source's name when the slot has none.
 */
export async function copyIntoDeck(
    repos: LocalRepositories,
    input: {
        userId: string;
        slot: RoutineSlot;
        source: readonly IRoutineTemplate[];
        name: string;
        newId?: () => string;
    }
): Promise<void> {
    const { userId, slot } = input;
    const copied = copyRoutine({
        source: input.source,
        userId,
        slot,
        newId: input.newId ?? (() => crypto.randomUUID()),
    });
    // A weekday the slot already has keeps its id (one routine per user, slot
    // and weekday on the server), so it is an update, not a delete and a create.
    const existing = await repos.routines.listSlot(userId, slot);
    const idByDay = new Map(existing.map((d) => [d.dayName, d.id]));
    const days = copied.map((d) => ({ ...d, id: idByDay.get(d.dayName) ?? d.id }));
    const kept = new Set(days.map((d) => d.id));
    for (const day of existing) if (!kept.has(day.id)) await repos.routines.remove(day.id);
    for (const day of days) await repos.routines.save(day);
    await renameDeck(repos, userId, slot, input.name);
}
