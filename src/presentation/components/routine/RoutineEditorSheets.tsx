"use client";

/** The bottom sheets of the routine editor: add day or exercise, delete day, discard edits. */

import { weekdayLabel } from "@/core/routine";
import ConfirmSheet from "@/presentation/components/ui/ConfirmSheet";
import ExercisePicker from "@/presentation/components/workout/ExercisePicker";
import AddDaySheet from "./AddDaySheet";
import type { useRoutineEditor } from "./useRoutineEditor";

export type EditorSheet = "add-day" | "add-exercise" | "delete-day" | "discard" | null;

export default function RoutineEditorSheets({
    sheet,
    editor,
    onClose,
    onDiscard,
    onKeepEditing,
}: {
    sheet: EditorSheet;
    editor: ReturnType<typeof useRoutineEditor>;
    onClose: () => void;
    onDiscard: () => void;
    onKeepEditing: () => void;
}) {
    const { activeDay, actions } = editor;
    return (
        <>
            {sheet === "add-day" && (
                <AddDaySheet
                    weekdays={editor.freeWeekdays}
                    onSelect={(dayName) => {
                        actions.addDay(dayName);
                        onClose();
                    }}
                    onClose={onClose}
                />
            )}

            {sheet === "add-exercise" && activeDay && (
                <ExercisePicker
                    mode="add"
                    exclude={activeDay.exercises.flatMap((e) => (e.ref ? [e.ref] : []))}
                    onSelect={(exercise) => {
                        actions.addExercise(activeDay.id, exercise);
                        onClose();
                    }}
                    onClose={onClose}
                />
            )}

            {sheet === "delete-day" && activeDay && (
                <ConfirmSheet
                    title={`¿Eliminar ${weekdayLabel(activeDay.dayName)}?`}
                    message="Se quita la rutina de este día con sus ejercicios. Tus entrenamientos anteriores no cambian. Se aplica cuando guardes."
                    confirmLabel="Eliminar día"
                    cancelLabel="Conservar día"
                    destructive
                    onConfirm={() => {
                        actions.removeDay(activeDay.id);
                        onClose();
                    }}
                    onCancel={onClose}
                />
            )}

            {sheet === "discard" && (
                <ConfirmSheet
                    title="¿Descartar los cambios?"
                    message="Hay cambios sin guardar en esta rutina. Si seguís, se pierden."
                    confirmLabel="Descartar cambios"
                    cancelLabel="Seguir editando"
                    destructive
                    onConfirm={onDiscard}
                    onCancel={onKeepEditing}
                />
            )}
        </>
    );
}
