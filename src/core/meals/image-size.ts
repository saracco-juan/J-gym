/** Photo size rules for the upload: the long side is capped, the ratio is kept. */

export const MAX_IMAGE_SIDE = 1600;

export interface ImageSize {
    width: number;
    height: number;
}

/** The size that fits `width` x `height` inside a `maxSide` square, in whole pixels. */
export function fitWithin(width: number, height: number, maxSide: number): ImageSize {
    if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
        return { width: 0, height: 0 };
    }
    const longSide = Math.max(width, height);
    if (longSide <= maxSide) return { width: Math.round(width), height: Math.round(height) };
    const ratio = maxSide / longSide;
    return {
        width: Math.max(1, Math.round(width * ratio)),
        height: Math.max(1, Math.round(height * ratio)),
    };
}
