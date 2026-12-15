"use client";

/**
 * Data of the meals screen: today's meals, recent meals to reuse and the
 * analyses left. Everything lives on the server (online only), so a failed
 * load is an "offline" or "error" state, never a stale copy.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { recentMealsForReuse, reuseMeal } from "@/core/meals";
import type { MealEntry } from "@/core/mappers";
import { quotaDayKey } from "@/core/nutrition";
import { fetchRemainingAnalyses, getMealEntries } from "@/infrastructure/meals/mealsRuntime";
import { MealRequestError, type MealErrorReason } from "@/infrastructure/meals/mealErrors";

const RECENT_DAYS = 30;
const RECENT_FETCH_LIMIT = 50;
const DAY_MS = 24 * 60 * 60 * 1000;

export type MealsState =
    | { status: "loading" }
    | { status: "error"; reason: MealErrorReason }
    | { status: "ready"; today: MealEntry[]; reusable: MealEntry[]; remaining: number | null };

/** The message to show for a failed action, in Spanish. */
export function failureMessage(error: unknown): string {
    return error instanceof MealRequestError ? error.message : "No se pudo completar la acción. Probá de nuevo.";
}

export function useMealsData(userId: string) {
    const [state, setState] = useState<MealsState>({ status: "loading" });
    const alive = useRef(true);

    const load = useCallback((): Promise<void> => {
        const repo = getMealEntries(userId);
        const now = new Date();
        const since = quotaDayKey(new Date(now.getTime() - RECENT_DAYS * DAY_MS));
        return Promise.all([
            repo.listDay(quotaDayKey(now)),
            repo.listRecent(since, RECENT_FETCH_LIMIT),
            // The counter is a nicety: the server enforces the limit anyway.
            fetchRemainingAnalyses().catch(() => null),
        ])
            .then(([today, recent, remaining]) => {
                if (alive.current) setState({ status: "ready", today, reusable: recentMealsForReuse(recent), remaining });
            })
            .catch((error: unknown) => {
                const reason = error instanceof MealRequestError ? error.reason : "server";
                if (alive.current) setState({ status: "error", reason });
            });
    }, [userId]);

    useEffect(() => {
        alive.current = true;
        void load();
        return () => {
            alive.current = false;
        };
    }, [load]);

    const reload = useCallback(async () => {
        setState({ status: "loading" });
        await load();
    }, [load]);

    /** Saves a meal and refreshes the day. Resolves to an error message, or null. */
    const save = useCallback(
        async (entry: MealEntry): Promise<string | null> => {
            try {
                await getMealEntries(userId).insert(entry);
            } catch (error) {
                return failureMessage(error);
            }
            await load();
            return null;
        },
        [load, userId]
    );

    const remove = useCallback(
        async (id: string): Promise<string | null> => {
            try {
                await getMealEntries(userId).remove(id);
            } catch (error) {
                return failureMessage(error);
            }
            await load();
            return null;
        },
        [load, userId]
    );

    /** Reusing makes no AI call and does not touch the daily limit. */
    const reuse = useCallback(
        (meal: MealEntry) => save(reuseMeal(meal, new Date(), crypto.randomUUID())),
        [save]
    );

    const setRemaining = useCallback((remaining: number) => {
        setState((current) => (current.status === "ready" ? { ...current, remaining } : current));
    }, []);

    return { state, reload, save, remove, reuse, setRemaining };
}
