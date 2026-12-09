import type { IRoutineTemplate, IWorkoutLog } from "@/core/domain";
import { coalesceEntry, type OutboxEntry } from "../outbox";
import { classifySyncError, shouldDropFailedEntry } from "../classify-error";
import { dayOverrideEntityId, detachTemplate, toSyncCommand } from "../commands";
import { planFlush } from "../flush-plan";
import { planRoutineRekeys } from "../adoption";
import { canClearLocalData, resolveUserId } from "../local-user";

function entry(
    partial: Partial<OutboxEntry> & Pick<OutboxEntry, "entity" | "entityId" | "op">
): OutboxEntry {
    return {
        ...coalesceEntry(undefined, {
            id: `e-${partial.entityId}`,
            entity: partial.entity,
            entityId: partial.entityId,
            op: partial.op,
            payload: partial.payload ?? null,
            now: partial.createdAt ?? 100,
        }),
        ...partial,
    };
}

const routine: IRoutineTemplate = { id: "r1", userId: "u1", dayName: "lunes", exercises: [] };
const log: IWorkoutLog = {
    id: "l1",
    userId: "u1",
    templateId: "r1",
    date: "2026-01-05",
    exercises: [],
    completedAt: "2026-01-05T10:00:00.000Z",
};

describe("classifySyncError", () => {
    it("treats 401 as auth", () => {
        expect(classifySyncError({ status: 401 })).toBe("auth");
        expect(classifySyncError({ status: 401, code: "42501" })).toBe("auth");
    });

    it("treats a permission refusal with a session as forbidden, not as signed out", () => {
        expect(classifySyncError({ status: 403, code: "42501" })).toBe("forbidden");
        expect(classifySyncError({ status: 403 })).toBe("forbidden");
        expect(classifySyncError({ code: "42501" })).toBe("forbidden");
    });

    it("treats JWT problems as auth even without a status", () => {
        expect(classifySyncError({ code: "PGRST301" })).toBe("auth");
        expect(classifySyncError({ message: "JWT expired" })).toBe("auth");
    });

    it("detects unique and foreign key violations", () => {
        expect(classifySyncError({ status: 409, code: "23505" })).toBe("unique-conflict");
        expect(classifySyncError({ status: 409, code: "23503" })).toBe("missing-parent");
    });

    it("detects network failures", () => {
        expect(classifySyncError({ message: "TypeError: Failed to fetch" })).toBe("network");
        expect(classifySyncError({ status: 0 })).toBe("network");
        expect(classifySyncError({ message: "Load failed" })).toBe("network");
    });

    it("retries everything else with backoff", () => {
        expect(classifySyncError({ status: 500, message: "boom" })).toBe("retry");
        expect(classifySyncError({})).toBe("retry");
    });
});

describe("planFlush", () => {
    const upsertR = entry({ entity: "routine", entityId: "r1", op: "upsert", payload: routine });

    it("pauses without a session and does not select entries", () => {
        expect(planFlush({ entries: [upsertR], now: 1000, userId: null })).toEqual({
            kind: "paused",
            reason: "signed-out",
        });
    });

    it("orders the due batch parents first", () => {
        const logE = entry({ entity: "workoutLog", entityId: "l1", op: "upsert", payload: log, createdAt: 50 });
        const plan = planFlush({ entries: [logE, upsertR], now: 1000, userId: "u1" });
        expect(plan.kind).toBe("send");
        if (plan.kind === "send") {
            expect(plan.batch.map((e) => e.entity)).toEqual(["routine", "workoutLog"]);
        }
    });

    it("skips entries that are not due yet", () => {
        const later = { ...upsertR, nextAttemptAt: 5000 };
        expect(planFlush({ entries: [later], now: 1000, userId: "u1" })).toEqual({ kind: "send", batch: [] });
    });

    it("does not send upserts that belong to another user", () => {
        const other = entry({
            entity: "routine",
            entityId: "r9",
            op: "upsert",
            payload: { ...routine, id: "r9", userId: "someone-else" },
        });
        const del = entry({ entity: "routine", entityId: "r8", op: "delete" });
        const plan = planFlush({ entries: [other, del, upsertR], now: 1000, userId: "u1" });
        if (plan.kind !== "send") throw new Error("expected send");
        expect(plan.batch.map((e) => e.entityId).sort()).toEqual(["r1", "r8"]);
    });
});

