import { normalizeName } from "../normalize";

describe("normalizeName", () => {
    it("lowercases and strips accents", () => {
        expect(normalizeName("Jamón y Queso")).toBe("jamon y queso");
        expect(normalizeName("Ñoquis")).toBe("noquis");
    });

    it("trims and collapses whitespace", () => {
        expect(normalizeName("  Arroz   blanco \n cocido ")).toBe("arroz blanco cocido");
    });

    it("returns an empty string for an empty name", () => {
        expect(normalizeName("   ")).toBe("");
    });
});
