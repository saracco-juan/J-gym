/**
 * SyncEngine: the server is the source of truth. A flush first sends the
 * local outbox (writes made on this device, e.g. a workout finished offline)
 * and then refreshes the device from the server, so changes made on another
 * device show up. Every send is an idempotent upsert keyed by the client UUID.
 *
 * Triggers: start, `online`, `visibilitychange` to visible (these force a
 * refresh), and shortly after a local write (debounced; refreshes only when
 * the last one is older than `refreshIntervalMs`). Flushes are single-flight.
 *
 * What to do with entries and errors is decided by pure functions in
 * `@/core/sync`; this class only does the I/O around them.
 *
 * Errors:
 * - auth / signed out -> "paused": entries are left untouched (attempts are
 *   not burned while the user cannot authenticate).
 * - network / offline -> "offline": same, nothing is burned.
 * - routine unique violation -> reconcile ids with the server and retry.
 * - anything else (server errors, permission refusals) -> exponential backoff
 *   via `fail` (jitter from the injected `random`, Math.random at the app
 *   edge). The state then is "error" with `lastError`, so the UI can say why
 *   and offer `retryNow`.
 */

import {
    classifySyncError,
    detachTemplate,
    planFlush,
    shouldDropFailedEntry,
    toSyncCommand,
    type SyncCommand,
    type SyncErrorInfo,
} from "@/core/sync";
import type { OutboxEntry } from "@/core/sync";
import { subscribeLocalWrites, type LocalRepositories } from "@/infrastructure/local/localRepositories";
import { reconcileRoutines } from "./reconcile";
import { SyncTransportError, type SyncTransport } from "./transport";

export type SyncStatus = "idle" | "syncing" | "offline" | "error" | "paused";

export interface SyncState {
    status: SyncStatus;
    pendingCount: number;
    lastSyncedAt: number | null;
    /** Why the last flush could not send or refresh (server message), if it failed. */
    lastError: string | null;
    /** Bumped whenever a refresh changed local data: screens reload on it. */
    dataVersion: number;
}

export interface FlushOptions {
    /** Refresh from the server even if the last refresh is recent. */
    forceRefresh?: boolean;
}

export interface SyncTimers {
    set: (fn: () => void, ms: number) => unknown;
    clear: (handle: unknown) => void;
}

export interface SyncEnv {
    window: Pick<EventTarget, "addEventListener" | "removeEventListener">;
    document: Pick<EventTarget, "addEventListener" | "removeEventListener"> & {
        visibilityState: string;
    };
}

export interface SyncEngineDeps {
    repos: LocalRepositories;
    transport: SyncTransport;
    /** Session user id (from local storage, works offline) or null. */
    getUserId: () => Promise<string | null>;
    now: () => number;
    /** In [0, 1]. Injected so backoff jitter stays testable. */
    random: () => number;
    isOnline?: () => boolean;
    timers?: SyncTimers;
    /** Delay between a local write and the flush it triggers. */
    debounceMs?: number;
    /** Pulls the server state after the push; resolves whether local data changed. */
    refresh?: (userId: string) => Promise<boolean>;
    /** Minimum time between two refreshes that are not forced. */
    refreshIntervalMs?: number;
}

const MAX_PASSES = 20;

const defaultTimers: SyncTimers = {
    set: (fn, ms) => setTimeout(fn, ms),
    clear: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
};

function errorInfo(error: unknown): SyncErrorInfo {
    if (error instanceof SyncTransportError) {
        return { status: error.status, code: error.code, message: error.message };
    }
    return { message: error instanceof Error ? error.message : String(error) };
}

type PassResult = "done" | "offline" | "paused" | "rerun";

function lastErrorOf(entries: readonly OutboxEntry[]): string | null {
    const failed = entries
        .filter((e) => e.attempts > 0 && e.lastError)
        .sort((a, b) => b.nextAttemptAt - a.nextAttemptAt);
    return failed[0]?.lastError ?? null;
}

export class SyncEngine {
    private state: SyncState = {
        status: "idle",
        pendingCount: 0,
        lastSyncedAt: null,
        lastError: null,
        dataVersion: 0,
    };
    private lastRefreshAt: number | null = null;
    private refreshRequested = false;
    private listeners = new Set<(state: SyncState) => void>();
    private running: Promise<void> | null = null;
    private rerun = false;
    private debounceHandle: unknown = null;
    private retryHandle: unknown = null;
    private teardown: (() => void) | null = null;
    private readonly timers: SyncTimers;
    private readonly debounceMs: number;
    private readonly refreshIntervalMs: number;

