/**
 * Photo preparation in the browser: decode the picked file (honouring its EXIF
 * orientation), draw it on a canvas with the long side capped and export a
 * JPEG. The server only accepts small images, and a phone photo is several MB.
 */

import { fitWithin, MAX_IMAGE_SIDE } from "@/core/meals";

const QUALITY = 0.8;
// A second, smaller attempt when the first export is still too big for the API.
const FALLBACK = { side: 1200, quality: 0.65 };
const MAX_BYTES = 1.5 * 1024 * 1024;

type Drawable = { source: CanvasImageSource; width: number; height: number; release: () => void };

async function decode(file: File): Promise<Drawable> {
    if (typeof createImageBitmap === "function") {
        try {
            const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
            return { source: bitmap, width: bitmap.width, height: bitmap.height, release: () => bitmap.close() };
        } catch {
            // Fall back to an <img> element below.
        }
    }
    const url = URL.createObjectURL(file);
    try {
        const image = new Image();
        image.src = url;
        await image.decode();
        // Browsers apply the EXIF orientation to <img> by default.
        return { source: image, width: image.naturalWidth, height: image.naturalHeight, release: () => undefined };
    } finally {
        URL.revokeObjectURL(url);
    }
}

function toJpeg(drawable: Drawable, side: number, quality: number): Promise<Blob> {
    const { width, height } = fitWithin(drawable.width, drawable.height, side);
    if (width === 0 || height === 0) return Promise.reject(new Error("empty image"));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) return Promise.reject(new Error("no canvas"));
    // JPEG has no transparency: a PNG screenshot would turn black.
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, width, height);
    context.drawImage(drawable.source, 0, 0, width, height);
    return new Promise((resolve, reject) => {
        canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("encode failed"))), "image/jpeg", quality);
    });
}

/** Rejects when the file cannot be decoded as an image. */
export async function downscaleImage(file: File): Promise<Blob> {
    const drawable = await decode(file);
    try {
        const first = await toJpeg(drawable, MAX_IMAGE_SIDE, QUALITY);
        if (first.size <= MAX_BYTES) return first;
        return await toJpeg(drawable, FALLBACK.side, FALLBACK.quality);
    } finally {
        drawable.release();
    }
}
