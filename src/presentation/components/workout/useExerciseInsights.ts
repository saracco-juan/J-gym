"use client";

/**
 * useExerciseInsights — what the local logs say about the exercises of the
 * active session: personal records, stagnant exercises and the sets of the
 * last session of each exercise. Everything comes from the local database,
 * so it works offline. Keyed by exercise ref id.
 */

import { useEffect, useState } from "react";
import type { ISetResult } from "@/core/domain";
import { getLocalRepositories } from "@/infrastructure/local/localRepositories";
import {
    loadPersonalBests,
    loadPreviousSets,
    loadStagnantExercises,
} from "@/infrastructure/local/queries";

export interface ExerciseInsights {
    prs: Record<string, number>;
    stagnant: ReadonlySet<string>;
    previousSets: Record<string, ISetResult[]>;
}

const EMPTY_STAGNANT: ReadonlySet<string> = new Set();

/**
 * @param userId null or undefined while there is no user.
 * @param keys exercise ref ids of the session (null without a session).
 * @param date local date of the session (YYYY-MM-DD): earlier sessions only.
 */
export function useExerciseInsights(
    userId: string | null | undefined,
    keys: readonly string[] | null,
    date: string | undefined
): ExerciseInsights {
    const [prs, setPrs] = useState<Record<string, number>>({});
    const [stagnant, setStagnant] = useState<ReadonlySet<string>>(EMPTY_STAGNANT);
    const [previousSets, setPreviousSets] = useState<Record<string, ISetResult[]>>({});

    const hasSession = keys !== null;
    // A stable dependency: reload only when the set of exercises changes.
    const keysId = keys ? [...new Set(keys)].sort().join("|") : "";

    useEffect(() => {
        if (!hasSession || !userId) return;
        let cancelled = false;
        const repos = getLocalRepositories();
        loadPersonalBests(repos, userId)
            .then((bests) => {
                if (!cancelled) setPrs(bests);
            })
            .catch(() => {});
        loadStagnantExercises(repos, userId)
            .then((found) => {
                if (!cancelled) setStagnant(found);
            })
            .catch(() => {});
        return () => {
            cancelled = true;
        };
    }, [hasSession, userId]);

    useEffect(() => {
        if (!userId || !keysId || !date) return;
        let cancelled = false;
        loadPreviousSets(getLocalRepositories(), userId, keysId.split("|"), date)
            .then((found) => {
                if (!cancelled) setPreviousSets(found);
            })
            .catch(() => {});
        return () => {
            cancelled = true;
        };
    }, [userId, keysId, date]);

    return { prs, stagnant, previousSets };
}
