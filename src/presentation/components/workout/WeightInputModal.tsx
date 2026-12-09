"use client";

/**
 * WeightInputModal — Modal/bottom-sheet para entrada manual de peso.
 *
 * Se muestra cuando isWeightModalOpen es true en el store.
 * Itera sobre pendingWeightUpdates y pide el nuevo peso para cada ejercicio:
 * uno solo si todas las series tenían el mismo peso, uno por serie si el
 * plan variaba por serie (pirámide).
 *
 * REGLA: Los inputs empiezan VACÍOS — nunca se sugiere un peso automáticamente.
 */

import { useWorkoutStore } from "@/presentation/stores/useWorkoutStore";
import { weightPrompt } from "@/core/session";
import { TrendUp } from "@phosphor-icons/react";
import WeightPromptField from "./WeightPromptField";

export default function WeightInputModal() {
    const session = useWorkoutStore((s) => s.session);
    const evaluation = useWorkoutStore((s) => s.evaluation);
    const pendingWeightUpdates = useWorkoutStore((s) => s.pendingWeightUpdates);
    const isWeightModalOpen = useWorkoutStore((s) => s.isWeightModalOpen);
    const confirmNewWeight = useWorkoutStore((s) => s.confirmNewWeight);

    if (!isWeightModalOpen || pendingWeightUpdates.length === 0) return null;

    const pending = pendingWeightUpdates.flatMap((key) => {
        const suggestion = evaluation?.suggestions[key];
        if (!suggestion) return [];
        const name = session?.exercises.find((e) => e.key === key)?.name ?? "Ejercicio";
        return [{ key, name, ...weightPrompt(suggestion) }];
    });

    return (
        <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center">
            {/* Overlay */}
            <div className="absolute inset-0 bg-surface-base/80 backdrop-blur-sm" />

            {/* Bottom sheet / modal */}
            <div
                role="dialog"
                aria-modal="true"
                aria-labelledby="weight-modal-title"
                className="relative mx-4 mb-4 flex max-h-[90dvh] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-surface-border bg-surface-raised sm:mb-0"
            >
                {/* Header */}
                <div className="px-4 pb-3 pt-4">
                    <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-surface-border sm:hidden" />
                    <h2 id="weight-modal-title" className="heading-6 flex items-center gap-2 text-text-primary">
                        <TrendUp size={24} weight="bold" className="text-accent-text" /> Subí el peso
                    </h2>
                    <p className="body-6 mt-1 text-text-secondary">
                        Superaste el esquema en estos ejercicios. Ingresá el nuevo peso
                        para la próxima sesión.
                    </p>
                </div>

                {/* Ejercicios pendientes */}
                <div className="flex flex-col gap-5 overflow-y-auto px-4 pb-4">
                    {pending.map(({ key, name, perSet, setNumbers }) => (
                        <WeightPromptField
                            key={key}
                            exerciseKey={key}
                            name={name}
                            perSet={perSet}
                            setNumbers={setNumbers}
                            onConfirm={(weights) => confirmNewWeight(key, weights)}
                        />
                    ))}
                </div>
            </div>
        </div>
    );
}
