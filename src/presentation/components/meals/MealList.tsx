"use client";

/** Today's meals with a delete action that asks first. */

import { useState } from "react";
import { ForkKnife, Trash } from "@phosphor-icons/react";
import type { MealEntry, MealSource } from "@/core/mappers";
import ConfirmSheet from "@/presentation/components/ui/ConfirmSheet";

const SOURCE_LABEL: Readonly<Record<MealSource, string>> = {
    photo: "Foto",
    manual: "A mano",
    reused: "Repetida",
};

interface MealListProps {
    meals: readonly MealEntry[];
    online: boolean;
    /** Resolves to an error message, or null when it worked. */
    onDelete: (id: string) => Promise<string | null>;
}

export default function MealList({ meals, online, onDelete }: MealListProps) {
    const [pending, setPending] = useState<MealEntry | null>(null);
    const [error, setError] = useState<string | null>(null);

    if (meals.length === 0) {
        return (
            <div className="flex flex-col items-center gap-3 py-8 text-center">
                <div className="flex size-16 items-center justify-center rounded-xl border border-surface-border bg-surface-raised">
                    <ForkKnife size={32} weight="bold" aria-hidden="true" className="text-text-muted" />
                </div>
                <h2 className="title-2 text-text-primary">Todavía no cargaste nada hoy</h2>
                <p className="body-6 max-w-xs text-text-secondary">
                    Sacale una foto a tu plato, repetí una comida anterior o cargala a mano.
                </p>
            </div>
        );
    }

    const confirm = async () => {
        if (!pending) return;
        const message = await onDelete(pending.id);
        setError(message);
        setPending(null);
    };

    return (
        <>
            <ul className="flex flex-col gap-2">
                {meals.map((meal) => (
                    <li
                        key={meal.id}
                        className="flex items-center gap-3 rounded-xl border border-surface-border bg-surface-raised py-2 pl-4 pr-2"
                    >
                        <div className="min-w-0 flex-1">
                            <p className="body-4 truncate text-text-primary">{meal.name}</p>
                            <p className="caption-5 text-text-muted">
                                <span className="font-mono">{meal.kcal} kcal</span> · {SOURCE_LABEL[meal.source]}
                            </p>
                        </div>
                        <button
                            type="button"
                            onClick={() => setPending(meal)}
                            disabled={!online}
                            className="btn-icon"
                            aria-label={`Eliminar ${meal.name}`}
                        >
                            <Trash size={20} weight="bold" aria-hidden="true" />
                        </button>
                    </li>
                ))}
            </ul>
            {error && (
                <p role="alert" className="body-6 mt-2 text-danger-text">
                    {error}
                </p>
            )}
            {pending && (
                <ConfirmSheet
                    title="Eliminar comida"
                    message={`Se va a eliminar "${pending.name}" de hoy (${pending.kcal} kcal).`}
                    confirmLabel="Eliminar"
                    cancelLabel="Cancelar"
                    destructive
                    onConfirm={() => void confirm()}
                    onCancel={() => setPending(null)}
                />
            )}
        </>
    );
}
