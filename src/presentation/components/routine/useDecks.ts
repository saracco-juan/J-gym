"use client";

/**
 * useDecks — the user's saved routines (up to three, one active): summaries
 * and the online-only actions on them (activate, rename, clear). Activating
 * is blocked while a workout is in progress: it would change today's routine.
 */

import { useCallback, useEffect, useState } from "react";
import type { IRoutineTemplate } from "@/core/domain";
import { toLocalDateStr } from "@/core/schedule";
import type { DeckSummary, RoutineSlot } from "@/core/routine";
import { loadWorkoutInProgress } from "@/infrastructure/account/resetData";
import { getLocalRepositories, subscribeLocalWrites } from "@/infrastructure/local/localRepositories";
import {
    activateDeck,
    clearDeck,
    copyIntoDeck,
    loadDecks,
    renameDeck,
} from "@/infrastructure/local/routineDecks";
import { saveOnline } from "@/infrastructure/sync/syncRuntime";
import { onlineSaveFailure } from "@/presentation/components/sync/onlineSave";
import { useOnline } from "@/presentation/components/sync/useOnline";
import { requestStatsPublish } from "@/presentation/stats/requestStatsPublish";
import { useSyncStore } from "@/presentation/stores/useSyncStore";
import { useWorkoutStore } from "@/presentation/stores/useWorkoutStore";

const FAILED = "No se pudo guardar el cambio. Probá de nuevo.";
const IN_PROGRESS = "Terminá el entrenamiento en curso antes de cambiar tu rutina activa.";

function workoutInProgress(userId: string): Promise<boolean> {
    return loadWorkoutInProgress(getLocalRepositories(), {
        userId,
        today: toLocalDateStr(new Date()),
        storeHasSession: useWorkoutStore.getState().session !== null,
    }).catch(() => false);
}

export function useDecks() {
    const userId = useSyncStore((s) => s.userId);
    const dataVersion = useSyncStore((s) => s.dataVersion);
    const online = useOnline();
    const [decks, setDecks] = useState<DeckSummary[] | null>(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const reload = useCallback(async () => {
        if (!userId) return;
        setDecks((await loadDecks(getLocalRepositories(), userId)).decks);
    }, [userId]);

    useEffect(() => {
        void reload();
        return subscribeLocalWrites(() => void reload());
        // dataVersion: a refresh from the server changed the data.
    }, [reload, dataVersion]);

    const run = useCallback(
        async (write: (uid: string) => Promise<string | null>) => {
            if (!userId) return false;
            setBusy(true);
            setError(null);
            try {
                const refused = await saveOnline(() => write(userId));
                if (refused) setError(refused);
                return refused === null;
            } catch (failure) {
                const message = onlineSaveFailure(failure, FAILED);
                setError(message);
                return message === null;
            } finally {
                setBusy(false);
                await reload();
            }
        },
        [userId, reload]
    );

    const activate = useCallback(
        (slot: RoutineSlot) =>
            run(async (uid) => {
                const repos = getLocalRepositories();
                if (await workoutInProgress(uid)) return IN_PROGRESS;
                const result = await activateDeck(repos, uid, slot);
                if (!result.ok) return "Agregale al menos un día antes de usar esta rutina.";
                // The schedule changed, so the streak may too.
                void requestStatsPublish();
                return null;
            }),
        [run]
    );

    const rename = useCallback(
        (slot: RoutineSlot, name: string) =>
            run(async (uid) => {
                await renameDeck(getLocalRepositories(), uid, slot, name);
                return null;
            }),
        [run]
    );

    const clear = useCallback(
        (slot: RoutineSlot) =>
            run(async (uid) => {
                const result = await clearDeck(getLocalRepositories(), uid, slot);
                return result.ok ? null : "No podés vaciar la rutina activa.";
            }),
        [run]
    );

    /** Copies someone's routine into a slot (without weights), replacing what it held. */
    const copy = useCallback(
        (slot: RoutineSlot, source: readonly IRoutineTemplate[], name: string) =>
            run(async (uid) => {
                const activeSlot = decks?.find((d) => d.active)?.slot;
                if (slot === activeSlot && (await workoutInProgress(uid))) return IN_PROGRESS;
                await copyIntoDeck(getLocalRepositories(), { userId: uid, slot, source, name });
                if (slot === activeSlot) void requestStatsPublish();
                return null;
            }),
        [run, decks]
    );

    return { decks, busy, error, online, activate, rename, clear, copy };
}

export type DecksFlow = ReturnType<typeof useDecks>;
