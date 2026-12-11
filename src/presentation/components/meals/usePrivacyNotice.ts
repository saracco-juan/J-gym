"use client";

/**
 * First-use privacy notice of the photo analysis. Seen once, remembered in
 * localStorage (it is a device preference, not account data).
 */

import { useCallback, useSyncExternalStore } from "react";

const KEY = "meals.privacyNoticeSeen";
const listeners = new Set<() => void>();

function readSeen(): boolean {
    try {
        return window.localStorage.getItem(KEY) === "1";
    } catch {
        // Storage blocked: show the notice every time rather than hide it.
        return false;
    }
}

function subscribe(onChange: () => void): () => void {
    listeners.add(onChange);
    return () => listeners.delete(onChange);
}

export function usePrivacyNotice(): { visible: boolean; dismiss: () => void } {
    // The server snapshot says "seen" so the notice never flashes during hydration.
    const seen = useSyncExternalStore(subscribe, readSeen, () => true);
    const dismiss = useCallback(() => {
        try {
            window.localStorage.setItem(KEY, "1");
        } catch {
            // Nothing to remember it with; it will show again.
        }
        listeners.forEach((listener) => listener());
    }, []);
    return { visible: !seen, dismiss };
}
