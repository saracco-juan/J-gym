"use client";

/**
 * Review of a meal before saving: dish name, ingredients with editable grams,
 * live totals and "Guardar". Used for photo results and for manual entry (which
 * starts empty). The entry id is created once, so saving again after a
 * timeout never duplicates the meal.
 */

import { useMemo, useState } from "react";
import { Plus } from "@phosphor-icons/react";
import {
    buildMealEntry,
    MAX_MEAL_NAME_LENGTH,
    removeLine,
    setLineGrams,
    summarizeLines,
    validateMeal,
    type ReviewLine,
} from "@/core/meals";
import type { MealEntry, MealSource } from "@/core/mappers";
import { NUTRITION_TABLE } from "@/core/nutrition";
import OfflineNotice from "@/presentation/components/sync/OfflineNotice";
import AddFoodSheet from "./AddFoodSheet";
import ReviewLineRow from "./ReviewLineRow";

export interface ReviewStart {
    source: MealSource;
    name: string;
    lines: ReviewLine[];
    /** Why the editor opened (e.g. the analysis failed). */
    notice?: string;
}

interface ReviewEditorProps {
    start: ReviewStart;
    online: boolean;
    /** Resolves to an error message, or null when saved. */
    onSave: (entry: MealEntry) => Promise<string | null>;
}

const MACROS_NOTE = "Los alimentos sin datos no suman kcal ni macros.";

export default function ReviewEditor({ start, online, onSave }: ReviewEditorProps) {
    const [entryId] = useState(() => crypto.randomUUID());
    const [name, setName] = useState(start.name);
    const [lines, setLines] = useState<ReviewLine[]>(start.lines);
    const [adding, setAdding] = useState(false);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const summary = useMemo(() => summarizeLines(lines, NUTRITION_TABLE), [lines]);
    const problem = validateMeal(lines);
    const hasNoData = lines.some((l) => !l.ingredient.matched && l.ingredient.modelKcalPer100g === undefined);

    const save = async () => {
        const built = buildMealEntry({ id: entryId, name, lines, source: start.source, table: NUTRITION_TABLE, now: new Date() });
        if (!built.ok) return;
        setSaving(true);
        setError(null);
        const message = await onSave(built.entry);
        // On success the screen leaves this editor; only a failure stays here.
        if (message) {
            setError(message);
            setSaving(false);
        }
    };

    return (
        <div className="flex flex-col gap-4">
            {start.notice && (
                <p role="status" className="body-6 rounded-xl border border-surface-border bg-surface-raised px-4 py-3 text-text-secondary">
                    {start.notice}
                </p>
            )}

            <div className="flex flex-col gap-2">
                <label htmlFor="meal-name" className="body-5 text-text-primary">Nombre de la comida</label>
                <input
                    id="meal-name"
                    type="text"
                    value={name}
                    maxLength={MAX_MEAL_NAME_LENGTH}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Ej: Milanesa con puré"
                    autoComplete="off"
                    disabled={saving}
                    className="field"
                />
            </div>

            <section aria-label="Ingredientes" className="flex flex-col gap-2">
                <h2 className="title-3 text-text-primary">Ingredientes</h2>
                {lines.length === 0 ? (
                    <p className="body-6 rounded-xl border border-dashed border-surface-border px-4 py-6 text-center text-text-secondary">
                        Todavía no agregaste alimentos.
                    </p>
                ) : (
                    <ul className="flex flex-col gap-2">
                        {lines.map((line, index) => (
                            <ReviewLineRow
                                key={line.id}
                                line={line}
                                nutrition={summary.lines[index]}
                                onGrams={(id, grams) => setLines((current) => setLineGrams(current, id, grams))}
                                onRemove={(id) => setLines((current) => removeLine(current, id))}
                            />
                        ))}
                    </ul>
                )}
                <button type="button" onClick={() => setAdding(true)} disabled={saving} className="btn-dashed button-md">
                    <Plus size={20} weight="bold" aria-hidden="true" /> Agregar alimento
                </button>
            </section>

            <section aria-label="Total de la comida" className="flex flex-col gap-1 rounded-2xl border border-surface-border bg-surface-raised p-4">
                <p className="heading-5 font-mono text-text-primary">
                    {summary.totals.kcal} <span className="body-5 font-sans text-text-secondary">kcal</span>
                </p>
                <p className="caption-5 font-mono text-text-secondary">
                    P {summary.totals.protein} g · C {summary.totals.carbs} g · G {summary.totals.fat} g
                </p>
                {hasNoData && <p className="caption-5 text-warning-text">{MACROS_NOTE}</p>}
            </section>

            {!online && <OfflineNotice text="Necesitás conexión" />}
            {error && (
                <p role="alert" className="body-6 text-danger-text">
                    {error}
                </p>
            )}
            {problem === "no-lines" && lines.length === 0 && (
                <p className="caption-5 text-text-muted">Agregá al menos un alimento para guardar.</p>
            )}

            <button
                type="button"
                onClick={() => void save()}
                disabled={problem !== null || !online || saving}
                aria-busy={saving}
                className="btn-primary w-full button-md"
            >
                {saving ? "Guardando…" : "Guardar"}
            </button>

            {adding && <AddFoodSheet lines={lines} onAdd={setLines} onClose={() => setAdding(false)} />}
        </div>
    );
}
