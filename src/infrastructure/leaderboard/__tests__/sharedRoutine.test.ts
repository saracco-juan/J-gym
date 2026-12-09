import { loadSharedRoutine } from "../sharedRoutine";

jest.mock("@/infrastructure/auth/browserClient", () => ({ createSupabaseBrowserClient: jest.fn() }));

const client = (result: { data: unknown; error: { message: string } | null } | Error) => ({
    rpc: jest.fn(async () => {
        if (result instanceof Error) throw result;
        return result;
    }),
});

describe("loadSharedRoutine", () => {
    const day = { day_name: "lunes", exercises: [{ exercise_id: "b", exercise_name: "Press banca", sets: [] }] };

    it("calls the RPC with the target and parses the routine", async () => {
        const c = client({ data: { name: "Fuerza", days: [day] }, error: null });
        const result = await loadSharedRoutine(c as never, "t1", () => true);
        expect(c.rpc).toHaveBeenCalledWith("get_shared_routine", { target: "t1" });
        expect(result).toMatchObject({ kind: "ok", routine: { name: "Fuerza", days: [{ dayName: "lunes" }] } });
    });

    it("reports empty, offline and server errors", async () => {
        expect(await loadSharedRoutine(client({ data: null, error: null }) as never, "t", () => true)).toEqual({
            kind: "empty",
        });
        expect(await loadSharedRoutine(client({ data: null, error: null }) as never, "t", () => false)).toEqual({
            kind: "offline",
        });
        expect(
            await loadSharedRoutine(client({ data: null, error: { message: "boom" } }) as never, "t", () => true)
        ).toEqual({ kind: "error", message: "boom" });
        expect(await loadSharedRoutine(client(new TypeError("Failed to fetch")) as never, "t", () => true)).toEqual({
            kind: "offline",
        });
    });
});
