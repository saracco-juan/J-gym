import { routineSettingsFromRow, routineSettingsToRow } from "../routine-settings-mapper";

describe("routine settings mapper", () => {
    it("maps a row and tolerates garbage", () => {
        expect(
            routineSettingsFromRow({ user_id: "u1", active_slot: 2, deck_names: ["", "Fuerza", "Verano"] })
        ).toEqual({ userId: "u1", activeSlot: 2, names: ["", "Fuerza", "Verano"] });
        expect(routineSettingsFromRow({ user_id: "u1", active_slot: 9, deck_names: "x" })).toEqual({
            userId: "u1",
            activeSlot: 1,
            names: ["", "", ""],
        });
        expect(routineSettingsFromRow(null)).toEqual({ userId: "", activeSlot: 1, names: ["", "", ""] });
    });

    it("writes snake_case with three names", () => {
        expect(routineSettingsToRow({ userId: "u1", activeSlot: 3, names: ["A"] })).toEqual({
            user_id: "u1",
            active_slot: 3,
            deck_names: ["A", "", ""],
            schema_version: 1,
        });
    });
});
