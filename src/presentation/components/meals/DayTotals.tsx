/** Today's total: kcal large, macros below. Presentational. */

import type { DailyTotals } from "@/core/meals";

const MACROS: readonly { key: "protein" | "carbs" | "fat"; label: string }[] = [
    { key: "protein", label: "Proteínas" },
    { key: "carbs", label: "Carbohidratos" },
    { key: "fat", label: "Grasas" },
];

export default function DayTotals({ totals, count }: { totals: DailyTotals; count: number }) {
    return (
        <section aria-label="Total de hoy" className="flex flex-col gap-4 rounded-2xl border border-surface-border bg-surface-raised p-4">
            <div className="flex items-end justify-between gap-3">
                <div>
                    <p className="caption-4 text-text-muted">Hoy</p>
                    <p className="heading-3 font-mono text-text-primary">
                        {totals.kcal} <span className="body-5 font-sans text-text-secondary">kcal</span>
                    </p>
                </div>
                <p className="caption-5 text-text-muted">
                    {count === 0 ? "Sin comidas" : count === 1 ? "1 comida" : `${count} comidas`}
                </p>
            </div>
            <dl className="grid grid-cols-3 gap-3">
                {MACROS.map(({ key, label }) => (
                    <div key={key} className="rounded-lg border border-surface-border bg-surface-overlay px-2 py-2">
                        <dt className="caption-5 text-text-muted">{label}</dt>
                        <dd className="body-4 font-mono text-text-primary">{totals[key]} g</dd>
                    </div>
                ))}
            </dl>
        </section>
    );
}
