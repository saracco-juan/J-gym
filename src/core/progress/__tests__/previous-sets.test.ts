import type { IWorkoutLog, ISetResult } from "../../domain";
import { beatsPreviousSet, findPreviousSets } from "../history";

function entry(sets: ISetResult[], refId: string | null = "bench-press", name = "Press banca") {
    return {
        exercise: { id: `row-${refId ?? name}`, name },
        ...(refId ? { ref: { source: "catalog" as const, id: refId } } : {}),
        sets,
    };
}

function log(date: string, exercises: IWorkoutLog["exercises"]): IWorkoutLog {
    return { id: `log-${date}`, userId: "u1", templateId: "t", date, exercises, completedAt: null };
}

const set = (setNumber: number, actualReps: number, actualWeight: number, toFailure?: boolean): ISetResult => ({
    setNumber,
    actualReps,
    actualWeight,
    ...(toFailure ? { toFailure } : {}),
});

describe("findPreviousSets", () => {
    it("returns the sets of the latest session before the given date", () => {
        const logs = [
            log("2026-01-12", [entry([set(1, 10, 25, true)])]),
            log("2026-01-05", [entry([set(1, 12, 20)])]),
        ];
        expect(findPreviousSets(logs, "bench-press", "2026-01-19")).toEqual([set(1, 10, 25, true)]);
    });

    it("ignores sessions on or after the given date", () => {
        const logs = [
            log("2026-01-05", [entry([set(1, 12, 20)])]),
            log("2026-01-19", [entry([set(1, 8, 30)])]),
        ];
        expect(findPreviousSets(logs, "bench-press", "2026-01-19")).toEqual([set(1, 12, 20)]);
    });

    it("skips sessions where the exercise has no logged sets (skipped)", () => {
        const logs = [
            log("2026-01-05", [entry([set(1, 12, 20)])]),
            log("2026-01-12", [entry([])]),
        ];
        expect(findPreviousSets(logs, "bench-press", "2026-01-19")).toEqual([set(1, 12, 20)]);
    });

    it("matches legacy entries without ref by their catalog name", () => {
        const logs = [log("2026-01-05", [entry([set(1, 8, 0)], null, "Dominadas")])];
        expect(findPreviousSets(logs, "pull-up", "2026-01-19")).toEqual([set(1, 8, 0)]);
    });

    it("returns an empty list when the exercise was never logged", () => {
        expect(findPreviousSets([], "bench-press", "2026-01-19")).toEqual([]);
    });
});

describe("beatsPreviousSet", () => {
    const prev = { reps: 10, weight: 20 };

    it("is true with more reps at the same or higher weight", () => {
        expect(beatsPreviousSet({ reps: 11, weight: 20 }, prev)).toBe(true);
        expect(beatsPreviousSet({ reps: 11, weight: 22.5 }, prev)).toBe(true);
    });

    it("is true with more weight and at least the same reps", () => {
        expect(beatsPreviousSet({ reps: 10, weight: 22.5 }, prev)).toBe(true);
    });

    it("is false when equal, lower, or a trade-off", () => {
        expect(beatsPreviousSet({ reps: 10, weight: 20 }, prev)).toBe(false);
        expect(beatsPreviousSet({ reps: 9, weight: 20 }, prev)).toBe(false);
        expect(beatsPreviousSet({ reps: 8, weight: 25 }, prev)).toBe(false);
    });
});
