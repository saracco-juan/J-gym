"use client";

/**
 * SyncBadge: sync indicator for the dashboard header. Hidden while everything
 * is uploaded; otherwise says what is going on and why, with "Reintentar"
 * when a server error is holding changes back.
 */

import { ArrowsClockwise, CloudArrowUp, CloudSlash, WarningCircle } from "@phosphor-icons/react";
import { useState } from "react";
import { describeSync, type SyncIndicator } from "@/core/sync";
import { getSyncEngine } from "@/infrastructure/sync/syncRuntime";
import { useSyncStore } from "@/presentation/stores/useSyncStore";

const TONES: Record<SyncIndicator["tone"], string> = {
    info: "text-accent-text bg-accent-soft border-accent-border",
    muted: "text-text-secondary bg-surface-raised border-surface-border",
    warning: "text-warning-text bg-warning-soft border-warning-border",
    danger: "text-danger-text bg-danger-soft border-danger-border",
};

function icon(tone: SyncIndicator["tone"]): React.ReactNode {
    if (tone === "info") return <ArrowsClockwise size={16} weight="bold" className="pulse-soft" />;
    if (tone === "muted") return <CloudSlash size={16} weight="bold" />;
    if (tone === "danger") return <WarningCircle size={16} weight="bold" />;
    return <CloudArrowUp size={16} weight="bold" />;
}

export default function SyncBadge() {
    const status = useSyncStore((s) => s.status);
    const pendingCount = useSyncStore((s) => s.pendingCount);
    const lastError = useSyncStore((s) => s.lastError);
    const [open, setOpen] = useState(false);
    const [retrying, setRetrying] = useState(false);

    const indicator = describeSync({ status, pendingCount, lastError });
    if (!indicator) return null;
    const expandable = indicator.detail !== undefined || indicator.canRetry;

    const retry = async () => {
        setRetrying(true);
        try {
            await getSyncEngine().retryNow();
        } finally {
            setRetrying(false);
        }
    };

    const chip = `caption-4 inline-flex items-center gap-2 rounded-full border px-2 py-1 ${TONES[indicator.tone]}`;

    return (
        <div role="status" className="relative">
            {expandable ? (
                <button
                    type="button"
                    aria-expanded={open}
                    onClick={() => setOpen((o) => !o)}
                    className={`${chip} pressable`}
                >
                    {icon(indicator.tone)}
                    {indicator.label}
                </button>
            ) : (
                <span className={chip}>
                    {icon(indicator.tone)}
                    {indicator.label}
                </span>
            )}
            {expandable && open && (
                <div className="absolute right-0 top-full z-50 mt-2 flex w-64 flex-col gap-2 rounded-xl border border-surface-border bg-surface-raised p-3 shadow-lg">
                    {indicator.detail && (
                        <p className="caption-5 break-words text-text-secondary">{indicator.detail}</p>
                    )}
                    {indicator.canRetry && (
                        <button
                            type="button"
                            onClick={() => void retry()}
                            disabled={retrying}
                            aria-busy={retrying}
                            className="btn-secondary button-sm"
                        >
                            {retrying ? "Reintentando…" : "Reintentar"}
                        </button>
                    )}
                </div>
            )}
        </div>
    );
}