describe("toSyncCommand", () => {
    it("maps a routine upsert to a row owned by the session user", () => {
        const cmd = toSyncCommand(
            entry({ entity: "routine", entityId: "r1", op: "upsert", payload: { ...routine, userId: "stale" } }),
            "u1",
            "2026-01-01T00:00:00.000Z"
        );
        expect(cmd).toMatchObject({
            kind: "upsert",
            table: "routine_templates",
            row: { id: "r1", user_id: "u1", day_name: "lunes", schema_version: 2 },
        });
    });

    it("maps the saved routines settings to an upsert on user_id", () => {
        const cmd = toSyncCommand(
            entry({
                entity: "routineSettings",
                entityId: "stale",
                op: "upsert",
                payload: { userId: "stale", activeSlot: 2, names: ["", "Fuerza", ""] },
            }),
            "u1",
            "x"
        );
        expect(cmd).toEqual({
            kind: "upsert",
            table: "routine_settings",
            onConflict: "user_id",
            row: { user_id: "u1", active_slot: 2, deck_names: ["", "Fuerza", ""], schema_version: 1 },
        });
    });

    it("maps a log upsert and keeps an empty template as null", () => {
        const cmd = toSyncCommand(
            entry({ entity: "workoutLog", entityId: "l1", op: "upsert", payload: { ...log, templateId: "" } }),
            "u1",
            "x"
        );
        expect(cmd).toMatchObject({
            kind: "upsert",
            table: "workout_logs",
            row: { id: "l1", user_id: "u1", template_id: null },
        });
    });

    it("maps a custom exercise upsert, clearing deleted_at", () => {
        const cmd = toSyncCommand(
            entry({
                entity: "customExercise",
                entityId: "c1",
                op: "upsert",
                payload: { id: "c1", userId: "u1", name: "Remo", muscleGroup: "back", isBodyweight: false },
            }),
            "u1",
            "x"
        );
        expect(cmd).toEqual({
            kind: "upsert",
            table: "custom_exercises",
            row: { id: "c1", user_id: "u1", name: "Remo", muscle_group: "back", is_bodyweight: false, deleted_at: null },
        });
    });

    it("hard deletes routines and logs, soft deletes custom exercises", () => {
        expect(toSyncCommand(entry({ entity: "routine", entityId: "r1", op: "delete" }), "u1", "now")).toEqual({
            kind: "delete",
            table: "routine_templates",
            id: "r1",
        });
        expect(toSyncCommand(entry({ entity: "workoutLog", entityId: "l1", op: "delete" }), "u1", "now")).toEqual({
            kind: "delete",
            table: "workout_logs",
            id: "l1",
        });
        expect(toSyncCommand(entry({ entity: "customExercise", entityId: "c1", op: "delete" }), "u1", "now")).toEqual({
            kind: "soft-delete",
            table: "custom_exercises",
            id: "c1",
            deletedAt: "now",
        });
    });
});

describe("profile commands", () => {
    const profile = { userId: "stale", displayName: "Juan", avatarColor: "#2563eb" };

    it("upserts the profile keyed by user_id, owned by the session user", () => {
        const cmd = toSyncCommand(
            entry({ entity: "profile", entityId: "u1", op: "upsert", payload: profile }),
            "u1",
            "x"
        );
        expect(cmd).toEqual({
            kind: "upsert",
            table: "profiles",
            onConflict: "user_id",
            row: { user_id: "u1", display_name: "Juan", avatar_color: "#2563eb" },
        });
    });

    it("never deletes a profile", () => {
        expect(() =>
            toSyncCommand(entry({ entity: "profile", entityId: "u1", op: "delete" }), "u1", "x")
        ).toThrow(/never deleted/);
    });

    it("holds back a profile that belongs to another user", () => {
        const other = entry({
            entity: "profile",
            entityId: "u9",
            op: "upsert",
            payload: { ...profile, userId: "u9" },
        });
        const plan = planFlush({ entries: [other], now: 1000, userId: "u1" });
        expect(plan).toEqual({ kind: "send", batch: [] });
    });
});

