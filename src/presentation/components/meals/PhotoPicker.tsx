"use client";

/**
 * Photo input: opens the camera on phones (`capture`) or the gallery. Shows a
 * preview of the chosen photo; the file itself is downscaled later.
 */

import { useEffect, useId, useRef, useState } from "react";
import { Camera } from "@phosphor-icons/react";

interface PhotoPickerProps {
    file: File | null;
    onChange: (file: File | null) => void;
    disabled?: boolean;
}

export default function PhotoPicker({ file, onChange, disabled = false }: PhotoPickerProps) {
    const inputId = useId();
    const inputRef = useRef<HTMLInputElement>(null);
    const [preview, setPreview] = useState<string | null>(null);

    useEffect(() => {
        if (!file) return;
        const url = URL.createObjectURL(file);
        // Only the object URL of the current file is alive; it is a browser resource, not React state.
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setPreview(url);
        return () => {
            URL.revokeObjectURL(url);
            setPreview(null);
        };
    }, [file]);

    return (
        <div className="flex flex-col gap-3">
            <input
                ref={inputRef}
                id={inputId}
                type="file"
                accept="image/*"
                capture="environment"
                disabled={disabled}
                onChange={(e) => onChange(e.target.files?.[0] ?? null)}
                className="sr-only"
                aria-label="Foto de la comida"
            />
            {file && preview ? (
                // A blob URL cannot go through next/image.
                // eslint-disable-next-line @next/next/no-img-element
                <img src={preview} alt="Vista previa de tu comida" className="max-h-72 w-full rounded-2xl border border-surface-border object-cover" />
            ) : (
                <div className="flex h-40 flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-surface-border bg-surface-raised text-text-muted">
                    <Camera size={32} weight="bold" aria-hidden="true" />
                    <p className="body-6">Todavía no hay foto</p>
                </div>
            )}
            <button
                type="button"
                onClick={() => inputRef.current?.click()}
                disabled={disabled}
                className="btn-secondary button-md"
            >
                <Camera size={20} weight="bold" aria-hidden="true" />
                {file ? "Cambiar foto" : "Sacá una foto"}
            </button>
        </div>
    );
}
