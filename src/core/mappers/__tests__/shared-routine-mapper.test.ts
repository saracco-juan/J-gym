import { sharedRoutineFromJson } from "../shared-routine-mapper";

describe("sharedRoutineFromJson", () => {
    it("maps the RPC result into days ordered by weekday, dropping rest days", () => {
        const result = sharedRoutineFromJson(
            {
                name: "Fuerza",
                days: [
                    { day_name: "viernes", exercises: [] },
                    {
                        day_name: "jueves",
                        exercises: [
                            {
                                exercise_id: "bench",
                                exercise_name: "Press banca",
                                ref: { source: "catalog", id: "bench" },
                                sets: [{ set_number: 1, target_reps: 8, target_weight: 70 }],
                            },
                        ],
                    },
                    { day_name: "lunes", exercises: [{ exercise_id: "x", exercise_name: "Remo", sets: [] }] },
                ],
            },
            "owner"
        );
        expect(result?.name).toBe("Fuerza");
        expect(result?.days.map((d) => d.dayName)).toEqual(["lunes", "jueves"]);
        expect(result?.days[1]).toMatchObject({
            userId: "owner",
            exercises: [{ exercise: { name: "Press banca" }, sets: [{ targetReps: 8 }] }],
        });
    });

    it("returns null when there is nothing to show", () => {
        expect(sharedRoutineFromJson(null, "o")).toBeNull();
        expect(sharedRoutineFromJson({ name: "x", days: [] }, "o")).toBeNull();
        expect(sharedRoutineFromJson("garbage", "o")).toBeNull();
    });
});