describe("detachTemplate", () => {
    it("nulls the template of a log upsert and refuses anything else", () => {
        const logCmd = toSyncCommand(entry({ entity: "workoutLog", entityId: "l1", op: "upsert", payload: log }), "u1", "x");
        expect(detachTemplate(logCmd)).toMatchObject({ row: { id: "l1", template_id: null } });

        const routineCmd = toSyncCommand(entry({ entity: "routine", entityId: "r1", op: "upsert", payload: routine }), "u1", "x");
        expect(detachTemplate(routineCmd)).toBeNull();
    });
});

describe("planRoutineRekeys", () => {
    it("only matches a server routine of the same saved routine (slot)", () => {
        const local = [{ ...routine, id: "local-2", slot: 2 }];
        expect(planRoutineRekeys(local, [{ id: "srv-1", dayName: "lunes", slot: 1 }])).toEqual([]);
        expect(planRoutineRekeys(local, [{ id: "srv-2", dayName: "lunes", slot: 2 }])).toEqual([
            { from: "local-2", to: "srv-2" },
        ]);
        // No slot on either side means slot 1.
        expect(planRoutineRekeys([{ ...routine, id: "l" }], [{ id: "s", dayName: "lunes" }])).toEqual([
            { from: "l", to: "s" },
        ]);
    });

    it("re-keys a local routine to the server id of the same day", () => {
        const local = [{ ...routine, id: "local-1" }, { ...routine, id: "local-2", dayName: "martes" }];
        const server = [
            { id: "srv-1", dayName: "lunes" },
            { id: "local-2", dayName: "martes" },
        ];
        expect(planRoutineRekeys(local, server)).toEqual([{ from: "local-1", to: "srv-1" }]);
    });

    it("returns nothing when ids already match or the day is unknown to the server", () => {
        expect(planRoutineRekeys([routine], [{ id: "r1", dayName: "lunes" }])).toEqual([]);
        expect(planRoutineRekeys([routine], [{ id: "x", dayName: "martes" }])).toEqual([]);
    });
});

describe("resolveUserId", () => {
    it("prefers the session user", () => {
        expect(resolveUserId({ sessionUserId: "u1", cachedUserId: "u0", online: true })).toBe("u1");
    });
    it("falls back to the cached user only while offline", () => {
        expect(resolveUserId({ sessionUserId: null, cachedUserId: "u0", online: false })).toBe("u0");
        expect(resolveUserId({ sessionUserId: null, cachedUserId: "u0", online: true })).toBeNull();
        expect(resolveUserId({ sessionUserId: null, cachedUserId: null, online: false })).toBeNull();
    });
});

describe("canClearLocalData", () => {
    it("only allows clearing when nothing is pending", () => {
        expect(canClearLocalData(0)).toBe(true);
        expect(canClearLocalData(2)).toBe(false);
    });
});

