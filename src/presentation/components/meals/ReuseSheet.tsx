"use client";

/** Recent meals to repeat. Choosing one saves a copy for today: no AI call, no limit used. */

import { useState } from "react";
import { ClockCounterClockwise } from "@phosphor-icons/react";
import type { MealEntry } from "@/core/mappers";
import BottomSheet from "@/presentation/components/ui/BottomSheet";

interface ReuseSheetProps {
    meals: readonly MealEntry[];
    online: boolean;
    /** Resolves to an error message, or null when saved. */
    onReuse: (meal: MealEntry) => Promise<string | null>;
    onClose: () => void;
}

export default function ReuseSheet({ meals, online, onReuse, onClose }: ReuseSheetProps) {
    const [busyId, setBusyId] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);

    const choose = async (meal: MealEntry) => {
        setBusyId(meal.id);
        setError(null);
        const message = await onReuse(meal);
        if (message) {
            setError(message);
            setBusyId(null);
            return;
        }
        onClose();
    };

    return (
        <BottomSheet title="Repetir una comida" onClose={onClose} tall>
            {meals.length === 0 ? (
                <div className="flex flex-col items-center gap-3 py-8 text-center">
                    <div className="flex size-16 items-center justify-center rounded-xl border border-surface-border bg-surface-overlay">
                        <ClockCounterClockwise size={32} weight="bold" aria-hidden="true" className="text-text-muted" />
                    </div>
                    <h3 className="title-3 text-text-primary">Todavía no hay comidas para repetir</h3>
                    <p className="body-6 max-w-xs text-text-secondary">Las comidas que guardes en los últimos 30 días aparecen acá.</p>
                </div>
            ) : (
                <>
                    <p className="caption-5 mb-2 text-text-muted">Se guarda una copia para hoy. No usa un análisis.</p>
                    <ul className="flex flex-col gap-2">
                        {meals.map((meal) => (
                            <li key={meal.id}>
                                <button
                                    type="button"
                                    onClick={() => void choose(meal)}
                                    disabled={!online || busyId !== null}
                                    aria-busy={busyId === meal.id}
                                    className="pressable flex min-h-12 w-full flex-col items-start justify-center rounded-xl border border-surface-border bg-surface-overlay px-4 py-2 text-left hover:enabled:bg-surface-strong"
                                >
                                    <span className="body-4 text-text-primary">{meal.name}</span>
                                    <span className="caption-5 font-mono text-text-muted">
                                        {busyId === meal.id ? "Guardando…" : `${meal.kcal} kcal`}
                                    </span>
                                </button>
                            </li>
                        ))}
                    </ul>
                </>
            )}
            {error && (
                <p role="alert" className="body-6 mt-3 text-danger-text">
                    {error}
                </p>
            )}
            {!online && <p className="caption-5 mt-3 text-text-muted">Necesitás conexión</p>}
        </BottomSheet>
    );
}
