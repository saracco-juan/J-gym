"use client";

/**
 * SharedRoutineSheet: another player's active routine (days, exercises, sets
 * and reps; never their weights) and copying it into one of my saved
 * routines. Online only.
 */

import { useEffect, useState } from "react";
import Link from "next/link";
import type { SharedRoutine } from "@/core/mappers";
import { normalizeDeckName, weekdayLabel, type DeckSummary, type RoutineSlot } from "@/core/routine";
import { formatPlanReps } from "@/core/session";
import { fetchSharedRoutine, type SharedRoutineResult } from "@/infrastructure/leaderboard/sharedRoutine";
import { useDecks } from "@/presentation/components/routine/useDecks";
import OfflineNotice from "@/presentation/components/sync/OfflineNotice";
import BottomSheet from "@/presentation/components/ui/BottomSheet";

function slotCaption(deck: DeckSummary): string {
    if (deck.empty) return "Vacía";
    const days = `${deck.dayCount} ${deck.dayCount === 1 ? "día" : "días"}`;
    return deck.active ? `Tu rutina activa · se reemplaza (${days})` : `Se reemplaza (${days})`;
}

function RoutineDays({ routine }: { routine: SharedRoutine }) {
    return (
        <ul className="flex flex-col gap-3">
            {routine.days.map((day) => (
                <li key={day.id} className="overflow-hidden rounded-xl border border-surface-border bg-surface-raised">
                    <h3 className="body-4 bg-surface-overlay px-3 py-2 text-text-primary">{weekdayLabel(day.dayName)}</h3>
                    <ul className="flex flex-col gap-1 p-3">
                        {day.exercises.map((ex, i) => (
                            <li key={`${ex.exercise.id}-${i}`} className="flex justify-between gap-3">
                                <span className="body-6 min-w-0 text-text-primary">{ex.exercise.name}</span>
                                <span className="caption-5 shrink-0 font-mono text-text-muted">
                                    {ex.sets.length > 0 ? formatPlanReps(ex.sets) : "Sin series"}
                                </span>
                            </li>
                        ))}
                    </ul>
                </li>
            ))}
        </ul>
    );
}

export default function SharedRoutineSheet({
    userId,
    displayName,
    onClose,
}: {
    userId: string;
    displayName: string;
    onClose: () => void;
}) {
    const [result, setResult] = useState<SharedRoutineResult | null>(null);
    const [picking, setPicking] = useState(false);
    const [target, setTarget] = useState<RoutineSlot | null>(null);
    const [copiedTo, setCopiedTo] = useState<string | null>(null);
    const decks = useDecks();

    useEffect(() => {
        let cancelled = false;
        void fetchSharedRoutine(userId).then((r) => {
            if (!cancelled) setResult(r);
        });
        return () => {
            cancelled = true;
        };
    }, [userId]);

    const routine = result?.kind === "ok" ? result.routine : null;
    const copy = async () => {
        if (!routine || target === null) return;
        const name = normalizeDeckName(`Rutina de ${displayName}`);
        if (await decks.copy(target, routine.days, name)) {
            // The copy takes the name "Rutina de …" (see copyIntoDeck).
            setCopiedTo(name);
            setPicking(false);
        }
    };

    return (
        <BottomSheet title={`Rutina de ${displayName}`} onClose={onClose}>
            <div className="flex flex-col gap-4 pb-2">
                {result === null && <p className="body-6 text-text-secondary">Cargando…</p>}
                {result?.kind === "offline" && <OfflineNotice text="Necesitás conexión para ver esta rutina." />}
                {result?.kind === "empty" && (
                    <p className="body-6 text-text-secondary">Todavía no tiene una rutina para mostrar.</p>
                )}
                {result?.kind === "error" && (
                    <p role="alert" className="body-6 text-danger-text">
                        No se pudo cargar la rutina ({result.message}).
                    </p>
                )}

                {routine && !picking && (
                    <>
                        <p className="caption-5 text-text-muted">
                            {routine.name} · Se copian los ejercicios, las series y las repeticiones. El peso lo cargás vos.
                        </p>
                        <RoutineDays routine={routine} />
                        {copiedTo ? (
                            <div role="status" className="flex flex-col gap-2 rounded-xl border border-accent-border bg-accent-soft p-3">
                                <p className="body-6 text-accent-text">Copiada en &ldquo;{copiedTo}&rdquo;.</p>
                                <Link href="/routine" className="btn-secondary button-sm self-start">
                                    Ver mis rutinas
                                </Link>
                            </div>
                        ) : (
                            <button type="button" onClick={() => setPicking(true)} className="btn-primary button-md">
                                Copiar a mis rutinas
                            </button>
                        )}
                    </>
                )}

                {routine && picking && decks.decks && (
                    <>
                        <p className="body-6 text-text-secondary">¿En cuál de tus rutinas la guardás?</p>
                        <div role="radiogroup" aria-label="Rutina de destino" className="flex flex-col gap-2">
                            {decks.decks.map((deck) => (
                                <button
                                    key={deck.slot}
                                    type="button"
                                    role="radio"
                                    aria-checked={target === deck.slot}
                                    onClick={() => setTarget(deck.slot)}
                                    className={`pressable flex flex-col items-start gap-1 rounded-xl border px-3 py-2 text-left ${
                                        target === deck.slot ? "border-accent bg-accent-soft" : "border-surface-border bg-surface-raised"
                                    }`}
                                >
                                    <span className="body-5 text-text-primary">{deck.name}</span>
                                    <span className={`caption-5 ${deck.empty ? "text-text-muted" : "text-warning-text"}`}>
                                        {slotCaption(deck)}
                                    </span>
                                </button>
                            ))}
                        </div>
                        {!decks.online && <OfflineNotice />}
                        {decks.error && (
                            <p role="alert" className="caption-5 text-danger-text">
                                {decks.error}
                            </p>
                        )}
                        <button
                            type="button"
                            onClick={() => void copy()}
                            disabled={target === null || decks.busy || !decks.online}
                            aria-busy={decks.busy}
                            className="btn-primary button-md"
                        >
                            {decks.busy ? "Copiando…" : "Copiar"}
                        </button>
                        <button type="button" onClick={() => setPicking(false)} className="btn-secondary button-md">
                            Volver
                        </button>
                    </>
                )}
            </div>
        </BottomSheet>
    );
}
