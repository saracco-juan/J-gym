"use client";

/**
 * MealsScreen: the meals flow for an email account. One screen with three
 * steps: home (day total and meals), photo analysis and review. Saving is
 * online only and happens through `useMealsData`.
 */

import { useState } from "react";
import { fatAnswerToIngredient, type FatAnswer } from "@/core/nutrition";
import { linesFromAnalysis, type ReviewLine } from "@/core/meals";
import BackButton from "@/presentation/components/ui/BackButton";
import { useOnline } from "@/presentation/components/sync/useOnline";
import AnalyzeForm from "./AnalyzeForm";
import MealsHome from "./MealsHome";
import MealsSkeleton from "./MealsSkeleton";
import { MealsLoadError } from "./MealsStatus";
import ReuseSheet from "./ReuseSheet";
import ReviewEditor, { type ReviewStart } from "./ReviewEditor";
import { useMealsData } from "./useMealsData";

type Step = { kind: "home" } | { kind: "analyze" } | { kind: "review"; start: ReviewStart; token: number };

const TITLES = { home: "Comidas", analyze: "Analizar una foto", review: "Revisá la comida" } as const;
const MANUAL_NOTICE = "Cargá los alimentos y el peso de cada uno. Las kcal se calculan con la tabla de alimentos.";

function manualStart(fat: FatAnswer | null, notice: string): ReviewStart {
    const fatLine = fat ? fatAnswerToIngredient(fat) : null;
    const lines: ReviewLine[] = fatLine ? [{ id: crypto.randomUUID(), ingredient: fatLine, userDefined: false }] : [];
    return { source: "manual", name: "", lines, notice };
}

export default function MealsScreen({ userId }: { userId: string }) {
    const online = useOnline();
    const data = useMealsData(userId);
    const [step, setStep] = useState<Step>({ kind: "home" });
    const [reuseOpen, setReuseOpen] = useState(false);

    const home = () => setStep({ kind: "home" });
    const review = (start: ReviewStart) => setStep((s) => ({ kind: "review", start, token: (s.kind === "review" ? s.token : 0) + 1 }));
    const { state } = data;

    return (
        <div className="flex flex-col gap-4 px-4 py-4">
            <div className="flex flex-col gap-2">
                <BackButton onBack={step.kind === "home" ? undefined : home} />
                <h1 className="heading-5 text-text-primary">{TITLES[step.kind]}</h1>
            </div>

            {state.status === "loading" && <MealsSkeleton />}
            {state.status === "error" && <MealsLoadError reason={state.reason} onRetry={() => void data.reload()} />}

            {state.status === "ready" && step.kind === "home" && (
                <MealsHome
                    today={state.today}
                    remaining={state.remaining}
                    online={online}
                    onAnalyze={() => setStep({ kind: "analyze" })}
                    onReuse={() => setReuseOpen(true)}
                    onManual={() => review(manualStart(null, MANUAL_NOTICE))}
                    onDelete={data.remove}
                />
            )}

            {state.status === "ready" && step.kind === "analyze" && (
                <AnalyzeForm
                    online={online}
                    remaining={state.remaining}
                    onRemaining={data.setRemaining}
                    onAnalyzed={(analysis) =>
                        review({
                            source: "photo",
                            name: analysis.name,
                            lines: linesFromAnalysis(analysis.lines, () => crypto.randomUUID()),
                            notice: "Revisá lo que encontró la IA y corregí lo que haga falta antes de guardar.",
                        })
                    }
                    onManual={(fat) => review(manualStart(fat, MANUAL_NOTICE))}
                    onReuse={() => setReuseOpen(true)}
                />
            )}

            {state.status === "ready" && step.kind === "review" && (
                <ReviewEditor
                    key={step.token}
                    start={step.start}
                    online={online}
                    onSave={async (entry) => {
                        const message = await data.save(entry);
                        if (!message) home();
                        return message;
                    }}
                />
            )}

            {state.status === "ready" && reuseOpen && (
                <ReuseSheet
                    meals={state.reusable}
                    online={online}
                    onReuse={async (meal) => {
                        const message = await data.reuse(meal);
                        if (!message) home();
                        return message;
                    }}
                    onClose={() => setReuseOpen(false)}
                />
            )}
        </div>
    );
}
