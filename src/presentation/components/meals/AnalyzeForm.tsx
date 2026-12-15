"use client";

/**
 * Photo analysis step: photo, optional description, the fat question and the
 * "Analizar" button. While the request runs (up to about a minute) it shows
 * that it is working. A failed analysis explains why and offers a way out
 * (manual entry, reusing a meal, linking an email).
 */

import { useState } from "react";
import Link from "next/link";
import { CircleNotch } from "@phosphor-icons/react";
import { DESCRIPTION_MAX_LENGTH, type AnalyzeMealResult, type FatAnswer } from "@/core/nutrition";
import type { AnalyzeFailureCode } from "@/infrastructure/meals/analyzeMealPhoto";
import { requestMealAnalysis } from "@/infrastructure/meals/mealsRuntime";
import OfflineNotice from "@/presentation/components/sync/OfflineNotice";
import { describeAnalyzeFailure } from "./analyzeMessages";
import { downscaleImage } from "./imageDownscale";
import FatQuestion from "./FatQuestion";
import PhotoPicker from "./PhotoPicker";
import PrivacyNotice from "./PrivacyNotice";

type Analysis = Extract<AnalyzeMealResult, { ok: true }>;

interface AnalyzeFormProps {
    online: boolean;
    remaining: number | null;
    onAnalyzed: (analysis: Analysis, fat: FatAnswer) => void;
    /** Keeps the screen's counter current (also after a failure). */
    onRemaining: (remaining: number) => void;
    onManual: (fat: FatAnswer | null) => void;
    onReuse: () => void;
}

const DECODE_ERROR = "No pudimos leer esa imagen. Probá con otra foto.";

export default function AnalyzeForm({ online, remaining, onAnalyzed, onRemaining, onManual, onReuse }: AnalyzeFormProps) {
    const [file, setFile] = useState<File | null>(null);
    const [description, setDescription] = useState("");
    const [fat, setFat] = useState<FatAnswer | null>(null);
    const [busy, setBusy] = useState(false);
    const [failure, setFailure] = useState<{ code: AnalyzeFailureCode | "decode" } | null>(null);

    const noneLeft = remaining === 0;
    const canSubmit = file !== null && fat !== null && online && !busy && !noneLeft;

    const submit = async () => {
        if (!file || !fat) return;
        setBusy(true);
        setFailure(null);
        let image: Blob;
        try {
            image = await downscaleImage(file);
        } catch {
            setFailure({ code: "decode" });
            setBusy(false);
            return;
        }
        const result = await requestMealAnalysis({ image, description, fat });
        setBusy(false);
        if (result.remaining !== undefined) onRemaining(result.remaining);
        if (result.ok) onAnalyzed(result, fat);
        else setFailure({ code: result.error });
    };

    const view = failure && failure.code !== "decode" ? describeAnalyzeFailure(failure.code) : null;

    return (
        <div className="flex flex-col gap-4">
            <PrivacyNotice />
            <PhotoPicker file={file} onChange={setFile} disabled={busy} />

            <div className="flex flex-col gap-2">
                <label htmlFor="meal-description" className="body-5 text-text-primary">
                    Descripción (opcional)
                </label>
                <input
                    id="meal-description"
                    type="text"
                    value={description}
                    maxLength={DESCRIPTION_MAX_LENGTH}
                    onChange={(e) => setDescription(e.target.value)}
                    disabled={busy}
                    placeholder="Ej: milanesa de pollo al horno con puré"
                    autoComplete="off"
                    className="field"
                />
            </div>

            <FatQuestion value={fat} onChange={setFat} disabled={busy} />

            {failure && (
                <div role="alert" className="flex flex-col gap-3 rounded-xl border border-danger-border bg-danger-soft px-4 py-3">
                    <p className="body-6 text-danger-text">{view ? view.message : DECODE_ERROR}</p>
                    {view && (view.offerManual || view.offerReuse || view.offerLinkEmail) && (
                        <div className="flex flex-wrap gap-2">
                            {view.offerReuse && (
                                <button type="button" onClick={onReuse} className="btn-secondary button-sm">
                                    Repetir una comida
                                </button>
                            )}
                            {view.offerManual && (
                                <button type="button" onClick={() => onManual(fat)} className="btn-secondary button-sm">
                                    Cargar a mano
                                </button>
                            )}
                            {view.offerLinkEmail && (
                                <Link href="/profile" className="btn-secondary button-sm">
                                    Vincular email
                                </Link>
                            )}
                        </div>
                    )}
                </div>
            )}

            {busy && (
                <p role="status" className="body-6 pulse-soft flex items-center gap-2 text-text-secondary">
                    <CircleNotch size={20} weight="bold" aria-hidden="true" />
                    Analizando tu comida. Puede tardar hasta un minuto.
                </p>
            )}
            {!online && <OfflineNotice text="Necesitás conexión" />}
            {noneLeft && !failure && <p className="body-6 text-text-secondary">Ya usaste los 7 análisis de hoy. Mañana se renuevan.</p>}

            <button
                type="button"
                onClick={() => void submit()}
                disabled={!canSubmit}
                aria-busy={busy}
                className="btn-primary w-full button-md"
            >
                {busy ? "Analizando…" : "Analizar"}
            </button>
            {file === null || fat === null ? (
                <p className="caption-5 text-text-muted">Elegí una foto y respondé la pregunta para analizar.</p>
            ) : null}
        </div>
    );
}
