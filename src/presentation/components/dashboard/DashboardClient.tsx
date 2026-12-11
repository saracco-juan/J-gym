"use client";

/**
 * DashboardClient — Client Component principal del dashboard.
 *
 * Mantiene estados: activeWeek + selectedDate.
 * Coordina WeekCalendar + RoutineSummary.
 * Redirige a /onboarding si el usuario no tiene rutinas y a /profile si un
 * usuario registrado todavía no tiene perfil.
 */

import { useState, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import { startOfWeek } from "date-fns";
import WeekCalendar from "./WeekCalendar";
import RoutineSummary from "./RoutineSummary";
import ActiveDeckLink from "./ActiveDeckLink";
import MealsCard from "./MealsCard";
import DashboardSkeleton, { ExerciseListSkeleton } from "./DashboardSkeleton";
import { getLocalRepositories } from "@/infrastructure/local/localRepositories";
import { hasRoutines, isDayLocked, loadDayData, loadStagnantExercises } from "@/infrastructure/local/queries";
import type { DayDataResult } from "@/infrastructure/local/queries";
import { refreshOwnProfile, waitForFirstRefresh } from "@/infrastructure/sync/syncRuntime";
import LinkEmailBanner from "@/presentation/components/auth/LinkEmailBanner";
import { useAuthStore } from "@/presentation/stores/useAuthStore";
import { refreshProfile, useProfileStore } from "@/presentation/stores/useProfileStore";
import { useSyncStore } from "@/presentation/stores/useSyncStore";
import { useWorkoutStore } from "@/presentation/stores/useWorkoutStore";
import type { IRoutineTemplate } from "@/core/domain/routine-template";
import { getDailyQuote } from "@/core/constants/quotes";
import { decideProfileGate } from "@/core/profile";
import { Moon } from "@phosphor-icons/react";

// ─── Helpers ───────────────────────────────────────────────────────

function toDateStr(d: Date): string {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
}

function getTodayStr(): string {
    return toDateStr(new Date());
}

function isDateToday(dateStr: string): boolean {
    return dateStr === getTodayStr();
}

function isDateInPast(dateStr: string): boolean {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return new Date(dateStr + "T00:00:00") < today;
}

function getMondayStr(week: Date): string {
    return toDateStr(startOfWeek(week, { weekStartsOn: 1 }));
}

// ─── Component ─────────────────────────────────────────────────────

export default function DashboardClient() {
    const router = useRouter();
    const startWorkout = useWorkoutStore((s) => s.startWorkout);
    // undefined while resolving, null when signed out. Read from local storage:
    // no network round trip is needed to render cached data.
    const userId = useSyncStore((s) => s.userId);
    // Bumps when a refresh from the server changed local data: reload.
    const dataVersion = useSyncStore((s) => s.dataVersion);

    const [activeWeek, setActiveWeek] = useState<Date>(() => new Date());
    const [selectedDate, setSelectedDate] = useState(getTodayStr);
    const [dayData, setDayData] = useState<DayDataResult | null>(null);
    const [isLoading, setIsLoading] = useState(true);
    const [stagnant, setStagnant] = useState<ReadonlySet<string>>(new Set());
    const [isCheckingOnboarding, setIsCheckingOnboarding] = useState(true);

    // ─── Onboarding check ────────────────────────────────────

    useEffect(() => {
        if (userId === undefined) return;
        if (userId === null) {
            router.replace("/login");
            return;
        }
        let cancelled = false;
        async function check(id: string) {
            const repos = getLocalRepositories();
            let has = await hasRoutines(repos, id);
            if (!has) {
                // New device: the server may already hold this user's routines.
                await waitForFirstRefresh(id);
                has = await hasRoutines(repos, id);
            }
            if (cancelled) return;
            if (!has) {
                router.replace("/onboarding");
                return;
            }
            setIsCheckingOnboarding(false);
        }
        void check(userId);
        return () => {
            cancelled = true;
        };
    }, [router, userId]);

    // ─── Profile check ───────────────────────────────────────
    // After onboarding, a registered user without a profile goes to /profile.
    // Anonymous accounts get the link-email banner instead.

    const authUser = useAuthStore((s) => s.user);
    const profile = useProfileStore((s) => s.profile);

    useEffect(() => {
        if (isCheckingOnboarding || !userId || !authUser || profile === undefined) return;
        const gate = decideProfileGate({
            isAnonymous: authUser.isAnonymous,
            hasProfile: profile !== null,
        });
        if (gate !== "setup-profile") return;
        let cancelled = false;
        void refreshOwnProfile(userId).then(async (found) => {
            if (cancelled) return;
            if (found) await refreshProfile(userId);
            else router.replace("/profile");
        });
        return () => {
            cancelled = true;
        };
    }, [isCheckingOnboarding, userId, authUser, profile, router]);

    // ─── Read data on date change (local database) ───────────

    useEffect(() => {
        if (isCheckingOnboarding || !userId) return;

        let cancelled = false;
        const repos = getLocalRepositories();
        loadDayData(repos, userId, selectedDate, getTodayStr()).then((result) => {
            if (cancelled) return;
            setDayData(result);
            setIsLoading(false);
        });

        return () => {
            cancelled = true;
        };
    }, [selectedDate, isCheckingOnboarding, userId, dataVersion]);

    // ─── Stagnant exercises (local logs) ─────────────────────

    useEffect(() => {
        if (isCheckingOnboarding || !userId) return;
        let cancelled = false;
        loadStagnantExercises(getLocalRepositories(), userId)
            .then((keys) => {
                if (!cancelled) setStagnant(keys);
            })
            .catch(() => { });
        return () => {
            cancelled = true;
        };
    }, [isCheckingOnboarding, userId, dataVersion]);

    // ─── Week navigation ────────────────────────────────────

    const handleSelectDate = useCallback((dateStr: string) => {
        setIsLoading(true);
        setSelectedDate(dateStr);
    }, []);

    const handleChangeWeek = useCallback((newWeek: Date) => {
        setActiveWeek(newWeek);
        // Auto-select Monday of the new week
        handleSelectDate(getMondayStr(newWeek));
    }, [handleSelectDate]);

    // ─── Start workout ──────────────────────────────────────

    const handleStartWorkout = useCallback(
        async (template: IRoutineTemplate) => {
            if (!userId) return;
            const repos = getLocalRepositories();
            // The day may have been finished since this screen loaded (another
            // tab, a synced device): never start a second workout for it.
            if (await isDayLocked(repos, userId, getTodayStr())) {
                setDayData(await loadDayData(repos, userId, selectedDate, getTodayStr()));
                return;
            }
            // An unfinished session of this routine is resumed, never overwritten.
            const saved = await repos.activeSession.get(userId);
            const resumable = saved?.meta?.templateId === template.id && saved.meta.date === getTodayStr();
            if (!resumable) {
                startWorkout(template, userId);
            }
            router.push("/workout");
        },
        [startWorkout, router, userId, selectedDate]
    );

    // ─── Loading ─────────────────────────────────────────────

    if (isCheckingOnboarding) {
        return <DashboardSkeleton />;
    }

    // ─── Render ──────────────────────────────────────────────

    const isPast = isDateInPast(selectedDate);
    const isToday = isDateToday(selectedDate);

    return (
        <div className="flex flex-col gap-4">
            <LinkEmailBanner />

            <WeekCalendar
                activeWeek={activeWeek}
                selectedDate={selectedDate}
                onSelectDate={handleSelectDate}
                onChangeWeek={handleChangeWeek}
            />

            <MealsCard />

            {/* Daily motivational quote */}
            <div className="mx-4 rounded-xl border border-surface-border bg-surface-raised px-4 py-3">
                <p className="body-6 text-text-secondary">
                    &ldquo;{getDailyQuote()}&rdquo;
                </p>
            </div>

            <div className="px-4">
                <div className="flex items-center justify-between gap-3">
                    <h2 className="heading-6 flex items-center gap-2 text-text-primary">
                        {isToday ? "Hoy" : isPast ? "Registro" : "Plan"}
                        {dayData?.type === "template" && dayData.swapped && (
                            <span className="caption-4 rounded-full border border-surface-border px-2 py-0.5 text-text-muted">Intercambiado</span>
                        )}
                    </h2>
                    {!isPast && <ActiveDeckLink />}
                </div>
                <p className="caption-5 text-text-muted">
                    {new Date(selectedDate + "T00:00:00").toLocaleDateString("es-AR", {
                        weekday: "long",
                        day: "numeric",
                        month: "long",
                    })}
                </p>
            </div>

            <div className="px-4 pb-8">
                {isLoading ? (
                    <ExerciseListSkeleton />
                ) : !dayData || dayData.type === "empty" ? (
                    <div className="flex flex-col items-center justify-center gap-3 py-12 text-center">
                        <div className="flex size-16 items-center justify-center rounded-xl border border-surface-border bg-surface-raised">
                            <Moon size={32} weight="bold" className="text-text-muted" />
                        </div>
                        <h3 className="title-2 text-text-primary">
                            {isPast ? "Sin registro" : "Día de descanso"}
                        </h3>
                        <p className="body-6 max-w-xs text-text-secondary">
                            {isPast ? "No se entrenó este día." : "No hay rutina asignada para este día."}
                        </p>
                    </div>
                ) : dayData.type === "error" ? (
                    <div role="alert" className="rounded-xl border border-danger-border bg-danger-soft px-4 py-3">
                        <p className="body-6 text-danger-text">{dayData.error}</p>
                    </div>
                ) : dayData.type === "template" ? (
                    <div className="flex flex-col gap-4">
                        <RoutineSummary mode="template" template={dayData.data} stagnant={stagnant} />
                        {!isPast && (
                            <button
                                type="button"
                                onClick={() => handleStartWorkout(dayData.data)}
                                disabled={dayData.action === "future"}
                                className="btn-primary w-full button-md"
                            >
                                {dayData.action === "resume"
                                    ? "Continuar rutina"
                                    : dayData.action === "start"
                                        ? "Empezar rutina"
                                        : "Rutina futura"}
                            </button>
                        )}
                    </div>
                ) : (
                    <div className="flex flex-col gap-4">
                        <RoutineSummary mode="log" log={dayData.data} stagnant={stagnant} />
                        {isToday && (
                            // Today's workout is finished: the day is locked.
                            <button type="button" disabled className="btn-primary w-full button-md">
                                Entrenamiento completado
                            </button>
                        )}
                    </div>
                )}
            </div>
        </div>
    );
}
