import type { IRoutineTemplate } from "../domain";
import { WEEKDAYS } from "../routine/editor";
import { asArray, asRecord, asString } from "./coerce";
import { routineExercisesFromRows } from "./routine-mapper";

/** Another user's active routine, as `get_shared_routine` returns it (migration 0008). */
export interface SharedRoutine {
    name: string;
    /** Training days only, Monday first. `id` is a display key, not a stored id. */
    days: IRoutineTemplate[];
}

/** Never throws. Null when the user cannot see it or it has no training day. */
export function sharedRoutineFromJson(json: unknown, ownerId: string): SharedRoutine | null {
    const rec = asRecord(json);
    const order = (day: string) => {
        const i = (WEEKDAYS as readonly string[]).indexOf(day);
        return i === -1 ? WEEKDAYS.length : i;
    };
    const days = asArray(rec.days)
        .map((raw) => {
            const day = asRecord(raw);
            const dayName = asString(day.day_name);
            return {
                id: `${ownerId}:${dayName}`,
                userId: ownerId,
                dayName,
                exercises: routineExercisesFromRows(day.exercises),
            };
        })
        .filter((d) => d.dayName !== "" && d.exercises.length > 0)
        .sort((a, b) => order(a.dayName) - order(b.dayName));
    if (days.length === 0) return null;
    return { name: asString(rec.name) || "Rutina", days };
}
