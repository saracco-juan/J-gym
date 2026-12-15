import { DEFAULT_FALLBACK_MODEL, DEFAULT_PRIMARY_MODEL, readGeminiSettings } from "../geminiConfig";

describe("readGeminiSettings", () => {
    it("is null without a key, even with models set", () => {
        expect(readGeminiSettings({})).toBeNull();
        expect(readGeminiSettings({ GEMINI_API_KEY: "   ", GEMINI_MODEL_PRIMARY: "x" })).toBeNull();
    });

    it("uses the default model ids when none are set", () => {
        expect(readGeminiSettings({ GEMINI_API_KEY: "k" })).toEqual({
            apiKey: "k",
            primaryModel: DEFAULT_PRIMARY_MODEL,
            fallbackModel: DEFAULT_FALLBACK_MODEL,
        });
        expect(DEFAULT_PRIMARY_MODEL).toBe("gemini-3.5-flash-lite");
        expect(DEFAULT_FALLBACK_MODEL).toBe("gemini-3.1-flash-lite");
    });

    it("reads overrides, trimmed, and ignores blank ones", () => {
        expect(
            readGeminiSettings({ GEMINI_API_KEY: " k ", GEMINI_MODEL_PRIMARY: " a ", GEMINI_MODEL_FALLBACK: "" })
        ).toEqual({ apiKey: "k", primaryModel: "a", fallbackModel: DEFAULT_FALLBACK_MODEL });
    });
});
