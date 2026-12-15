import { readRemainingAnalyses } from "../remainingAnalyses";
import type { RpcClient } from "../supabaseAnalysisQuota";

const client = (reply: Awaited<ReturnType<RpcClient["rpc"]>> | Error): RpcClient & { calls: string[] } => {
    const calls: string[] = [];
    return {
        calls,
        rpc(fn) {
            calls.push(fn);
            return reply instanceof Error ? Promise.reject(reply) : Promise.resolve(reply);
        },
    };
};

describe("readRemainingAnalyses", () => {
    it("returns the number from the RPC", async () => {
        const c = client({ data: 4, error: null });
        expect(await readRemainingAnalyses(c)).toBe(4);
        expect(c.calls).toEqual(["remaining_meal_analyses"]);
    });

    it("returns 0 when none are left", async () => {
        expect(await readRemainingAnalyses(client({ data: 0, error: null }))).toBe(0);
    });

    it("rejects a non numeric answer as a server error", async () => {
        await expect(readRemainingAnalyses(client({ data: null, error: null }))).rejects.toMatchObject({ reason: "server" });
        await expect(readRemainingAnalyses(client({ data: "3", error: null }))).rejects.toMatchObject({ reason: "server" });
    });

    it("maps an expired session", async () => {
        await expect(readRemainingAnalyses(client({ data: null, error: { code: "PGRST301", message: "JWT expired" } }))).rejects.toMatchObject({ reason: "auth" });
    });

    it("maps a failed request to offline", async () => {
        await expect(readRemainingAnalyses(client(new TypeError("Failed to fetch")))).rejects.toMatchObject({ reason: "offline" });
    });
});
