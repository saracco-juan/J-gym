import { describePlanLoad, describePlanScheme, isUniformPlan } from "../set-plan";

const uniform = [1, 2, 3].map((n) => ({ setNumber: n, targetReps: 10, targetWeight: 40 }));
const pyramid = [
    { setNumber: 1, targetReps: 12, targetWeight: 20 },
    { setNumber: 2, targetReps: 10, targetWeight: 25 },
    { setNumber: 3, targetReps: 8, targetWeight: 30 },
];

describe("isUniformPlan", () => {
    it("is true when every set has the same reps and weight", () => {
        expect(isUniformPlan(uniform)).toBe(true);
    });

    it("is false when any set differs", () => {
        expect(isUniformPlan(pyramid)).toBe(false);
        expect(isUniformPlan([uniform[0], { ...uniform[1], targetWeight: 42.5 }])).toBe(false);
    });

    it("is true for an empty or single set plan", () => {
        expect(isUniformPlan([])).toBe(true);
        expect(isUniformPlan([pyramid[0]])).toBe(true);
    });
});

describe("describePlanScheme", () => {
    it("shows sets x reps for uniform reps", () => {
        expect(describePlanScheme(uniform)).toBe("3x10");
    });

    it("lists every set's reps when they vary", () => {
        expect(describePlanScheme(pyramid)).toBe("3x(12/10/8)");
    });
});

describe("describePlanLoad", () => {
    it("shows a single weight when it does not vary", () => {
        expect(describePlanLoad(uniform)).toBe("40kg");
    });

    it("shows first to last weight when it varies", () => {
        expect(describePlanLoad(pyramid)).toBe("20→30kg");
    });

    it("formats decimals without trailing noise", () => {
        expect(describePlanLoad([{ setNumber: 1, targetReps: 8, targetWeight: 22.5 }])).toBe("22.5kg");
    });
});