    constructor(private readonly deps: SyncEngineDeps) {
        this.timers = deps.timers ?? defaultTimers;
        this.debounceMs = deps.debounceMs ?? 1500;
        this.refreshIntervalMs = deps.refreshIntervalMs ?? 15_000;
    }

    getState(): SyncState {
        return this.state;
    }

    subscribe(listener: (state: SyncState) => void): () => void {
        this.listeners.add(listener);
        return () => {
            this.listeners.delete(listener);
        };
    }

    /** Attaches the triggers and runs a first flush. Idempotent. */
    start(env: SyncEnv): void {
        if (this.teardown) return;
        const onOnline = () => void this.flush({ forceRefresh: true });
        const onOffline = () => this.setState({ status: "offline" });
        const onVisibility = () => {
            if (env.document.visibilityState === "visible") void this.flush({ forceRefresh: true });
        };
        env.window.addEventListener("online", onOnline);
        env.window.addEventListener("offline", onOffline);
        env.document.addEventListener("visibilitychange", onVisibility);
        const unsubscribe = subscribeLocalWrites(() => this.notifyLocalWrite());
        this.teardown = () => {
            env.window.removeEventListener("online", onOnline);
            env.window.removeEventListener("offline", onOffline);
            env.document.removeEventListener("visibilitychange", onVisibility);
            unsubscribe();
        };
        void this.flush({ forceRefresh: true });
    }

    stop(): void {
        this.teardown?.();
        this.teardown = null;
        if (this.debounceHandle !== null) this.timers.clear(this.debounceHandle);
        if (this.retryHandle !== null) this.timers.clear(this.retryHandle);
        this.debounceHandle = null;
        this.retryHandle = null;
    }

    /** Call after a local write: refreshes the pending count, schedules a flush. */
    notifyLocalWrite(): void {
        void this.refreshPending();
        if (this.debounceHandle !== null) this.timers.clear(this.debounceHandle);
        this.debounceHandle = this.timers.set(() => {
            this.debounceHandle = null;
            void this.flush();
        }, this.debounceMs);
    }

    /** Makes every pending entry due now and flushes (the user tapped "Reintentar"). */
    async retryNow(): Promise<void> {
        await this.deps.repos.outbox.retryAll(this.deps.now());
        await this.flush({ forceRefresh: true });
    }

    /** Single-flight: a call during a flush asks for one more pass and joins it. */
    flush(options: FlushOptions = {}): Promise<void> {
        if (options.forceRefresh) this.refreshRequested = true;
        if (this.running) {
            this.rerun = true;
            return this.running;
        }
        this.running = this.runFlush().finally(() => {
            this.running = null;
        });
        return this.running;
    }

    // --- internals ---------------------------------------------------

    private setState(patch: Partial<SyncState>): void {
        this.state = { ...this.state, ...patch };
        this.listeners.forEach((fn) => fn(this.state));
    }

    private async refreshPending(): Promise<void> {
        const pendingCount = await this.deps.repos.outbox.count();
        if (pendingCount !== this.state.pendingCount) this.setState({ pendingCount });
    }

    private async runFlush(): Promise<void> {
        const { repos } = this.deps;
        if (this.retryHandle !== null) {
            this.timers.clear(this.retryHandle);
            this.retryHandle = null;
        }
        this.setState({ status: "syncing", pendingCount: await repos.outbox.count() });

        if (this.deps.isOnline && !this.deps.isOnline()) {
            this.setState({ status: "offline" });
            return;
        }

        const userId = await this.deps.getUserId();
        const initial = planFlush({ entries: [], now: this.deps.now(), userId });
        if (initial.kind === "paused") {
            this.setState({ status: "paused", pendingCount: await repos.outbox.count() });
            return;
        }

        let failures = 0;
        let outcome: PassResult = "done";
        let refreshError: string | null = null;
        let refreshed = false;
        try {
            for (let pass = 0; pass < MAX_PASSES; pass++) {
                this.rerun = false;
                const result = await this.pass(userId as string, () => failures++);
                if (result === "offline" || result === "paused") {
                    outcome = result;
                    break;
                }
                if (result === "done" && !this.rerun && !(await this.hasDueWork(userId as string))) {
                    break;
                }
            }
        } catch (error) {
            const kind = classifySyncError(errorInfo(error));
            outcome = kind === "auth" ? "paused" : kind === "network" ? "offline" : "done";
            if (outcome === "done") failures++;
        }

        // Push first, then let the server state replace the local copy.
        if (outcome === "done" && this.deps.refresh && this.shouldRefresh()) {
            this.refreshRequested = false;
            try {
                refreshed = await this.deps.refresh(userId as string);
                this.lastRefreshAt = this.deps.now();
            } catch (error) {
                const info = errorInfo(error);
                const kind = classifySyncError(info);
                if (kind === "network") outcome = "offline";
                else if (kind === "auth") outcome = "paused";
                else refreshError = info.message ?? "Unknown error";
            }
        }

        const entries = await repos.outbox.list();
        const pendingCount = entries.length;
        const dataVersion = this.state.dataVersion + (refreshed ? 1 : 0);
        if (outcome === "offline") {
            this.setState({ status: "offline", pendingCount, dataVersion });
        } else if (outcome === "paused") {
            this.setState({ status: "paused", pendingCount, dataVersion });
        } else if (pendingCount > 0 || failures > 0 || refreshError) {
            const lastError = lastErrorOf(entries) ?? refreshError;
            const failed = lastError !== null || failures > 0;
            this.setState({ status: failed ? "error" : "idle", pendingCount, lastError, dataVersion });
            if (pendingCount > 0) await this.scheduleRetry();
        } else {
            this.setState({
                status: "idle",
                pendingCount,
                lastError: null,
                dataVersion,
                lastSyncedAt: this.deps.now(),
            });
        }
    }

