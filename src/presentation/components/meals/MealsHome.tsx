"use client";

/** Main state of the meals screen: today's total and meals, and the ways to add one. */

import { Camera, ClockCounterClockwise, PencilSimple } from "@phosphor-icons/react";
import { dailyTotals } from "@/core/meals";
import type { MealEntry } from "@/core/mappers";
import { DAILY_ANALYSIS_LIMIT } from "@/core/nutrition";
import OfflineNotice from "@/presentation/components/sync/OfflineNotice";
import { DAILY_LIMIT_MESSAGE } from "./analyzeMessages";
import DayTotals from "./DayTotals";
import MealList from "./MealList";

interface MealsHomeProps {
    today: readonly MealEntry[];
    remaining: number | null;
    online: boolean;
    onAnalyze: () => void;
    onReuse: () => void;
    onManual: () => void;
    onDelete: (id: string) => Promise<string | null>;
}

function remainingText(remaining: number | null): string | null {
    if (remaining === null) return null;
    if (remaining === 0) return `Ya usaste los ${DAILY_ANALYSIS_LIMIT} análisis de hoy`;
    return remaining === 1 ? "Te queda 1 análisis hoy" : `Te quedan ${remaining} análisis hoy`;
}

export default function MealsHome({ today, remaining, online, onAnalyze, onReuse, onManual, onDelete }: MealsHomeProps) {
    const noneLeft = remaining === 0;
    const counter = remainingText(remaining);
    return (
        <div className="flex flex-col gap-4">
            <DayTotals totals={dailyTotals(today)} count={today.length} />

            <section aria-label="Agregar una comida" className="flex flex-col gap-2">
                <button type="button" onClick={onAnalyze} disabled={!online || noneLeft} className="btn-primary w-full button-md">
                    <Camera size={20} weight="bold" aria-hidden="true" />
                    Analizar una foto
                </button>
                {counter && <p className="caption-5 text-text-muted">{counter}</p>}
                {noneLeft && <p className="body-6 text-text-secondary">{DAILY_LIMIT_MESSAGE}</p>}
                <div className="grid grid-cols-2 gap-2">
                    <button type="button" onClick={onReuse} disabled={!online} className="btn-secondary button-sm">
                        <ClockCounterClockwise size={20} weight="bold" aria-hidden="true" />
                        Repetir una comida
                    </button>
                    <button type="button" onClick={onManual} disabled={!online} className="btn-secondary button-sm">
                        <PencilSimple size={20} weight="bold" aria-hidden="true" />
                        Cargar a mano
                    </button>
                </div>
                {!online && <OfflineNotice text="Necesitás conexión" />}
            </section>

            <section aria-label="Comidas de hoy" className="flex flex-col gap-2">
                <h2 className="title-3 text-text-primary">Comidas de hoy</h2>
                <MealList meals={today} online={online} onDelete={onDelete} />
            </section>
        </div>
    );
}
