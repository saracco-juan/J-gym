import { createSupabaseAnalysisQuota, type RpcClient } from "../supabaseAnalysisQuota";

type Reply = { data: unknown; error: { code?: string; message?: string } | null };

function fakeClient(reply: Reply) {
    const rpc = jest.fn<Promise<Reply>, [string, Record<string, unknown>?]>(async () => reply);
    const client: RpcClient = { rpc };
    return { client, rpc };
}

describe("reserve", () => {
    it("returns the reservation id", async () => {
        const { client, rpc } = fakeClient({ data: "uuid-1", error: null });
        const result = await createSupabaseAnalysisQuota(client).reserve();
        expect(result).toEqual({ ok: true, id: "uuid-1" });
        expect(rpc).toHaveBeenCalledWith("reserve_meal_analysis");
    });

    it.each([
        [{ code: "P0001", message: "daily_limit_reached" }, "daily_limit_reached"],
        [{ code: "42501", message: "anonymous_not_allowed" }, "anonymous_not_allowed"],
        [{ code: "28000", message: "Not authenticated" }, "unauthenticated"],
        [{ code: "42501", message: "permission denied for function" }, "error"],
        [{ code: "P0001", message: "something else" }, "error"],
        [{ code: "08006", message: "connection failure" }, "error"],
        [{}, "error"],
    ])("maps %j to %s", async (error, reason) => {
        const { client } = fakeClient({ data: null, error });
        expect(await createSupabaseAnalysisQuota(client).reserve()).toEqual({ ok: false, reason });
    });

    it("treats an empty answer without an error as a failure", async () => {
        const { client } = fakeClient({ data: null, error: null });
        expect(await createSupabaseAnalysisQuota(client).reserve()).toEqual({ ok: false, reason: "error" });
    });
});

describe("consume and release", () => {
    it.each([
        ["consume", "consume_meal_analysis"],
        ["release", "release_meal_analysis"],
    ] as const)("%s calls %s with the reservation id", async (method, fn) => {
        const { client, rpc } = fakeClient({ data: true, error: null });
        await createSupabaseAnalysisQuota(client)[method]("uuid-1");
        expect(rpc).toHaveBeenCalledWith(fn, { p_id: "uuid-1" });
    });

    it.each(["consume", "release"] as const)("%s throws when the RPC fails", async (method) => {
        const { client } = fakeClient({ data: null, error: { code: "28000", message: "Not authenticated" } });
        await expect(createSupabaseAnalysisQuota(client)[method]("uuid-1")).rejects.toThrow("28000");
    });

    it("treats an already settled reservation (false) as success: calls are idempotent", async () => {
        const { client } = fakeClient({ data: false, error: null });
        await expect(createSupabaseAnalysisQuota(client).release("uuid-1")).resolves.toBeUndefined();
    });
});

describe("remaining", () => {
    it("returns the number", async () => {
        const { client, rpc } = fakeClient({ data: 5, error: null });
        expect(await createSupabaseAnalysisQuota(client).remaining()).toBe(5);
        expect(rpc).toHaveBeenCalledWith("remaining_meal_analyses");
    });

    it("throws on an RPC error or a non-number", async () => {
        const failing = fakeClient({ data: null, error: { code: "XX000" } });
        await expect(createSupabaseAnalysisQuota(failing.client).remaining()).rejects.toThrow("XX000");
        const odd = fakeClient({ data: "5", error: null });
        await expect(createSupabaseAnalysisQuota(odd.client).remaining()).rejects.toThrow("non-number");
    });
});