    private shouldRefresh(): boolean {
        if (this.refreshRequested || this.lastRefreshAt === null) return true;
        return this.deps.now() - this.lastRefreshAt >= this.refreshIntervalMs;
    }

    /** One pass over the currently due entries. */
    private async pass(userId: string, onFailure: () => void): Promise<PassResult> {
        const { repos } = this.deps;
        const now = this.deps.now();
        const plan = planFlush({ entries: await repos.outbox.list(), now, userId });
        if (plan.kind === "paused") return "paused";

        let reconciled = false;
        for (const entry of plan.batch) {
            const command = toSyncCommand(entry, userId, new Date(now).toISOString());
            try {
                await this.deps.transport.execute(command);
                await repos.outbox.complete(entry.id);
                continue;
            } catch (error) {
                const info = errorInfo(error);
                const kind = classifySyncError(info);

                if (shouldDropFailedEntry(entry.entity, kind)) {
                    // Derived data: it is recomputed and enqueued again on the
                    // next trigger, so a refusal never pauses or burns the queue.
                    await repos.outbox.complete(entry.id);
                    continue;
                }

                if (kind === "auth") return "paused";
                if (kind === "network") return "offline";

                if (kind === "unique-conflict" && entry.entity === "routine" && !reconciled) {
                    reconciled = true;
                    if ((await reconcileRoutines(repos, this.deps.transport, userId)) > 0) {
                        // The entry now lives under the server id: replan.
                        return "rerun";
                    }
                }

                if (kind === "unique-conflict" && entry.entity === "profile") {
                    // The display name is taken: retrying cannot help. Park the
                    // refusal for the UI and keep sending the rest of the queue.
                    await repos.sync.rejectProfileWrite(entry);
                    continue;
                }

                if (kind === "missing-parent" && (await this.sendDetached(entry, command))) {
                    continue;
                }

                await repos.outbox.fail(
                    entry.id,
                    info.message ?? "Unknown error",
                    this.deps.now(),
                    this.deps.random()
                );
                onFailure();
            }
        }
        return "done";
    }

    /**
     * A log whose routine is missing on the server is sent without it, unless
     * that routine is still waiting in the outbox (then it should just retry).
     */
    private async sendDetached(entry: OutboxEntry, command: SyncCommand): Promise<boolean> {
        const detached = detachTemplate(command);
        if (!detached || entry.entity !== "workoutLog") return false;
        const templateId = (entry.payload as { templateId?: string }).templateId;
        const pending = await this.deps.repos.outbox.list();
        if (pending.some((e) => e.entity === "routine" && e.entityId === templateId)) return false;
        try {
            await this.deps.transport.execute(detached);
            await this.deps.repos.outbox.complete(entry.id);
            return true;
        } catch {
            return false;
        }
    }

    /** True when writes arrived (or became due) while a pass was running. */
    private async hasDueWork(userId: string): Promise<boolean> {
        const plan = planFlush({
            entries: await this.deps.repos.outbox.list(),
            now: this.deps.now(),
            userId,
        });
        return plan.kind === "send" && plan.batch.length > 0;
    }

    private async scheduleRetry(): Promise<void> {
        const entries = await this.deps.repos.outbox.list();
        if (entries.length === 0) return;
        const next = Math.min(...entries.map((e) => e.nextAttemptAt));
        const delay = Math.max(0, next - this.deps.now());
        this.retryHandle = this.timers.set(() => {
            this.retryHandle = null;
            void this.flush();
        }, delay);
    }
}
