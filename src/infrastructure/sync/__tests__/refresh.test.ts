import "fake-indexeddb/auto";
import type { IRoutineTemplate, IWorkoutLog } from "@/core/domain";
import { logToRow, profileToRow, routineToRow } from "@/core/mappers";
import { JgymDatabase } from "@/infrastructure/local/db";
import { createLocalRepositories, type LocalRepositories } from "@/infrastructure/local/localRepositories";
import { logsCursorKey, runRefresh } from "../refresh";
import { SyncTransportError, type SyncTransport } from "../transport";

let db: JgymDatabase;
let repos: LocalRepositories;
let dbCount = 0;
let seq = 0;

class FakeTransport implements SyncTransport {
    routines: unknown[] = [];
    customs: unknown[] = [];
    logs: Record<string, unknown>[] = [];
    overrides: unknown[] | Error = [];
    profile: unknown | null = null;
    settings: unknown | null = null;
    sinceCalls: (string | null)[] = [];

    async execute(): Promise<void> {}
    async fetchRoutines(): Promise<unknown[]> {
        return this.routines;
    }
    async fetchCustomExercises(): Promise<unknown[]> {
        return this.customs;
    }
    async fetchLogIds(): Promise<string[]> {
        return this.logs.map((r) => r.id as string);
    }
    async fetchLogsUpdatedSince(_userId: string, since: string | null): Promise<unknown[]> {
        this.sinceCalls.push(since);
        return since === null
            ? this.logs
            : this.logs.filter((r) => Date.parse(r.updated_at as string) >= Date.parse(since));
    }
    async fetchDayOverrides(): Promise<unknown[]> {
        if (this.overrides instanceof Error) throw this.overrides;
        return this.overrides;
    }
    async fetchProfile(): Promise<unknown | null> {
        return this.profile;
    }
    async fetchRoutineSettings(): Promise<unknown | null> {
        return this.settings;
    }
}

let transport: FakeTransport;

beforeEach(() => {
    db = new JgymDatabase(`jgym-refresh-${dbCount++}`);
    repos = createLocalRepositories(db, { now: () => 1000, newId: () => `id-${++seq}` });
    transport = new FakeTransport();
});

afterEach(() => db.close());

const routine: IRoutineTemplate = { id: "r1", userId: "u1", dayName: "lunes", exercises: [] };
const log: IWorkoutLog = {
    id: "l1",
    userId: "u1",
    templateId: "r1",
    date: "2026-01-05",
    exercises: [],
    completedAt: null,
};
const logRow = (l: IWorkoutLog, updatedAt: string) => ({ ...logToRow(l), updated_at: updatedAt });

/** Stores items as if they were already synced (no pending outbox entries). */
async function seedSynced(work: () => Promise<void>): Promise<void> {
    await work();
    for (const e of await repos.outbox.list()) await repos.outbox.complete(e.id);
}

const run = () => runRefresh(repos, transport, "u1", 5000);

