/**
 * Daily photo-analysis quota rules.
 *
 * The database is the real enforcement: `reserve_meal_analysis`,
 * `consume_meal_analysis` and `release_meal_analysis` in migration 0009 run
 * atomically under RLS. This module mirrors their rules as a pure model so
 * they are covered by Jest ("failed calls do not consume a use", "the 8th
 * call is rejected", stale reservations expire). Keep both in sync.
 */

export const DAILY_ANALYSIS_LIMIT = 7;
export const ANALYSIS_TIME_ZONE = "America/Argentina/Buenos_Aires";
/** A reservation older than this stops counting (the caller crashed or timed out). */
export const RESERVATION_TTL_MINUTES = 5;

const dayFormat = new Intl.DateTimeFormat("en-CA", {
    timeZone: ANALYSIS_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
});

/** Calendar day (YYYY-MM-DD) of an instant in Buenos Aires: the quota day. */
export function quotaDayKey(instant: Date): string {
    const parts = dayFormat.formatToParts(instant);
    const part = (type: string): string => parts.find((p) => p.type === type)?.value ?? "";
    return `${part("year")}-${part("month")}-${part("day")}`;
}

/** Uses left today, clamped to 0..limit. */
export function remainingAnalyses(usesToday: number): number {
    if (!Number.isFinite(usesToday)) return DAILY_ANALYSIS_LIMIT;
    return Math.min(DAILY_ANALYSIS_LIMIT, Math.max(0, DAILY_ANALYSIS_LIMIT - usesToday));
}

export function canAnalyze(usesToday: number): boolean {
    return remainingAnalyses(usesToday) > 0;
}

export type AnalysisUseStatus = "reserved" | "consumed" | "released";

/** Model of a `meal_analysis_uses` row. `createdAt` is epoch milliseconds. */
export interface AnalysisUse {
    id: string;
    day: string;
    status: AnalysisUseStatus;
    createdAt: number;
}

/** Uses of `day` that count: consumed, or reserved and not stale at `now`. */
export function countActiveUses(uses: readonly AnalysisUse[], day: string, now: Date): number {
    const cutoff = now.getTime() - RESERVATION_TTL_MINUTES * 60_000;
    return uses.filter(
        (use) =>
            use.day === day &&
            (use.status === "consumed" || (use.status === "reserved" && use.createdAt > cutoff))
    ).length;
}

export type ReserveResult =
    | { ok: true; id: string; uses: AnalysisUse[] }
    | { ok: false; reason: "daily_limit_reached" };

/** Reserves a use for today, or rejects when the limit is reached. `id` is supplied by the caller. */
export function reserveAnalysis(uses: readonly AnalysisUse[], now: Date, id: string): ReserveResult {
    const day = quotaDayKey(now);
    if (!canAnalyze(countActiveUses(uses, day, now))) return { ok: false, reason: "daily_limit_reached" };
    return { ok: true, id, uses: [...uses, { id, day, status: "reserved", createdAt: now.getTime() }] };
}

function settle(uses: readonly AnalysisUse[], id: string, status: AnalysisUseStatus): AnalysisUse[] {
    return uses.map((use) => (use.id === id && use.status === "reserved" ? { ...use, status } : use));
}

/** The call succeeded: the reservation becomes a spent use. Only reserved rows change. */
export function consumeAnalysis(uses: readonly AnalysisUse[], id: string): AnalysisUse[] {
    return settle(uses, id, "consumed");
}

/** The call failed: the reservation is given back. Only reserved rows change. */
export function releaseAnalysis(uses: readonly AnalysisUse[], id: string): AnalysisUse[] {
    return settle(uses, id, "released");
}
