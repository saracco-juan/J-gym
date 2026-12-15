/** Composed messages of the meals screen: load failures and the prompt for anonymous accounts. */

import Link from "next/link";
import { CloudSlash, Envelope, WarningCircle } from "@phosphor-icons/react";
import type { MealErrorReason } from "@/infrastructure/meals/mealErrors";

function IconBox({ children }: { children: React.ReactNode }) {
    return (
        <div className="flex size-16 items-center justify-center rounded-xl border border-surface-border bg-surface-raised text-text-muted">
            {children}
        </div>
    );
}

export function MealsLoadError({ reason, onRetry }: { reason: MealErrorReason; onRetry: () => void }) {
    const offline = reason === "offline";
    return (
        <div role="alert" className="flex flex-col items-center gap-3 py-12 text-center">
            <IconBox>
                {offline ? <CloudSlash size={32} weight="bold" aria-hidden="true" /> : <WarningCircle size={32} weight="bold" aria-hidden="true" />}
            </IconBox>
            <h2 className="title-2 text-text-primary">{offline ? "Sin conexión" : "No se pudieron cargar tus comidas"}</h2>
            <p className="body-6 max-w-xs text-text-secondary">
                {offline
                    ? "Las comidas se guardan en el servidor. Volvé a intentar cuando tengas conexión."
                    : reason === "auth"
                      ? "Tu sesión venció. Volvé a iniciar sesión."
                      : "Revisá tu conexión e intentá de nuevo."}
            </p>
            <button type="button" onClick={onRetry} className="btn-secondary button-md">
                Reintentar
            </button>
        </div>
    );
}

/** Anonymous accounts cannot use the meals screen: they get the way to link an email. */
export function MealsLinkEmailPrompt() {
    return (
        <div className="flex flex-col items-center justify-center gap-4 py-12 text-center">
            <IconBox>
                <Envelope size={32} weight="bold" aria-hidden="true" />
            </IconBox>
            <div className="flex flex-col gap-2">
                <h2 className="title-2 text-text-primary">Vinculá tu email para registrar comidas</h2>
                <p className="body-6 max-w-xs text-text-secondary">
                    Las comidas son para cuentas con email. Tus rutinas y registros se mantienen: es la misma cuenta.
                </p>
            </div>
            <Link href="/profile" className="btn-primary button-md">
                Vincular email
            </Link>
        </div>
    );
}
