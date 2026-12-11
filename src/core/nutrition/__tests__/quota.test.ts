import {
    ANALYSIS_TIME_ZONE,
    canAnalyze,
    consumeAnalysis,
    countActiveUses,
    DAILY_ANALYSIS_LIMIT,
    quotaDayKey,
    releaseAnalysis,
    remainingAnalyses,
    reserveAnalysis,
    RESERVATION_TTL_MINUTES,
    type AnalysisUse,
} from "../quota";

describe("quota constants", () => {
    it("fixes the limit and the time zone", () => {
        expect(DAILY_ANALYSIS_LIMIT).toBe(7);
        expect(ANALYSIS_TIME_ZONE).toBe("America/Argentina/Buenos_Aires");
    });
});

describe("quotaDayKey", () => {
    it("is still the previous day in Buenos Aires before 03:00 UTC", () => {
        expect(quotaDayKey(new Date("2026-12-11T02:59:59Z"))).toBe("2026-12-10");
    });

    it("rolls over at 03:00 UTC (midnight in Buenos Aires)", () => {
        expect(quotaDayKey(new Date("2026-12-11T03:00:00Z"))).toBe("2026-12-11");
    });

    it("handles year boundaries", () => {
        expect(quotaDayKey(new Date("2027-01-01T02:59:59Z"))).toBe("2026-12-31");
        expect(quotaDayKey(new Date("2027-01-01T03:00:00Z"))).toBe("2027-01-01");
    });
});

describe("remainingAnalyses and canAnalyze", () => {
    it("counts down from the limit", () => {
        expect(remainingAnalyses(0)).toBe(7);
        expect(remainingAnalyses(3)).toBe(4);
        expect(remainingAnalyses(7)).toBe(0);
    });

    it("clamps to 0..limit", () => {
        expect(remainingAnalyses(12)).toBe(0);
        expect(remainingAnalyses(-2)).toBe(7);
        expect(remainingAnalyses(Number.NaN)).toBe(7);
    });

    it("allows analysis only while uses remain", () => {
        expect(canAnalyze(6)).toBe(true);
        expect(canAnalyze(7)).toBe(false);
    });
});

describe("reservation lifecycle (mirrors the SQL functions)", () => {
    const t0 = new Date("2026-12-11T15:00:00Z");
    const minutesLater = (m: number) => new Date(t0.getTime() + m * 60_000);

    function reserveN(n: number, start: AnalysisUse[] = []): AnalysisUse[] {
        let uses = start;
        for (let i = 0; i < n; i++) {
            const r = reserveAnalysis(uses, t0, `id-${start.length + i}`);
            if (!r.ok) throw new Error("unexpected rejection");
            uses = r.uses;
        }
        return uses;
    }

    it("exposes the stale reservation window", () => {
        expect(RESERVATION_TTL_MINUTES).toBe(5);
    });

    it("reserves and then consumes a use", () => {
        const r = reserveAnalysis([], t0, "a");
        expect(r.ok).toBe(true);
        if (!r.ok) return;
        expect(r.id).toBe("a");
        expect(r.uses).toEqual([{ id: "a", day: "2026-12-11", status: "reserved", createdAt: t0.getTime() }]);
        const consumed = consumeAnalysis(r.uses, "a");
        expect(consumed[0].status).toBe("consumed");
        expect(countActiveUses(consumed, "2026-12-11", t0)).toBe(1);
    });

    it("does not consume a use when the call fails (released)", () => {
        const r = reserveAnalysis([], t0, "a");
        if (!r.ok) throw new Error("unexpected rejection");
        const released = releaseAnalysis(r.uses, "a");
        expect(released[0].status).toBe("released");
        expect(countActiveUses(released, "2026-12-11", t0)).toBe(0);
        expect(remainingAnalyses(countActiveUses(released, "2026-12-11", t0))).toBe(7);
    });

    it("rejects the 8th analysis of the day", () => {
        const uses = reserveN(7);
        const eighth = reserveAnalysis(uses, t0, "id-7");
        expect(eighth).toEqual({ ok: false, reason: "daily_limit_reached" });
    });

    it("allows a new reservation after a failed call is released", () => {
        let uses = reserveN(7);
        uses = releaseAnalysis(uses, "id-6");
        const again = reserveAnalysis(uses, t0, "id-7");
        expect(again.ok).toBe(true);
    });

    it("lets a stale reservation stop counting", () => {
        const uses = reserveN(7);
        const justBefore = new Date(minutesLater(RESERVATION_TTL_MINUTES).getTime() - 1);
        expect(countActiveUses(uses, "2026-12-11", justBefore)).toBe(7);
        // Exactly at the TTL it is stale, like `created_at > now() - interval '5 minutes'` in SQL.
        expect(countActiveUses(uses, "2026-12-11", minutesLater(RESERVATION_TTL_MINUTES))).toBe(0);
        const afterTtl = minutesLater(RESERVATION_TTL_MINUTES + 1);
        expect(countActiveUses(uses, "2026-12-11", afterTtl)).toBe(0);
        expect(reserveAnalysis(uses, afterTtl, "late").ok).toBe(true);
    });

    it("keeps consumed uses forever within the day, however old", () => {
        const consumed = reserveN(7).map((u) => ({ ...u, status: "consumed" as const }));
        expect(countActiveUses(consumed, "2026-12-11", minutesLater(600))).toBe(7);
    });

    it("counts each day separately", () => {
        const uses = reserveN(7);
        const nextDay = new Date("2026-12-12T15:00:00Z");
        const r = reserveAnalysis(uses, nextDay, "next");
        expect(r.ok).toBe(true);
        expect(countActiveUses(uses, "2026-12-12", nextDay)).toBe(0);
    });

    it("only consumes or releases rows that are still reserved", () => {
        const r = reserveAnalysis([], t0, "a");
        if (!r.ok) throw new Error("unexpected rejection");
        const released = releaseAnalysis(r.uses, "a");
        expect(consumeAnalysis(released, "a")[0].status).toBe("released");
        const consumed = consumeAnalysis(r.uses, "a");
        expect(releaseAnalysis(consumed, "a")[0].status).toBe("consumed");
        expect(consumeAnalysis(r.uses, "missing")).toEqual(r.uses);
    });

    it("does not mutate its input", () => {
        const r = reserveAnalysis([], t0, "a");
        if (!r.ok) throw new Error("unexpected rejection");
        const snapshot = JSON.parse(JSON.stringify(r.uses));
        consumeAnalysis(r.uses, "a");
        releaseAnalysis(r.uses, "a");
        expect(r.uses).toEqual(snapshot);
    });
});
