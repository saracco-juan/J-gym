import "fake-indexeddb/auto";
import type { IRoutineTemplate } from "@/core/domain";
import { createSession, sessionReducer } from "@/core/session";
import { StandardHypertrophyStrategy } from "@/core/strategies";
import { JgymDatabase } from "../db";
import { createLocalRepositories, type LocalRepositories } from "../localRepositories";
import { finishWorkoutLocally, loadRoutineEditor, loadWeekPlan, resetUserData } from "../queries";
import { activateDeck, clearDeck, copyIntoDeck, loadDecks, renameDeck } from "../routineDecks";

let db: JgymDatabase;
let repos: LocalRepositories;
let dbCount = 0;
let seq = 0;

beforeEach(() => {
    db = new JgymDatabase(`jgym-decks-${dbCount++}`);
    repos = createLocalRepositories(db, { now: () => 1000, newId: () => `id-${++seq}` });
});
afterEach(() => db.close());

const bench = (reps: number, weight: number) => ({
    exercise: { id: "bench", name: "Press banca" },
    ref: { source: "catalog" as const, id: "bench" },
    sets: [1, 2, 3].map((n) => ({ setNumber: n, targetReps: reps, targetWeight: weight })),
});
const day = (id: string, dayName: string, slot: number, exercises = [bench(12, 40)]): IRoutineTemplate => ({
    id,
    userId: "u1",
    dayName,
    slot,
    exercises,
});

describe("saved routines", () => {
    it("summarizes the slots and switches the active one, never to an empty slot", async () => {
        await repos.routines.save(day("a", "lunes", 1));
        await repos.routines.save(day("b", "martes", 2));

        expect((await loadDecks(repos, "u1")).decks.map((d) => [d.slot, d.active, d.empty])).toEqual([
            [1, true, false],
            [2, false, false],
            [3, false, true],
        ]);
        expect(await activateDeck(repos, "u1", 3)).toEqual({ ok: false, reason: "empty" });
        expect(await activateDeck(repos, "u1", 2)).toEqual({ ok: true });
        expect((await repos.routines.listActive("u1")).map((r) => r.id)).toEqual(["b"]);
        expect((await repos.routines.getByDay("u1", "lunes"))).toBeUndefined();
        expect(await repos.routines.getByDay("u1", "martes")).toMatchObject({ id: "b" });

        const pending = (await repos.outbox.list()).find((e) => e.entity === "routineSettings");
        expect(pending?.payload).toMatchObject({ userId: "u1", activeSlot: 2 });
    });

    it("renames a slot and clears an inactive one", async () => {
        await repos.routines.save(day("a", "lunes", 1));
        await repos.routines.save(day("b", "martes", 2));
        await renameDeck(repos, "u1", 2, "  Verano ");
        expect((await loadDecks(repos, "u1")).decks[1].name).toBe("Verano");

        expect(await clearDeck(repos, "u1", 1)).toEqual({ ok: false, reason: "active" });
        expect(await clearDeck(repos, "u1", 2)).toEqual({ ok: true });
        expect(await repos.routines.listSlot("u1", 2)).toEqual([]);
    });

    it("copies a routine into a slot without weights, reusing ids of its weekdays", async () => {
        await repos.routines.save(day("old-mon", "lunes", 3, [bench(5, 100)]));
        await repos.routines.save(day("old-fri", "viernes", 3));
        const source = [
            { ...day("x", "lunes", 1, [bench(10, 80)]), userId: "other" },
            { ...day("y", "jueves", 1), userId: "other" },
        ];
        let n = 0;
        await copyIntoDeck(repos, { userId: "u1", slot: 3, source, name: "Rutina de Sofi", newId: () => `c${++n}` });

        const copied = await repos.routines.listSlot("u1", 3);
        expect(copied.map((d) => [d.id, d.dayName]).sort()).toEqual([
            ["c2", "jueves"],
            ["old-mon", "lunes"],
        ]);
        expect(copied.every((d) => d.userId === "u1")).toBe(true);
        expect(copied.flatMap((d) => d.exercises.flatMap((e) => e.sets.map((s) => s.targetWeight)))).toEqual(
            Array(6).fill(0)
        );
        expect((await loadDecks(repos, "u1")).decks[2].name).toBe("Rutina de Sofi");
    });

    it("edits one saved routine at a time", async () => {
        await repos.routines.save(day("a", "lunes", 1));
        await repos.routines.save(day("b", "martes", 2));
        expect((await loadRoutineEditor(repos, "u1")).templates.map((t) => t.id)).toEqual(["a"]);
        const second = await loadRoutineEditor(repos, "u1", 2);
        expect(second.slot).toBe(2);
        expect(second.templates.map((t) => t.id)).toEqual(["b"]);
    });

    it("plans the week from the active routine only", async () => {
        await repos.routines.save(day("a", "lunes", 1));
        await repos.routines.save(day("b", "martes", 2));
        const plan = await loadWeekPlan(repos, "u1", "2026-01-05");
        const counts = Object.fromEntries(plan.days.map((d) => [d.dayName, d.exerciseCount]));
        expect(counts.lunes).toBe(1);
        expect(counts.martes).toBe(0);
    });

    it("shares progress with the same exercise in the other routines", async () => {
        const bench12 = day("a", "lunes", 1);
        await repos.routines.save(bench12);
        await repos.routines.save(day("b", "jueves", 2));
        await finishWorkoutLocally(repos, {
            userId: "u1",
            routineId: "a",
            logId: "log-1",
            date: "2026-01-05",
            completedAtIso: "2026-01-05T10:00:00.000Z",
            strategy: new StandardHypertrophyStrategy(),
            weightOverrides: {},
            state: sessionReducer(createSession(bench12.exercises), {
                type: "completeAllAsPlanned",
                exerciseKey: "bench",
            }),
        });
        const mine = await repos.routines.get("a");
        const other = await repos.routines.get("b");
        expect(mine?.exercises[0].sets).not.toEqual(bench(12, 40).sets);
        expect(other?.exercises[0].sets).toEqual(mine?.exercises[0].sets);
    });

    it("a reset starts the saved routines over", async () => {
        await repos.routines.save(day("a", "lunes", 2));
        await repos.routineSettings.save({ userId: "u1", activeSlot: 2, names: ["", "X", ""] });
        await resetUserData(repos, "u1");
        expect(await repos.routineSettings.get("u1")).toEqual({ userId: "u1", activeSlot: 1, names: ["", "", ""] });
        expect(await repos.routines.listByUser("u1")).toEqual([]);
    });
});
