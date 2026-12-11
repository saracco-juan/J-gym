"use client";

/**
 * MealsCard: dashboard entry to the meals screen. Shows today's calories when
 * they can be read (online, email account); otherwise just the invitation.
 * Reading never blocks or breaks the dashboard: any failure is ignored here.
 */

import { useEffect, useState } from "react";
import Link from "next/link";
import { CaretRight, ForkKnife } from "@phosphor-icons/react";
import { dailyTotals } from "@/core/meals";
import { quotaDayKey } from "@/core/nutrition";
import { getMealEntries } from "@/infrastructure/meals/mealsRuntime";
import { useAuthStore } from "@/presentation/stores/useAuthStore";

export default function MealsCard() {
    const user = useAuthStore((s) => s.user);
    const userId = user && !user.isAnonymous ? user.id : null;
    const [kcal, setKcal] = useState<number | null>(null);

    useEffect(() => {
        if (!userId || !navigator.onLine) return;
        let cancelled = false;
        getMealEntries(userId)
            .listDay(quotaDayKey(new Date()))
            .then((meals) => {
                if (!cancelled) setKcal(dailyTotals(meals).kcal);
            })
            .catch(() => undefined);
        return () => {
            cancelled = true;
        };
    }, [userId]);

    return (
        <Link
            href="/meals"
            className="pressable mx-4 flex min-h-12 items-center gap-3 rounded-xl border border-surface-border bg-surface-raised px-4 py-3 hover:bg-surface-strong"
        >
            <ForkKnife size={24} weight="bold" aria-hidden="true" className="shrink-0 text-accent-text" />
            <span className="flex min-w-0 flex-1 flex-col">
                <span className="body-4 text-text-primary">Comidas</span>
                <span className="caption-5 text-text-secondary">
                    {kcal === null ? "Registrá lo que comés" : `Hoy: ${kcal} kcal`}
                </span>
            </span>
            <CaretRight size={16} weight="bold" aria-hidden="true" className="shrink-0 text-text-muted" />
        </Link>
    );
}
