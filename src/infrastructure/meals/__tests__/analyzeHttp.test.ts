import { MAX_IMAGE_BYTES, parseAnalyzeForm, statusForError, type ApiErrorCode } from "../analyzeHttp";

function form(fields: Record<string, string | File>): FormData {
    const data = new FormData();
    for (const [key, value] of Object.entries(fields)) data.append(key, value);
    return data;
}

const jpeg = (size = 3, type = "image/jpeg") => new File([new Uint8Array(size).fill(65)], "meal.jpg", { type });

describe("parseAnalyzeForm", () => {
    it("accepts a jpeg and a valid fat answer, encoding the image as base64", async () => {
        const result = await parseAnalyzeForm(form({ image: jpeg(3), fat: "tbsp" }));
        expect(result).toEqual({
            ok: true,
            input: { imageBase64: "QUFB", mimeType: "image/jpeg", fat: "tbsp" },
        });
    });

    it("trims the description and drops it when blank", async () => {
        const withText = await parseAnalyzeForm(form({ image: jpeg(), fat: "none", description: "  milanesa  " }));
        expect(withText.ok && withText.input.description).toBe("milanesa");
        const blank = await parseAnalyzeForm(form({ image: jpeg(), fat: "none", description: "   " }));
        expect(blank.ok && "description" in blank.input).toBe(false);
    });

    it.each(["image/png", "image/webp"])("accepts %s", async (type) => {
        const result = await parseAnalyzeForm(form({ image: jpeg(3, type), fat: "none" }));
        expect(result.ok).toBe(true);
    });

    it("rejects a missing image", async () => {
        expect(await parseAnalyzeForm(form({ fat: "none" }))).toEqual({ ok: false, field: "image" });
    });

    it("rejects an image sent as plain text", async () => {
        expect(await parseAnalyzeForm(form({ image: "abc", fat: "none" }))).toEqual({ ok: false, field: "image" });
    });

    it("rejects an empty file", async () => {
        expect(await parseAnalyzeForm(form({ image: jpeg(0), fat: "none" }))).toEqual({ ok: false, field: "image" });
    });

    it("rejects an unsupported type", async () => {
        const result = await parseAnalyzeForm(form({ image: jpeg(3, "image/gif"), fat: "none" }));
        expect(result).toEqual({ ok: false, field: "image" });
    });

    it("rejects an image over 2 MB and accepts exactly 2 MB", async () => {
        const over = await parseAnalyzeForm(form({ image: jpeg(MAX_IMAGE_BYTES + 1), fat: "none" }));
        expect(over).toEqual({ ok: false, field: "image" });
        const exact = await parseAnalyzeForm(form({ image: jpeg(MAX_IMAGE_BYTES), fat: "none" }));
        expect(exact.ok).toBe(true);
    });

    it.each([[{}], [{ fat: "lots" }], [{ fat: "" }]])("rejects an invalid fat answer %j", async (extra) => {
        expect(await parseAnalyzeForm(form({ image: jpeg(), ...extra }))).toEqual({ ok: false, field: "fat" });
    });

    it("rejects a description sent as a file", async () => {
        const result = await parseAnalyzeForm(form({ image: jpeg(), fat: "none", description: jpeg() }));
        expect(result).toEqual({ ok: false, field: "description" });
    });
});

describe("statusForError", () => {
    it.each<[ApiErrorCode, number]>([
        ["invalid_input", 400],
        ["unauthenticated", 401],
        ["anonymous_not_allowed", 403],
        ["daily_limit_reached", 429],
        ["analysis_failed", 502],
        ["models_unavailable", 503],
        ["service_not_configured", 500],
    ])("%s is HTTP %i", (code, status) => {
        expect(statusForError(code)).toBe(status);
    });
});