describe("stats commands", () => {
    const stats = {
        streak: 3,
        bestStreak: 5,
        xp: 120,
        level: 2,
        xpIntoLevel: 20,
        xpForNextLevel: 200,
        bestLifts: { "back-squat": null, "bench-press": null, "lat-pulldown": null },
        status: "steady",
        weeklyVolumeKg: 800,
        weekStart: "2026-11-16",
        monthlyProgressPct: 0,
        monthStart: "2026-11-01",
        workoutsCount: 4,
        achievements: [],
    };

    it("upserts the snapshot keyed by user_id, owned by the session user", () => {
        const cmd = toSyncCommand(
            entry({ entity: "stats", entityId: "u1", op: "upsert", payload: { userId: "stale", stats } }),
            "u1",
            "x"
        );
        expect(cmd).toMatchObject({
            kind: "upsert",
            table: "public_stats",
            onConflict: "user_id",
            row: { user_id: "u1", streak: 3, xp: 120, week_start: "2026-11-16", month: "2026-11-01" },
        });
    });

    it("never deletes a snapshot", () => {
        expect(() =>
            toSyncCommand(entry({ entity: "stats", entityId: "u1", op: "delete" }), "u1", "x")
        ).toThrow(/never deleted/);
    });

    it("holds back a snapshot that belongs to another user", () => {
        const other = entry({
            entity: "stats",
            entityId: "u9",
            op: "upsert",
            payload: { userId: "u9", stats },
        });
        expect(planFlush({ entries: [other], now: 1000, userId: "u1" })).toEqual({
            kind: "send",
            batch: [],
        });
    });
});

describe("day override commands", () => {
    const payload = { userId: "stale", date: "2026-11-20", dayName: "martes" };

    it("upserts the override keyed by user_id and date, owned by the session user", () => {
        const cmd = toSyncCommand(
            entry({ entity: "dayOverride", entityId: "2026-11-20", op: "upsert", payload }),
            "u1",
            "x"
        );
        expect(cmd).toEqual({
            kind: "upsert",
            table: "day_overrides",
            onConflict: "user_id,date",
            row: { user_id: "u1", date: "2026-11-20", day_name: "martes", schema_version: 1 },
        });
    });

    it("keys the outbox entry by user and date", () => {
        expect(dayOverrideEntityId("u1", "2026-11-20")).toBe("u1:2026-11-20");
        expect(dayOverrideEntityId("u2", "2026-11-20")).not.toBe(dayOverrideEntityId("u1", "2026-11-20"));
    });

    it("deletes a removed override by the session user and its date", () => {
        const cmd = toSyncCommand(
            entry({
                entity: "dayOverride",
                entityId: "stale:2026-11-20",
                op: "delete",
                payload: { userId: "stale", date: "2026-11-20" },
            }),
            "u1",
            "x"
        );
        expect(cmd).toEqual({
            kind: "delete-by-date",
            table: "day_overrides",
            userId: "u1",
            date: "2026-11-20",
        });
    });

    it("holds back upserts and deletes of overrides that belong to another user", () => {
        const mine = { ...payload, userId: "u1" };
        const other = { ...payload, userId: "u9" };
        const entries = [
            entry({ id: "a", entity: "dayOverride", entityId: "2026-11-20", op: "upsert", payload: other }),
            entry({ id: "b", entity: "dayOverride", entityId: "2026-11-21", op: "delete", payload: other }),
            entry({ id: "c", entity: "dayOverride", entityId: "2026-11-22", op: "delete", payload: mine }),
        ];
        const plan = planFlush({ entries, now: 1000, userId: "u1" });
        expect(plan.kind === "send" && plan.batch.map((e) => e.id)).toEqual(["c"]);
    });
});

describe("shouldDropFailedEntry", () => {
    it("drops a failed stats snapshot unless the device is offline", () => {
        expect(shouldDropFailedEntry("stats", "auth")).toBe(true);
        expect(shouldDropFailedEntry("stats", "retry")).toBe(true);
        expect(shouldDropFailedEntry("stats", "missing-parent")).toBe(true);
        expect(shouldDropFailedEntry("stats", "unique-conflict")).toBe(true);
        expect(shouldDropFailedEntry("stats", "network")).toBe(false);
    });

    it("never drops anything else", () => {
        for (const entity of ["routine", "customExercise", "workoutLog", "profile", "dayOverride"] as const) {
            expect(shouldDropFailedEntry(entity, "auth")).toBe(false);
            expect(shouldDropFailedEntry(entity, "retry")).toBe(false);
        }
    });
});
