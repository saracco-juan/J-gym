"use client";

/**
 * Sync state exposed to the UI. Written by SyncProvider, read by SyncBadge
 * and by screens that need the local user id.
 *
 * `userId`: undefined while resolving, null when signed out.
 * `dataVersion`: bumps when a refresh from the server changed local data;
 * screens that read local data reload when it changes.
 */

import { create } from "zustand";
import type { SyncStatus } from "@/infrastructure/sync/SyncEngine";

interface SyncStoreState {
    userId: string | null | undefined;
    status: SyncStatus;
    pendingCount: number;
    lastSyncedAt: number | null;
    lastError: string | null;
    dataVersion: number;
}

export const useSyncStore = create<SyncStoreState>()(() => ({
    userId: undefined,
    status: "idle",
    pendingCount: 0,
    lastSyncedAt: null,
    lastError: null,
    dataVersion: 0,
}));
