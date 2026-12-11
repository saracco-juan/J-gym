"use client";

/** One line about what happens to the photo, shown the first time the analysis opens. */

import { ShieldCheck } from "@phosphor-icons/react";
import { usePrivacyNotice } from "./usePrivacyNotice";

export default function PrivacyNotice() {
    const { visible, dismiss } = usePrivacyNotice();
    if (!visible) return null;
    return (
        <div role="note" className="flex flex-col gap-3 rounded-xl border border-surface-border bg-surface-raised px-4 py-3">
            <p className="body-6 flex items-start gap-2 text-text-secondary">
                <ShieldCheck size={20} weight="bold" aria-hidden="true" className="shrink-0 text-info-text" />
                Las fotos se analizan con Google Gemini en su plan gratuito: Google puede usarlas para mejorar sus
                productos y personas pueden revisarlas. No incluyas datos personales en la foto ni en la descripción.
            </p>
            <button type="button" onClick={dismiss} className="btn-secondary button-sm self-start">
                Entendido
            </button>
        </div>
    );
}
