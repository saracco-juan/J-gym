/**
 * Meals Page: log what you eat. Photo analysis, repeating a saved meal or
 * loading one by hand, with the day's calories and macros.
 *
 * Static shell: the data comes from Supabase on the client, so one cached
 * document serves the screen offline (it then says "Sin conexión").
 * Authentication is handled by the proxy.
 */

import MealsView from "@/presentation/components/meals/MealsView";

export default function MealsPage() {
    return (
        <main className="min-h-dvh bg-surface-base">
            <MealsView />
        </main>
    );
}
