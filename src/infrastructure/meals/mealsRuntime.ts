/**
 * Browser wiring of the meal screens: the Supabase browser client and the real
 * fetch. Client-only; tests use the factories it composes.
 */

import { createSupabaseBrowserClient } from "@/infrastructure/auth/browserClient";
import type { FatAnswer } from "@/core/nutrition";
import { analyzeMealPhoto, type AnalyzePhotoResult } from "./analyzeMealPhoto";
import { createMealEntriesRepository, type MealEntriesRepository } from "./mealEntriesRepository";
import { MealRequestError } from "./mealErrors";
import { readRemainingAnalyses } from "./remainingAnalyses";

function requireOnline(): void {
    if (typeof navigator !== "undefined" && !navigator.onLine) throw new MealRequestError("offline");
}

export function getMealEntries(userId: string): MealEntriesRepository {
    const repo = createMealEntriesRepository(createSupabaseBrowserClient(), userId);
    return {
        async listDay(day) {
            requireOnline();
            return repo.listDay(day);
        },
        async listRecent(since, limit) {
            requireOnline();
            return repo.listRecent(since, limit);
        },
        async insert(entry) {
            requireOnline();
            return repo.insert(entry);
        },
        async remove(id) {
            requireOnline();
            return repo.remove(id);
        },
    };
}

export async function fetchRemainingAnalyses(): Promise<number> {
    requireOnline();
    return readRemainingAnalyses(createSupabaseBrowserClient());
}

export function requestMealAnalysis(input: { image: Blob; description: string; fat: FatAnswer }): Promise<AnalyzePhotoResult> {
    return analyzeMealPhoto(input, (url, init) => fetch(url, init));
}
