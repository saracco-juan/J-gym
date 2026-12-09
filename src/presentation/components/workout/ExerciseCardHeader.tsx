"use client";

/**
 * ExerciseCardHeader — name, scheme, status, PR and links of an exercise card.
 * Presentational.
 */

import Link from "next/link";
import { ChartLineUp, Info, Trophy } from "@phosphor-icons/react";
import {
    exerciseCardStatus,
    formatExerciseScheme,
    formatWeight,
    type SessionExercise,
} from "@/core/session";
import { historyHref } from "@/presentation/components/history/historyHref";
import StagnationNotice from "@/presentation/components/ui/StagnationNotice";
import ExerciseStatusBadge from "./ExerciseStatusBadge";

interface ExerciseCardHeaderProps {
    exercise: SessionExercise;
    replacesName?: string;
    personalRecord?: number;
    stagnant: boolean;
    onShowTips?: () => void;
}

export default function ExerciseCardHeader({
    exercise,
    replacesName,
    personalRecord,
    stagnant,
    onShowTips,
}: ExerciseCardHeaderProps) {
    const status = exerciseCardStatus(exercise);

    return (
        <div className="flex items-start justify-between gap-2 bg-surface-overlay px-4 py-3">
            <div className="min-w-0">
                <h3 className="title-2 text-text-primary">{exercise.name}</h3>
                {replacesName && (
                    <p className="caption-5 text-text-muted">Reemplaza a {replacesName}</p>
                )}
                <div className="mt-2 flex flex-wrap items-center gap-2">
                    <span className="caption-4 rounded-full bg-accent-soft px-2 py-0.5 text-accent-text">
                        {formatExerciseScheme(exercise)}
                    </span>
                    {status && <ExerciseStatusBadge status={status} />}
                    {personalRecord != null && personalRecord > 0 && (
                        <span className="caption-3 flex items-center gap-1 rounded-full bg-warning-soft px-2 py-0.5 text-warning-text">
                            <Trophy size={16} weight="bold" /> PR {formatWeight(personalRecord)}kg
                        </span>
                    )}
                </div>
                {stagnant && (
                    <div className="mt-2">
                        <StagnationNotice />
                    </div>
                )}
            </div>
            <div className="-my-2 -mr-2 flex shrink-0">
                <Link
                    href={historyHref(exercise.ref.id)}
                    className="btn-icon hover:bg-surface-strong hover:text-text-primary active:scale-98"
                    aria-label={`Ver historial de ${exercise.name}`}
                >
                    <ChartLineUp size={24} weight="bold" />
                </Link>
                {onShowTips && (
                    <button
                        type="button"
                        onClick={onShowTips}
                        className="btn-icon"
                        aria-label={`Ver técnica de ${exercise.name}`}
                    >
                        <Info size={24} weight="bold" />
                    </button>
                )}
            </div>
        </div>
    );
}
