"use client";

/**
 * RoutineEditor — the saved routines (up to three, one active) and the editor
 * of the selected one: add or delete days, and per day add, remove and
 * reorder exercises and edit their sets, reps and target weight. Saves online.
 */

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, Trash } from "@phosphor-icons/react";
import { weekdayLabel } from "@/core/routine";
import BackButton from "@/presentation/components/ui/BackButton";
import EmptyRoutine from "./EmptyRoutine";
import OfflineNotice from "@/presentation/components/sync/OfflineNotice";
import ExerciseEditorCard from "./ExerciseEditorCard";
import RoutineEditorSkeleton from "./RoutineEditorSkeleton";
import { useRoutineEditor } from "./useRoutineEditor";
import DeckBar from "./DeckBar";
import RoutineEditorSheets, { type EditorSheet as Sheet } from "./RoutineEditorSheets";
import { useDecks } from "./useDecks";
import type { RoutineSlot } from "@/core/routine";


function Alert({ children }: { children: React.ReactNode }) {
    return (
        <div role="alert" className="mx-4 rounded-xl border border-danger-border bg-danger-soft px-4 py-3">
            <p className="body-6 text-danger-text">{children}</p>
        </div>
    );
}

export default function RoutineEditor() {
    const router = useRouter();
    const editor = useRoutineEditor();
    const decks = useDecks();
    const [sheet, setSheet] = useState<Sheet>(null);
    // Saved routine to switch to once unsaved edits are discarded.
    const [nextSlot, setNextSlot] = useState<RoutineSlot | null>(null);
    const { activeDay, draft, issues, actions } = editor;

    if (editor.isLoading) return <RoutineEditorSkeleton />;
    if (editor.loadError) return <Alert>No se pudo cargar tu rutina. Cierra la pantalla e intenta de nuevo.</Alert>;

    const dayIssue = (field: "days" | "exercises") => issues.find((i) => i.field === field && (field === "days" || i.dayId === activeDay?.id));
    const isDayInProgress = activeDay !== null && activeDay.id === editor.activeTemplateId;
    const goBack = () => (window.history.length > 1 ? router.back() : router.push("/dashboard"));
    const requestBack = () => (editor.isDirty ? setSheet("discard") : goBack());
    const requestSlot = (slot: RoutineSlot) => {
        if (!editor.isDirty) return actions.selectSlot(slot);
        setNextSlot(slot);
        setSheet("discard");
    };

    return (
        <div className="flex flex-col gap-4 pb-28">
            <div className="sticky top-0 z-40 bg-surface-base/95 px-4 pt-3 backdrop-blur-sm">
                <BackButton onBack={requestBack} />
            </div>

            <div className="px-4">
                <h1 className="heading-5 text-text-primary">Mis rutinas</h1>
                <p className="caption-5 text-text-muted">
                    Guardá hasta 3 rutinas y elegí cuál entrenás. El progreso de un ejercicio se comparte entre todas.
                </p>
            </div>

            <DeckBar flow={decks} editing={editor.slot} onSelect={requestSlot} />

            {dayIssue("days") && <Alert>{dayIssue("days")?.message}</Alert>}
            {editor.saveError && <Alert>{editor.saveError}</Alert>}

            <div className="flex gap-2 overflow-x-auto px-4 pb-1">
                {draft.map((day) => (
                    <button
                        key={day.id}
                        type="button"
                        aria-pressed={day.id === activeDay?.id}
                        onClick={() => actions.selectDay(day.id)}
                        className={`pressable button-sm flex min-h-12 shrink-0 items-center gap-2 rounded-xl border px-3 py-2 ${
                            day.id === activeDay?.id
                                ? "border-accent bg-accent text-text-primary"
                                : "border-surface-border bg-surface-raised text-text-secondary hover:bg-surface-strong"
                        }`}
                    >
                        {weekdayLabel(day.dayName)}
                        <span className="caption-4 opacity-70">({day.exercises.length})</span>
                    </button>
                ))}
                <button
                    type="button"
                    onClick={() => setSheet("add-day")}
                    disabled={editor.freeWeekdays.length === 0}
                    className="btn-dashed button-sm shrink-0"
                    aria-label="Agregar día"
                >
                    <Plus size={16} weight="bold" /> Día
                </button>
            </div>

            {!activeDay ? (
                <EmptyRoutine onAddDay={() => setSheet("add-day")} />
            ) : (
                <div className="flex flex-col gap-3 px-4">
                    {activeDay.exercises.length === 0 && (
                        <div className="rounded-xl border border-surface-border bg-surface-raised px-4 py-6 text-center">
                            <h2 className="title-3 text-text-primary">Sin ejercicios</h2>
                            <p className={`body-6 mt-1 ${dayIssue("exercises") ? "text-danger-text" : "text-text-secondary"}`} role={dayIssue("exercises") ? "alert" : undefined}>
                                {dayIssue("exercises")?.message ?? "Agrega el primer ejercicio de este día."}
                            </p>
                        </div>
                    )}

                    {activeDay.exercises.map((exercise, index) => (
                        <ExerciseEditorCard
                            key={exercise.id}
                            exercise={exercise}
                            isFirst={index === 0}
                            isLast={index === activeDay.exercises.length - 1}
                            issues={issues.filter((i) => i.dayId === activeDay.id && i.exerciseId === exercise.id)}
                            onChange={(patch) => actions.updateExercise(activeDay.id, exercise.id, patch)}
                            onMove={(direction) => actions.moveExercise(activeDay.id, exercise.id, direction)}
                            onRemove={() => actions.removeExercise(activeDay.id, exercise.id)}
                            onSetPerSet={(perSet) => actions.setPerSet(activeDay.id, exercise.id, perSet)}
                            onChangeRow={(i, patch) => actions.updateSetRow(activeDay.id, exercise.id, i, patch)}
                            onAddRow={() => actions.addSetRow(activeDay.id, exercise.id)}
                            onRemoveRow={(i) => actions.removeSetRow(activeDay.id, exercise.id, i)}
                        />
                    ))}

                    <button type="button" onClick={() => setSheet("add-exercise")} className="btn-dashed button-md">
                        <Plus size={20} weight="bold" /> Agregar ejercicio
                    </button>

                    <div className="mt-4 flex flex-col gap-2">
                        <button
                            type="button"
                            onClick={() => setSheet("delete-day")}
                            disabled={isDayInProgress}
                            className="btn-secondary button-md text-danger-text"
                        >
                            <Trash size={20} weight="bold" /> Eliminar {weekdayLabel(activeDay.dayName)}
                        </button>
                        {isDayInProgress && (
                            <p className="caption-5 text-text-muted">
                                Hay un entrenamiento en curso en este día. Termínalo para poder eliminarlo.
                            </p>
                        )}
                    </div>
                </div>
            )}

            <div className="fixed inset-x-0 bottom-0 z-30 flex flex-col gap-2 bg-surface-base/95 p-4 pb-[max(1rem,env(safe-area-inset-bottom))] backdrop-blur-sm">
                {!editor.online && editor.isDirty && <OfflineNotice />}
                <button
                    type="button"
                    onClick={actions.save}
                    disabled={!editor.isDirty || editor.isSaving || !editor.online}
                    aria-busy={editor.isSaving}
                    className="btn-primary w-full button-md"
                >
                    {editor.isSaving ? "Guardando…" : "Guardar cambios"}
                </button>
            </div>

            <RoutineEditorSheets
                sheet={sheet}
                editor={editor}
                onClose={() => setSheet(null)}
                onDiscard={() => {
                    setSheet(null);
                    if (nextSlot === null) return goBack();
                    actions.selectSlot(nextSlot);
                    setNextSlot(null);
                }}
                onKeepEditing={() => {
                    setSheet(null);
                    setNextSlot(null);
                }}
            />
        </div>
    );
}
