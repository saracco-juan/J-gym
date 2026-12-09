import type { IRoutineExercise, IRoutineTemplate } from "../../domain";
import {
    DEFAULT_ROUTINE_SETTINGS,
    copyRoutine,
    deckName,
    isRoutineSlot,
    normalizeDeckName,
    shareProgress,
    slotOf,
    summarizeDecks,
    templatesOfSlot,
} from "../decks";

const bench = (reps: number, weight: number, sets = 3) => ({
    exercise: { id: "bench", name: "Press banca" },
    ref: { source: "catalog" as const, id: "bench" },
    sets: Array.from({ length: sets }, (_, i) => ({ setNumber: i + 1, targetReps: reps, targetWeight: weight })),
});

const t = (
    id: string,
    dayName: string,
    slot: number | undefined,
    exercises: IRoutineExercise[] = [bench(12, 40)]
): IRoutineTemplate => ({
    id,
    userId: "u1",
    dayName,
    ...(slot === undefined ? {} : { slot }),
    exercises,
});

describe("slots", () => {
    it("treats a template without slot as slot 1", () => {
        expect(slotOf(t("a", "lunes", undefined))).toBe(1);
        expect(slotOf(t("a", "lunes", 3))).toBe(3);
    });

    it("accepts only slots 1 to 3", () => {
        expect([0, 1, 2, 3, 4, 1.5].map(isRoutineSlot)).toEqual([false, true, true, true, false, false]);
    });

    it("filters the templates of a slot", () => {
        const all = [t("a", "lunes", undefined), t("b", "lunes", 2), t("c", "martes", 1)];
        expect(templatesOfSlot(all, 1).map((x) => x.id)).toEqual(["a", "c"]);
        expect(templatesOfSlot(all, 2).map((x) => x.id)).toEqual(["b"]);
    });
});

describe("deckName", () => {
    it("uses the custom name or a numbered default", () => {
        const settings = { ...DEFAULT_ROUTINE_SETTINGS, names: ["", "  Fuerza ", ""] };
        expect(deckName(settings, 1)).toBe("Rutina 1");
        expect(deckName(settings, 2)).toBe("Fuerza");
        expect(deckName(DEFAULT_ROUTINE_SETTINGS, 3)).toBe("Rutina 3");
    });
});

describe("summarizeDecks", () => {
    it("describes the three slots with the active one marked", () => {
        const all = [t("a", "lunes", 1), t("b", "martes", 1, []), t("c", "lunes", 2, [bench(12, 40), bench(8, 20)])];
        const decks = summarizeDecks(all, { activeSlot: 2, names: ["", "Verano", ""] });
        expect(decks).toEqual([
            { slot: 1, name: "Rutina 1", active: false, dayCount: 1, exerciseCount: 1, empty: false },
            { slot: 2, name: "Verano", active: true, dayCount: 1, exerciseCount: 2, empty: false },
            { slot: 3, name: "Rutina 3", active: false, dayCount: 0, exerciseCount: 0, empty: true },
        ]);
    });
});

describe("copyRoutine", () => {
    let seq = 0;
    const newId = () => `new-${++seq}`;
    beforeEach(() => {
        seq = 0;
    });

    it("copies days, exercises, sets and reps into the slot, without weights", () => {
        const source = [t("x", "lunes", 1, [bench(10, 80)]), t("y", "jueves", 1, [])];
        const copied = copyRoutine({ source, userId: "me", slot: 3, newId });
        expect(copied).toEqual([
            {
                id: "new-1",
                userId: "me",
                dayName: "lunes",
                slot: 3,
                exercises: [
                    {
                        exercise: { id: "bench", name: "Press banca" },
                        ref: { source: "catalog", id: "bench" },
                        sets: [1, 2, 3].map((n) => ({ setNumber: n, targetReps: 10, targetWeight: 0 })),
                    },
                ],
            },
        ]);
    });

    it("turns someone else's custom exercises into plain names", () => {
        const custom = {
            exercise: { id: "c1", name: "Remo raro" },
            ref: { source: "custom" as const, id: "c1" },
            sets: [{ setNumber: 1, targetReps: 8, targetWeight: 30 }],
        };
        const [day] = copyRoutine({ source: [t("x", "lunes", 1, [custom])], userId: "me", slot: 2, newId });
        expect(day.exercises[0]).toEqual({
            exercise: { id: "c1", name: "Remo raro" },
            sets: [{ setNumber: 1, targetReps: 8, targetWeight: 0 }],
        });
    });
});

describe("shareProgress", () => {
    it("applies the new scheme of an exercise to the same exercise in other routines", () => {
        const before = t("a", "lunes", 1, [bench(12, 40)]);
        const after = t("a", "lunes", 1, [bench(8, 40, 4)]);
        const other = t("b", "martes", 2, [bench(12, 40), { ...bench(10, 20), ref: { source: "catalog", id: "squat" }, exercise: { id: "squat", name: "Sentadilla" } }]);
        const untouched = t("c", "lunes", 3, []);

        const changed = shareProgress({ before, after, templates: [after, other, untouched] });
        expect(changed).toHaveLength(1);
        expect(changed[0].id).toBe("b");
        expect(changed[0].exercises[0].sets).toEqual(after.exercises[0].sets);
        expect(changed[0].exercises[1]).toEqual(other.exercises[1]);
    });

    it("leaves the other days of the same routine and unchanged exercises alone", () => {
        const before = t("a", "lunes", 1, [bench(12, 40)]);
        const sameDeck = t("d", "jueves", 1, [bench(12, 40)]);
        expect(shareProgress({ before, after: before, templates: [before, t("b", "lunes", 2)] })).toEqual([]);
        const after = t("a", "lunes", 1, [bench(8, 40, 4)]);
        expect(shareProgress({ before, after, templates: [after, sameDeck] })).toEqual([]);
    });

    it("skips a routine whose exercise already has the new scheme", () => {
        const before = t("a", "lunes", 1, [bench(12, 40)]);
        const after = t("a", "lunes", 1, [bench(8, 40, 4)]);
        expect(shareProgress({ before, after, templates: [after, t("b", "lunes", 2, [bench(8, 40, 4)])] })).toEqual([]);
    });
});

describe("normalizeDeckName", () => {
    it("trims, collapses spaces and caps the length", () => {
        expect(normalizeDeckName("  Fuerza   de  verano ")).toBe("Fuerza de verano");
        expect(normalizeDeckName("x".repeat(40))).toHaveLength(24);
        expect(normalizeDeckName("   ")).toBe("");
    });
});
