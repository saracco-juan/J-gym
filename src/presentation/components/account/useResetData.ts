"use client";

/**
 * useResetData: flow of the "Reiniciar datos" sheet. A workout in progress
 * blocks the reset (checked when the sheet opens, from the store and from the
 * session saved on the device). Online only: the deletes reach the server
 * right away (`saveOnline`), so another device does not bring the data back.
 */

import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import { resetDataBlock, type ResetDataBlock } from "@/core/account";
import { toLocalDateStr } from "@/core/schedule";
import { loadWorkoutInProgress, resetOwnData } from "@/infrastructure/account/resetData";
import { getLocalRepositories } from "@/infrastructure/local/localRepositories";
import { saveOnline } from "@/infrastructure/sync/syncRuntime";
import { onlineSaveFailure } from "@/presentation/components/sync/onlineSave";
import { useOnline } from "@/presentation/components/sync/useOnline";
import { useAuthStore } from "@/presentation/stores/useAuthStore";
import { useSyncStore } from "@/presentation/stores/useSyncStore";
import { useWorkoutStore } from "@/presentation/stores/useWorkoutStore";

const ERROR = "No pudimos reiniciar tus datos. Probá de nuevo.";

export function useResetData() {
    const router = useRouter();
    const [isOpen, setIsOpen] = useState(false);
    const [block, setBlock] = useState<ResetDataBlock | null>(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const online = useOnline();

    const start = useCallback(async () => {
        const userId = useSyncStore.getState().userId;
        setError(null);
        setBlock(null);
        setIsOpen(true);
        if (!userId) return;
        const inProgress = await loadWorkoutInProgress(getLocalRepositories(), {
            userId,
            today: toLocalDateStr(new Date()),
            storeHasSession: useWorkoutStore.getState().session !== null,
        }).catch(() => false);
        setBlock(resetDataBlock({ workoutInProgress: inProgress }));
    }, []);

    const close = useCallback(() => setIsOpen(false), []);

    const confirm = useCallback(async () => {
        const userId = useSyncStore.getState().userId;
        const user = useAuthStore.getState().user;
        if (!userId || !user || block !== null || busy) return;
        setBusy(true);
        setError(null);
        const done = () => {
            useWorkoutStore.getState().resetStore();
            setIsOpen(false);
            router.replace("/onboarding");
        };
        try {
            await saveOnline(() =>
                resetOwnData(getLocalRepositories(), {
                    userId,
                    today: toLocalDateStr(new Date()),
                    registered: !user.isAnonymous,
                })
            );
            done();
        } catch (failure) {
            const message = onlineSaveFailure(failure, ERROR);
            if (message === null) done();
            else setError(message);
        } finally {
            setBusy(false);
        }
    }, [block, busy, router]);

    return { isOpen, block, busy, error, online, start, close, confirm };
}

export type ResetDataFlow = ReturnType<typeof useResetData>;
