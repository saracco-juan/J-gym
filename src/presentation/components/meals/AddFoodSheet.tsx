"use client";

/**
 * Adds a food to the meal under review: search the nutrition table and give
 * grams, or type a food that is not in it with its kcal per 100 g.
 */

import { useMemo, useState } from "react";
import { MagnifyingGlass } from "@phosphor-icons/react";
import { addFreeFood, addTableFood, type AddFoodError, type ReviewLine } from "@/core/meals";
import { normalizeName, NUTRITION_TABLE } from "@/core/nutrition";
import BottomSheet from "@/presentation/components/ui/BottomSheet";

const ERRORS: Readonly<Record<AddFoodError, string>> = {
    "invalid-grams": "Ingresá un peso mayor a 0.",
    "too-much-grams": "Hasta 3000 g por alimento.",
    "unknown-food": "Elegí un alimento de la lista.",
    "empty-name": "Escribí el nombre del alimento.",
    "invalid-kcal": "Ingresá las kcal por 100 g (entre 0 y 900).",
};

const MAX_RESULTS = 30;
const toNumber = (text: string): number => Number(text.trim().replace(",", "."));

interface AddFoodSheetProps {
    lines: readonly ReviewLine[];
    onAdd: (lines: ReviewLine[]) => void;
    onClose: () => void;
}

export default function AddFoodSheet({ lines, onAdd, onClose }: AddFoodSheetProps) {
    const [mode, setMode] = useState<"table" | "free">("table");
    const [query, setQuery] = useState("");
    const [picked, setPicked] = useState<string | null>(null);
    const [name, setName] = useState("");
    const [kcal, setKcal] = useState("");
    const [grams, setGrams] = useState("");
    const [error, setError] = useState<AddFoodError | null>(null);

    const results = useMemo(() => {
        const key = normalizeName(query);
        const all = key === "" ? NUTRITION_TABLE : NUTRITION_TABLE.filter((entry) => normalizeName(entry.name).includes(key));
        return all.slice(0, MAX_RESULTS);
    }, [query]);

    const submit = () => {
        const newId = () => crypto.randomUUID();
        const result =
            mode === "table"
                ? addTableFood(lines, picked ?? "", toNumber(grams), NUTRITION_TABLE, newId)
                : addFreeFood(lines, name, toNumber(grams), toNumber(kcal), newId);
        if (!result.ok) {
            setError(result.error);
            return;
        }
        onAdd(result.lines);
        onClose();
    };

    const tab = (value: "table" | "free", label: string) => (
        <button
            type="button"
            role="tab"
            aria-selected={mode === value}
            onClick={() => {
                setMode(value);
                setError(null);
            }}
            className={`pressable body-5 h-12 flex-1 rounded-xl border px-3 ${
                mode === value
                    ? "border-accent-hover bg-accent-soft text-accent-text"
                    : "border-surface-border text-text-secondary hover:bg-surface-strong"
            }`}
        >
            {label}
        </button>
    );

    return (
        <BottomSheet title="Agregar alimento" onClose={onClose} tall>
            <div role="tablist" aria-label="Tipo de alimento" className="flex gap-2">
                {tab("table", "De la tabla")}
                {tab("free", "Otro alimento")}
            </div>

            {mode === "table" ? (
                <div className="mt-3 flex min-h-0 flex-1 flex-col gap-3">
                    <div className="relative">
                        <MagnifyingGlass size={20} weight="bold" aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-text-muted" />
                        <input
                            type="search"
                            value={query}
                            onChange={(e) => setQuery(e.target.value)}
                            placeholder="Buscar alimento"
                            aria-label="Buscar alimento"
                            autoComplete="off"
                            className="field-with-icon"
                        />
                    </div>
                    <ul className="flex flex-col gap-2" aria-label="Alimentos">
                        {results.map((entry) => (
                            <li key={entry.name}>
                                <button
                                    type="button"
                                    aria-pressed={picked === entry.name}
                                    onClick={() => setPicked(entry.name)}
                                    className={`pressable flex min-h-12 w-full items-center justify-between gap-2 rounded-xl border px-4 py-2 text-left ${
                                        picked === entry.name
                                            ? "border-accent-hover bg-accent-soft"
                                            : "border-surface-border bg-surface-overlay hover:bg-surface-strong"
                                    }`}
                                >
                                    <span className="body-5 text-text-primary">{entry.name}</span>
                                    <span className="caption-5 shrink-0 font-mono text-text-muted">{Math.round(entry.kcal)} kcal/100 g</span>
                                </button>
                            </li>
                        ))}
                    </ul>
                    {results.length === 0 && (
                        <p className="body-6 py-4 text-center text-text-secondary">
                            No encontramos ese alimento. Probá en &ldquo;Otro alimento&rdquo;.
                        </p>
                    )}
                </div>
            ) : (
                <div className="mt-3 flex flex-col gap-3">
                    <label htmlFor="free-name" className="body-5 text-text-primary">Nombre</label>
                    <input id="free-name" type="text" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} autoComplete="off" className="field" />
                    <label htmlFor="free-kcal" className="body-5 text-text-primary">Kcal cada 100 g</label>
                    <input id="free-kcal" type="text" inputMode="decimal" value={kcal} onChange={(e) => setKcal(e.target.value)} autoComplete="off" className="field no-spin font-mono" />
                    <p className="caption-5 text-text-muted">Va a figurar como cargado por vos. Los macros de este alimento no se cuentan.</p>
                </div>
            )}

            <div className="mt-3 flex flex-col gap-2">
                <label htmlFor="add-grams" className="body-5 text-text-primary">Gramos</label>
                <input id="add-grams" type="text" inputMode="decimal" value={grams} onChange={(e) => setGrams(e.target.value)} autoComplete="off" className="field no-spin font-mono" />
                {error && <p role="alert" className="body-6 text-danger-text">{ERRORS[error]}</p>}
                <button type="button" onClick={submit} className="btn-primary button-md">
                    Agregar
                </button>
            </div>
        </BottomSheet>
    );
}
