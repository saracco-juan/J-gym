import { advanceCursor, planLogRefresh, planReplace } from "../refresh";

const ids = (xs: { id: string }[]) => xs.map((x) => x.id);

describe("planReplace", () => {
    const pending = new Set(["p"]);

    it("stores every server item and removes local items the server no longer has", () => {
        const plan = planReplace([{ id: "a" }, { id: "b" }], ["b", "old"], new Set<string>(), (x) => x.id);
        expect(ids(plan.put)).toEqual(["a", "b"]);
        expect(plan.remove).toEqual(["old"]);
    });

    it("never touches an item with a pending local write", () => {
        const plan = planReplace([{ id: "p" }, { id: "a" }], ["p", "q"], new Set(["p", "q"]), (x) => x.id);
        expect(ids(plan.put)).toEqual(["a"]);
        expect(plan.remove).toEqual([]);
        void pending;
    });
});

describe("planLogRefresh", () => {
    it("stores changed server logs and removes local logs deleted on the server", () => {
        const plan = planLogRefresh({
            serverIds: ["a", "b"],
            changed: [{ id: "b" }],
            localIds: ["a", "gone"],
            pendingIds: new Set<string>(),
        });
        expect(ids(plan.put)).toEqual(["b"]);
        expect(plan.remove).toEqual(["gone"]);
    });

    it("keeps a log finished offline that is still waiting to be sent", () => {
        const plan = planLogRefresh({
            serverIds: [],
            changed: [],
            localIds: ["offline"],
            pendingIds: new Set(["offline"]),
        });
        expect(plan.remove).toEqual([]);
    });

    it("does not overwrite a pending log with the server copy", () => {
        const plan = planLogRefresh({
            serverIds: ["x"],
            changed: [{ id: "x" }],
            localIds: ["x"],
            pendingIds: new Set(["x"]),
        });
        expect(plan.put).toEqual([]);
    });
});

describe("advanceCursor", () => {
    it("moves to the latest updated_at seen", () => {
        expect(
            advanceCursor(null, ["2026-01-02T10:00:00+00:00", "2026-01-03T09:00:00+00:00", undefined])
        ).toBe("2026-01-03T09:00:00+00:00");
    });

    it("never moves back and keeps the previous cursor without rows", () => {
        expect(advanceCursor("2026-02-01T00:00:00+00:00", ["2026-01-01T00:00:00+00:00"])).toBe(
            "2026-02-01T00:00:00+00:00"
        );
        expect(advanceCursor("2026-02-01T00:00:00+00:00", [])).toBe("2026-02-01T00:00:00+00:00");
        expect(advanceCursor(null, [])).toBeNull();
    });

    it("compares instants, not text", () => {
        expect(advanceCursor("2026-01-01T12:00:00+00:00", ["2026-01-01T10:00:00-03:00"])).toBe(
            "2026-01-01T10:00:00-03:00"
        );
    });
});
