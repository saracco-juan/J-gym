"use client";

/** Step 4 of the onboarding: the weekly plan to confirm before saving. */

import type { DayExercises } from "./ExerciseSetup";
import OfflineNotice from "@/presentation/components/sync/OfflineNotice";

const DAY_LABELS: Record<string, string> = {
    lunes: "Lunes", martes: "Martes", miércoles: "Miércoles",
    jueves: "Jueves", viernes: "Viernes", sábado: "Sábado", domingo: "Domingo",
};

export default function SummaryView({ dayExercises, saveError, offline }: {
    dayExercises: DayExercises[];
    saveError: string | null;
    offline: boolean;
}) {
    return (
        <div className="flex flex-col gap-4">
            <div>
                <h2 className="heading-6 text-text-primary">Confirmar rutina</h2>
                <p className="body-6 mt-1 text-text-muted">Revisá tu plan semanal antes de guardar.</p>
            </div>
            {dayExercises.map((day) => (
                <div key={day.dayName} className="overflow-hidden rounded-xl border border-surface-border bg-surface-raised">
                    <div className="bg-surface-overlay px-4 py-2">
                        <span className="body-4 text-text-primary">
                            {day.dayLabel ?? DAY_LABELS[day.dayName] ?? day.dayName}
                        </span>
                        <span className="caption-5 ml-2 text-text-muted">
                            {DAY_LABELS[day.dayName] ?? ""}
                        </span>
                    </div>
                    <div className="flex flex-col gap-2 p-3">
                        {day.exercises.map((ex) => (
                            <div key={ex.id} className="flex items-center justify-between gap-3">
                                <span className="body-6 min-w-0 text-text-primary">{ex.name}</span>
                                <span className="caption-5 shrink-0 font-mono text-text-muted">
                                    {ex.targetSets}×{ex.targetReps}
                                    {ex.initialWeight > 0 ? ` · ${ex.initialWeight}kg` : ""}
                                </span>
                            </div>
                        ))}
                    </div>
                </div>
            ))}
            {offline && <OfflineNotice text="Necesitás conexión para guardar tu rutina." />}
            {saveError && (
                <div role="alert" className="rounded-xl border border-danger-border bg-danger-soft px-4 py-3">
                    <p className="body-6 text-danger-text">{saveError}</p>
                </div>
            )}
        </div>
    );
}
