"use client";

/**
 * SessionListItem — one session of the exercise history. Collapsed it shows
 * the date, the best set and the status; opened it lists every real set
 * (reps × weight, failure). Presentational.
 */

import { CaretDown, Lightning } from "@phosphor-icons/react";
import type { ExerciseSession } from "@/core/progress";
import { exerciseStatusLabel, formatSetValue } from "@/core/session";
import ExerciseStatusBadge from "@/presentation/components/workout/ExerciseStatusBadge";

interface SessionListItemProps {
    session: ExerciseSession;
    isBodyweight: boolean;
    dateLabel: string;
}

function bestSetText(session: ExerciseSession, isBodyweight: boolean): string {
    if (session.bestReps <= 0 && session.bestWeight <= 0) return "Sin series";
    return formatSetValue(session.bestReps, session.bestWeight, isBodyweight);
}

export default function SessionListItem({ session, isBodyweight, dateLabel }: SessionListItemProps) {
    const hasSets = session.sets.length > 0;

    const summary = (
        <>
            <div className="min-w-0 flex-1">
                <p className="body-4 text-text-primary">{dateLabel}</p>
                <p className="caption-5 font-mono text-text-muted">
                    {hasSets ? `Mejor serie ${bestSetText(session, isBodyweight)}` : "Sin series"}
                </p>
                {session.failureSets > 0 && (
                    <p className="caption-5 text-warning-text">
                        {session.failureSets === 1
                            ? "1 serie al fallo"
                            : `${session.failureSets} series al fallo`}
                    </p>
                )}
            </div>
            {session.status && <ExerciseStatusBadge status={exerciseStatusLabel(session.status)} />}
        </>
    );

    if (!hasSets) {
        return (
            <li className="flex items-center justify-between gap-3 rounded-xl border border-surface-border bg-surface-raised px-4 py-3">
                {summary}
            </li>
        );
    }

    return (
        <li className="rounded-xl border border-surface-border bg-surface-raised">
            <details className="group">
                <summary className="interactive flex cursor-pointer list-none items-center gap-3 rounded-xl px-4 py-3 hover:bg-surface-overlay [&::-webkit-details-marker]:hidden">
                    {summary}
                    <CaretDown
                        size={20}
                        weight="bold"
                        className="shrink-0 text-text-muted transition-transform group-open:rotate-180"
                        aria-hidden
                    />
                </summary>
                <ol className="flex flex-col gap-1 border-t border-surface-border px-4 py-3" aria-label={`Series del ${dateLabel}`}>
                    {session.sets.map((s, i) => (
                        <li key={i} className="flex items-center gap-3">
                            <span className="caption-3 w-6 text-text-muted">S{i + 1}</span>
                            <span className="caption-4 font-mono text-text-primary">
                                {formatSetValue(s.actualReps, s.actualWeight, isBodyweight)}
                            </span>
                            {s.toFailure && (
                                <span className="caption-4 flex items-center gap-0.5 rounded-full bg-warning-soft px-1.5 text-warning-text">
                                    <Lightning size={12} weight="fill" /> Fallo
                                </span>
                            )}
                        </li>
                    ))}
                </ol>
            </details>
        </li>
    );
}
