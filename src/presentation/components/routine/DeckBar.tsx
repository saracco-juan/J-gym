"use client";

/**
 * DeckBar — the saved routines (up to three, one active), like card decks:
 * pick which one to edit, make it the active one, rename or empty it.
 */

import { useState } from "react";
import { Check } from "@phosphor-icons/react";
import { DECK_NAME_MAX_LENGTH, type DeckSummary, type RoutineSlot } from "@/core/routine";
import OfflineNotice from "@/presentation/components/sync/OfflineNotice";
import BottomSheet from "@/presentation/components/ui/BottomSheet";
import ConfirmSheet from "@/presentation/components/ui/ConfirmSheet";
import type { DecksFlow } from "./useDecks";

function caption(deck: DeckSummary): string {
    if (deck.empty) return "Vacía";
    return `${deck.dayCount} ${deck.dayCount === 1 ? "día" : "días"}`;
}

export default function DeckBar({
    flow,
    editing,
    onSelect,
}: {
    flow: DecksFlow;
    /** Slot shown in the editor below. */
    editing: RoutineSlot | undefined;
    onSelect: (slot: RoutineSlot) => void;
}) {
    const [sheet, setSheet] = useState<"rename" | "clear" | null>(null);
    const [name, setName] = useState("");
    const { decks } = flow;
    if (!decks) return null;
    const current = decks.find((d) => d.slot === editing) ?? decks.find((d) => d.active) ?? decks[0];
    const locked = flow.busy || !flow.online;

    return (
        <section aria-label="Mis rutinas" className="flex flex-col gap-3 px-4">
            <div role="tablist" className="grid grid-cols-3 gap-2">
                {decks.map((deck) => (
                    <button
                        key={deck.slot}
                        type="button"
                        role="tab"
                        aria-selected={deck.slot === current.slot}
                        onClick={() => onSelect(deck.slot)}
                        className={`pressable flex min-h-16 flex-col items-start justify-center gap-1 rounded-xl border px-3 py-2 text-left ${
                            deck.slot === current.slot
                                ? "border-accent bg-accent-soft"
                                : "border-surface-border bg-surface-raised hover:bg-surface-strong"
                        }`}
                    >
                        <span className="body-5 w-full truncate text-text-primary">{deck.name}</span>
                        <span className="caption-4 inline-flex items-center gap-1 text-text-muted">
                            {deck.active && <Check size={12} weight="bold" className="text-accent-text" aria-hidden />}
                            {deck.active ? "Activa" : caption(deck)}
                        </span>
                    </button>
                ))}
            </div>

            <div className="flex flex-wrap gap-2">
                {!current.active && !current.empty && (
                    <button
                        type="button"
                        onClick={() => void flow.activate(current.slot)}
                        disabled={locked}
                        className="btn-primary button-sm"
                    >
                        Usar esta rutina
                    </button>
                )}
                <button
                    type="button"
                    onClick={() => {
                        setName(current.name);
                        setSheet("rename");
                    }}
                    disabled={locked}
                    className="btn-secondary button-sm"
                >
                    Renombrar
                </button>
                {!current.active && !current.empty && (
                    <button
                        type="button"
                        onClick={() => setSheet("clear")}
                        disabled={locked}
                        className="btn-secondary button-sm text-danger-text"
                    >
                        Vaciar
                    </button>
                )}
            </div>

            {!flow.online && <OfflineNotice text="Necesitás conexión para cambiar tus rutinas." />}
            {flow.error && (
                <p role="alert" className="caption-5 text-danger-text">
                    {flow.error}
                </p>
            )}

            {sheet === "rename" && (
                <BottomSheet title="Renombrar rutina" onClose={() => setSheet(null)}>
                    <form
                        className="flex flex-col gap-3"
                        onSubmit={(e) => {
                            e.preventDefault();
                            void flow.rename(current.slot, name).then((ok) => ok && setSheet(null));
                        }}
                    >
                        <label htmlFor="deck-name" className="body-5 text-text-primary">
                            Nombre
                        </label>
                        <input
                            id="deck-name"
                            className="field"
                            value={name}
                            maxLength={DECK_NAME_MAX_LENGTH}
                            placeholder={`Rutina ${current.slot}`}
                            onChange={(e) => setName(e.target.value)}
                            autoFocus
                        />
                        <button type="submit" disabled={locked} className="btn-primary button-md">
                            Guardar
                        </button>
                    </form>
                </BottomSheet>
            )}
            {sheet === "clear" && (
                <ConfirmSheet
                    title={`Vaciar "${current.name}"`}
                    message="Se borran todos los días de esta rutina. Tus entrenamientos y tu historial no se tocan."
                    confirmLabel="Vaciar rutina"
                    cancelLabel="Cancelar"
                    destructive
                    onConfirm={() => {
                        setSheet(null);
                        void flow.clear(current.slot);
                    }}
                    onCancel={() => setSheet(null)}
                />
            )}
        </section>
    );
}
