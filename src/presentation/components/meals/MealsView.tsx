"use client";

/**
 * MealsView: entry of the /meals screen. Waits for the session, sends signed
 * out visitors to /login (the proxy normally catches this first) and gives
 * anonymous accounts the way to link an email instead of the camera.
 */

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { shouldOfferEmailLink } from "@/core/auth";
import BackButton from "@/presentation/components/ui/BackButton";
import { useAuthStore } from "@/presentation/stores/useAuthStore";
import MealsScreen from "./MealsScreen";
import MealsSkeleton from "./MealsSkeleton";
import { MealsLinkEmailPrompt } from "./MealsStatus";

export default function MealsView() {
    const router = useRouter();
    const authUser = useAuthStore((s) => s.user);

    useEffect(() => {
        if (authUser === null) router.replace("/login");
    }, [authUser, router]);

    if (!authUser) {
        return (
            <div className="px-4 py-4">
                <MealsSkeleton />
            </div>
        );
    }

    if (shouldOfferEmailLink(authUser)) {
        return (
            <div className="flex flex-col gap-4 px-4 py-4">
                <div className="flex flex-col gap-2">
                    <BackButton />
                    <h1 className="heading-5 text-text-primary">Comidas</h1>
                </div>
                <MealsLinkEmailPrompt />
            </div>
        );
    }

    return <MealsScreen userId={authUser.id} />;
}