describe("runRefresh", () => {
    it("replaces local data with the server state, deletions included", async () => {
        await seedSynced(async () => {
            await repos.routines.save({ ...routine, id: "old", dayName: "martes" });
            await repos.workoutLogs.save({ ...log, id: "gone" });
        });
        transport.routines = [{ ...routineToRow(routine), updated_at: "2026-01-01T00:00:00Z" }];
        transport.logs = [logRow(log, "2026-01-05T10:00:00Z")];

        expect(await run()).toBe(true);
        expect((await repos.routines.listByUser("u1")).map((r) => r.id)).toEqual(["r1"]);
        expect((await repos.workoutLogs.listByUser("u1")).map((l) => l.id)).toEqual(["l1"]);
        expect(await repos.outbox.count()).toBe(0);
    });

    it("reports no change when the device already matches the server", async () => {
        transport.routines = [routineToRow(routine)];
        expect(await run()).toBe(true);
        expect(await run()).toBe(false);
    });

    it("keeps items with a pending write, like a workout finished offline", async () => {
        await repos.workoutLogs.save({ ...log, id: "offline" });
        await repos.routines.save({ ...routine, id: "local-r" });
        transport.routines = [{ ...routineToRow({ ...routine, id: "srv-r" }) }];

        await run();
        expect((await repos.workoutLogs.listByUser("u1")).map((l) => l.id)).toEqual(["offline"]);
        // The server routine of the same weekday is not pulled next to the pending one.
        expect((await repos.routines.listByUser("u1")).map((r) => r.id)).toEqual(["local-r"]);
    });

    it("pulls workouts incrementally from the stored cursor", async () => {
        transport.logs = [logRow(log, "2026-01-05T10:00:00Z")];
        await run();
        expect(await repos.meta.get(logsCursorKey("u1"))).toBe("2026-01-05T10:00:00Z");

        transport.logs = [
            logRow(log, "2026-01-05T10:00:00Z"),
            logRow({ ...log, id: "l2", date: "2026-01-07" }, "2026-01-07T10:00:00Z"),
        ];
        await run();
        expect(transport.sinceCalls).toEqual([null, "2026-01-05T10:00:00Z"]);
        expect((await repos.workoutLogs.listByUser("u1")).map((l) => l.id).sort()).toEqual(["l1", "l2"]);
    });

    it("refetches every workout when the server has one the device is missing", async () => {
        transport.logs = [
            logRow(log, "2026-01-05T10:00:00Z"),
            logRow({ ...log, id: "l2", date: "2026-01-07" }, "2026-01-07T10:00:00Z"),
        ];
        await run();
        await db.workoutLogs.clear();

        await run();
        expect(transport.sinceCalls).toEqual([null, "2026-01-07T10:00:00Z", null]);
        expect((await repos.workoutLogs.listByUser("u1")).map((l) => l.id).sort()).toEqual(["l1", "l2"]);
    });

    it("treats swapped days as optional but rethrows connectivity errors", async () => {
        transport.overrides = new SyncTransportError("relation does not exist", 404, "42P01");
        transport.routines = [routineToRow(routine)];
        await run();
        expect(await repos.routines.get("r1")).toBeDefined();

        transport.overrides = new SyncTransportError("Failed to fetch", 0);
        await expect(run()).rejects.toThrow("Failed to fetch");
    });

    it("stores the server profile unless a local one is waiting to be sent", async () => {
        const profile = { userId: "u1", displayName: "Juan", avatarColor: "#2563eb" };
        transport.profile = profileToRow(profile);
        await run();
        expect(await repos.profiles.get("u1")).toEqual(profile);

        await repos.profiles.save({ ...profile, displayName: "Juani" });
        await run();
        expect((await repos.profiles.get("u1"))?.displayName).toBe("Juani");
    });

    it("pulls the saved routines settings and keeps every slot's days", async () => {
        transport.routines = [
            routineToRow(routine),
            routineToRow({ ...routine, id: "r2", slot: 2 }),
        ];
        transport.settings = { user_id: "u1", active_slot: 2, deck_names: ["", "Fuerza", ""] };
        await run();
        expect(await repos.routineSettings.get("u1")).toEqual({
            userId: "u1",
            activeSlot: 2,
            names: ["", "Fuerza", ""],
        });
        expect((await repos.routines.listActive("u1")).map((r) => r.id)).toEqual(["r2"]);
        expect((await repos.routines.listByUser("u1")).map((r) => r.id).sort()).toEqual(["r1", "r2"]);
    });

    it("keeps a pending routine's weekday only within its own slot", async () => {
        await repos.routines.save({ ...routine, id: "local-r", slot: 2 });
        transport.routines = [
            routineToRow({ ...routine, id: "srv-1" }),
            routineToRow({ ...routine, id: "srv-2", slot: 2 }),
        ];
        await run();
        expect((await repos.routines.listByUser("u1")).map((r) => r.id).sort()).toEqual(["local-r", "srv-1"]);
    });
});
