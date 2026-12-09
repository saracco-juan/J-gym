import type { IRoutineTemplate } from "../domain";
import { slotOf } from "../routine/decks";

export interface RoutineRekey {
    from: string;
    to: string;
}

/**
 * routine_templates has UNIQUE(user_id, slot, day_name). A locally generated UUID
 * can collide with a server row of the same day created before offline sync
 * existed. The server id wins: the local routine is re-keyed to it, so the
 * pending upsert updates that row (local content still wins).
 */
export function planRoutineRekeys(
    local: readonly IRoutineTemplate[],
    server: readonly { id: string; dayName: string; slot?: number }[]
): RoutineRekey[] {
    const rekeys: RoutineRekey[] = [];
    for (const routine of local) {
        const serverRow = server.find(
            (s) => s.dayName === routine.dayName && slotOf(s) === slotOf(routine)
        );
        if (serverRow && serverRow.id !== routine.id) {
            rekeys.push({ from: routine.id, to: serverRow.id });
        }
    }
    return rekeys;
}
