"use client";

/** Says why a save button is disabled: online-only changes need a connection. */

import { CloudSlash } from "@phosphor-icons/react";
import { NEEDS_CONNECTION } from "./onlineSave";

export default function OfflineNotice({ text = NEEDS_CONNECTION }: { text?: string }) {
    return (
        <p role="status" className="caption-5 inline-flex items-center gap-2 text-text-muted">
            <CloudSlash size={16} weight="bold" aria-hidden />
            {text}
        </p>
    );
}
