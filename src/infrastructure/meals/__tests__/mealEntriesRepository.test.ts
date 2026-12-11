import type { SupabaseClient } from "@supabase/supabase-js";
import type { MealEntry } from "@/core/mappers";
import { createMealEntriesRepository } from "../mealEntriesRepository";
import { MealRequestError } from "../mealErrors";

type Reply = { data?: unknown[] | null; error: { message?: string; code?: string } | null; status: number };

/** A chainable query builder that records each call and resolves with `reply` when awaited. */
function fakeClient(reply: Reply | Error) {
    const calls: string[] = [];
    let inserted: unknown;
    const builder: Record<string, unknown> = {};
    const chain = (name: string) => (...args: unknown[]) => {
        calls.push(`${name}(${args.map((a) => JSON.stringify(a)).join(",")})`);
        return builder;
    };
    for (const name of ["select", "eq", "gte", "order", "limit", "delete"]) builder[name] = chain(name);
    builder.insert = (row: unknown) => {
        inserted = row;
        calls.push("insert");
        return builder;
    };
    builder.then = (resolve: (value: Reply) => unknown, reject: (reason: unknown) => unknown) =>
        reply instanceof Error ? Promise.reject(reply).then(resolve, reject) : Promise.resolve(reply).then(resolve);
    const client = {
        from(table: string) {
            calls.push(`from(${table})`);
            return builder;
        },
    } as unknown as SupabaseClient;
    return { client, calls, inserted: () => inserted };
}

const entry: MealEntry = {
    id: "m1",
    eatenOn: "2026-12-11",
    name: "Milanesa",
    ingredients: [{ name: "Milanesa", grams: 150, matched: true }],
    kcal: 600,
    protein: 30,
    carbs: 50,
    fat: 20,
    source: "photo",
};

const row = {
    id: "m1",
    user_id: "u1",
    eaten_on: "2026-12-11",
    name: "Milanesa",
    ingredients: [{ name: "Milanesa", grams: 150, matched: true }],
    kcal: "600",
    protein: "30",
    carbs: 50,
    fat: 20,
    source: "photo",
};

describe("createMealEntriesRepository", () => {
    it("lists a day's meals oldest first and maps rows without the user id", async () => {
        const { client, calls } = fakeClient({ data: [row], error: null, status: 200 });
        const meals = await createMealEntriesRepository(client, "u1").listDay("2026-12-11");

        expect(meals).toEqual([entry]);
        expect("userId" in meals[0]).toBe(false);
        expect(calls).toEqual(["from(meal_entries)", 'select("*")', 'eq("eaten_on","2026-12-11")', 'order("created_at",{"ascending":true})']);
    });

    it("lists recent meals newest first with a limit", async () => {
        const { client, calls } = fakeClient({ data: [row, row], error: null, status: 200 });
        const meals = await createMealEntriesRepository(client, "u1").listRecent("2026-11-11", 50);

        expect(meals).toHaveLength(2);
        expect(calls).toContain('gte("eaten_on","2026-11-11")');
        expect(calls).toContain('order("eaten_on",{"ascending":false})');
        expect(calls).toContain("limit(50)");
    });

    it("treats a null result as no meals", async () => {
        const { client } = fakeClient({ data: null, error: null, status: 200 });
        expect(await createMealEntriesRepository(client, "u1").listDay("2026-12-11")).toEqual([]);
    });

    it("inserts the entry as a row owned by the user", async () => {
        const { client, inserted } = fakeClient({ error: null, status: 201 });
        await createMealEntriesRepository(client, "u1").insert(entry);
        expect(inserted()).toMatchObject({ id: "m1", user_id: "u1", eaten_on: "2026-12-11", source: "photo", kcal: 600 });
    });

    it("treats a duplicate id as saved (a retry of a save that reached the server)", async () => {
        const { client } = fakeClient({ error: { code: "23505", message: "duplicate key" }, status: 409 });
        await expect(createMealEntriesRepository(client, "u1").insert(entry)).resolves.toBeUndefined();
    });

    it("deletes by id", async () => {
        const { client, calls } = fakeClient({ error: null, status: 204 });
        await createMealEntriesRepository(client, "u1").remove("m1");
        expect(calls).toEqual(["from(meal_entries)", "delete()", 'eq("id","m1")']);
    });

    it("reports a rejected request as offline", async () => {
        const { client } = fakeClient(new TypeError("Failed to fetch"));
        await expect(createMealEntriesRepository(client, "u1").listDay("2026-12-11")).rejects.toMatchObject({
            reason: "offline",
        });
    });

    it("reports status 0 as offline", async () => {
        const { client } = fakeClient({ data: null, error: { message: "network" }, status: 0 });
        await expect(createMealEntriesRepository(client, "u1").remove("m1")).rejects.toMatchObject({ reason: "offline" });
    });

    it.each([
        [{ message: "JWT expired", code: "PGRST301" }, 401],
        [{ message: "invalid JWT" }, 400],
        [{ message: "nope" }, 401],
    ])("reports %p as an expired session", async (error, status) => {
        const { client } = fakeClient({ data: null, error, status });
        await expect(createMealEntriesRepository(client, "u1").listDay("2026-12-11")).rejects.toMatchObject({
            reason: "auth",
        });
    });

    it("reports any other failure as a server error with a Spanish message", async () => {
        const { client } = fakeClient({ error: { message: "violates check constraint", code: "23514" }, status: 400 });
        const failure = await createMealEntriesRepository(client, "u1").insert(entry).catch((e: unknown) => e);
        expect(failure).toBeInstanceOf(MealRequestError);
        expect(failure).toMatchObject({ reason: "server", message: "No se pudo completar la acción. Probá de nuevo." });
    });
});
