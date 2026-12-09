"use client";

/**
 * useRoutineEditor — state of the routine editor screen.
 *
 * Loads the stored routines from the local database, keeps the edited draft,
 * and saves online only (`saveOnline`): the change reaches the server right
 * away or the user is told why not. Reloads when a refresh from the server
 * changed the data, unless there are unsaved edits. The rules themselves
 * (operations, validation, save plan) are pure, in core.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
    addDay,
    addExercise,
    addSetRow,
    availableWeekdays,
    draftFromTemplates,
    moveExercise,
    planRoutineSave,
    removeDay,
    removeExercise,
    removeSetRow,
    setPerSet,
    updateExercise,
    updateSetRow,
    validateDraft,
    type DraftDay,
    type DraftIssue,
    type DraftSetRow,
} from "@/core/routine";
import type { ExerciseDescriptor } from "@/core/session";
import { getLocalRepositories } from "@/infrastructure/local/localRepositories";
import {
    loadRoutineEditor,
    saveRoutineEdits,
    type RoutineEditorData,
} from "@/infrastructure/local/queries";
import type { RoutineSlot } from "@/core/routine";
import { saveOnline } from "@/infrastructure/sync/syncRuntime";
import { onlineSaveFailure } from "@/presentation/components/sync/onlineSave";
import { useOnline } from "@/presentation/components/sync/useOnline";
import { requestStatsPublish } from "@/presentation/stats/requestStatsPublish";
import { useSyncStore } from "@/presentation/stores/useSyncStore";

export function useRoutineEditor() {
    const router = useRouter();
    const userId = useSyncStore((s) => s.userId);
    const dataVersion = useSyncStore((s) => s.dataVersion);
    const online = useOnline();
    const [stored, setStored] = useState<RoutineEditorData | null>(null);
    const [draft, setDraft] = useState<DraftDay[]>([]);
    const [activeDayId, setActiveDayId] = useState<string | null>(null);
    const [attempted, setAttempted] = useState(false);
    const [isSaving, setIsSaving] = useState(false);
    const [loadError, setLoadError] = useState(false);
    const [saveError, setSaveError] = useState<string | null>(null);
    // Saved routine the user asked to edit; undefined = the active one.
    const [slot, setSlot] = useState<RoutineSlot | undefined>(undefined);
    // Unsaved edits (or a save in flight): a refresh must not replace the draft.
    const keepDraft = useRef(false);

    useEffect(() => {
        if (userId === undefined) return;
        if (userId === null) {
            router.replace("/login");
            return;
        }
        // dataVersion: a refresh from the server changed the data; reload a clean editor.
        if (keepDraft.current) return;
        let cancelled = false;
        loadRoutineEditor(getLocalRepositories(), userId, slot)
            .then((data) => {
                if (cancelled) return;
                const initial = draftFromTemplates(data.templates);
                setStored(data);
                setDraft(initial);
                setActiveDayId((current) =>
                    current && initial.some((d) => d.id === current) ? current : (initial[0]?.id ?? null)
                );
            })
            .catch(() => {
                if (!cancelled) setLoadError(true);
            });
        return () => {
            cancelled = true;
        };
    }, [router, userId, dataVersion, slot]);

    const initialJson = useMemo(
        () => (stored ? JSON.stringify(draftFromTemplates(stored.templates)) : ""),
        [stored]
    );
    const isDirty = stored !== null && JSON.stringify(draft) !== initialJson;
    useEffect(() => {
        keepDraft.current = isDirty || isSaving;
    }, [isDirty, isSaving]);

    const allIssues = useMemo(() => validateDraft(draft), [draft]);
    // Typed values are checked as they are edited; missing days or exercises
    // only after the user tried to save.
    const issues: DraftIssue[] = allIssues.filter(
        (i) => attempted || i.field === "sets" || i.field === "reps" || i.field === "weight"
    );

    const activeDay = draft.find((d) => d.id === activeDayId) ?? draft[0] ?? null;

    const edit = useCallback((change: (days: DraftDay[]) => DraftDay[]) => {
        setSaveError(null);
        setDraft(change);
    }, []);

    const actions = {
        selectDay: setActiveDayId,
        /** Edits another saved routine. Unsaved edits of this one are dropped (the screen confirms first). */
        selectSlot: (next: RoutineSlot) => {
            if (next === (stored?.slot ?? slot)) return;
            keepDraft.current = false;
            setAttempted(false);
            setSaveError(null);
            setStored(null);
            setActiveDayId(null);
            setSlot(next);
        },
        addDay: (dayName: string) => {
            const id = crypto.randomUUID();
            edit((days) => addDay(days, dayName, id));
            setActiveDayId(id);
        },
        removeDay: (dayId: string) => {
            edit((days) => removeDay(days, dayId));
            setActiveDayId(null);
        },
        addExercise: (dayId: string, exercise: ExerciseDescriptor) =>
            edit((days) => addExercise(days, dayId, exercise, crypto.randomUUID())),
        removeExercise: (dayId: string, exerciseId: string) =>
            edit((days) => removeExercise(days, dayId, exerciseId)),
        moveExercise: (dayId: string, exerciseId: string, direction: "up" | "down") =>
            edit((days) => moveExercise(days, dayId, exerciseId, direction)),
        updateExercise: (
            dayId: string,
            exerciseId: string,
            patch: Parameters<typeof updateExercise>[3]
        ) => edit((days) => updateExercise(days, dayId, exerciseId, patch)),
        setPerSet: (dayId: string, exerciseId: string, perSet: boolean) =>
            edit((days) => setPerSet(days, dayId, exerciseId, perSet)),
        addSetRow: (dayId: string, exerciseId: string) =>
            edit((days) => addSetRow(days, dayId, exerciseId)),
        removeSetRow: (dayId: string, exerciseId: string, index: number) =>
            edit((days) => removeSetRow(days, dayId, exerciseId, index)),
        updateSetRow: (dayId: string, exerciseId: string, index: number, patch: Partial<DraftSetRow>) =>
            edit((days) => updateSetRow(days, dayId, exerciseId, index, patch)),
        save: async () => {
            if (!stored || !userId) return;
            if (allIssues.length > 0) {
                setAttempted(true);
                const firstDay = allIssues.find((i) => i.dayId !== "")?.dayId;
                if (firstDay) setActiveDayId(firstDay);
                return;
            }
            setIsSaving(true);
            setSaveError(null);
            const done = () => {
                // The schedule changed, so the streak may too.
                void requestStatsPublish();
                router.push("/dashboard");
            };
            try {
                const plan = planRoutineSave({ userId, original: stored.templates, draft, slot: stored.slot });
                await saveOnline(() => saveRoutineEdits(getLocalRepositories(), plan));
                done();
            } catch (error) {
                const message = onlineSaveFailure(error, "No se pudo guardar la rutina. Probá de nuevo.");
                if (message === null) return done();
                setSaveError(message);
                setIsSaving(false);
            }
        },
    };

    return {
        isLoading: !stored && !loadError,
        loadError,
        saveError,
        isSaving,
        isDirty,
        slot: stored?.slot ?? slot,
        online,
        attempted,
        draft,
        activeDay,
        activeTemplateId: stored?.activeTemplateId ?? null,
        freeWeekdays: availableWeekdays(draft),
        issues,
        actions,
    };
}
