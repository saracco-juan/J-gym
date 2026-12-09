"use client";

/** Name of the active saved routine on the dashboard; opens "Mis rutinas". */

import Link from "next/link";
import { CaretRight, Cards } from "@phosphor-icons/react";
import { useDecks } from "@/presentation/components/routine/useDecks";

export default function ActiveDeckLink() {
    const { decks } = useDecks();
    const active = decks?.find((d) => d.active);
    if (!active) return null;
    return (
        <Link
            href="/routine"
            className="pressable caption-4 inline-flex max-w-[50%] shrink-0 items-center gap-1 rounded-full border border-surface-border bg-surface-raised px-2 py-1 text-text-secondary"
            aria-label={`Rutina activa: ${active.name}. Cambiar en Mis rutinas`}
        >
            <Cards size={14} weight="bold" aria-hidden />
            <span className="truncate">{active.name}</span>
            <CaretRight size={12} weight="bold" aria-hidden />
        </Link>
    );
}
