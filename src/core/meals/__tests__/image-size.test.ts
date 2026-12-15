import { fitWithin } from "../image-size";

describe("fitWithin", () => {
    it("keeps an image whose long side already fits", () => {
        expect(fitWithin(800, 600, 1600)).toEqual({ width: 800, height: 600 });
        expect(fitWithin(1600, 1200, 1600)).toEqual({ width: 1600, height: 1200 });
    });

    it("scales a landscape image down so the long side is the cap", () => {
        expect(fitWithin(4000, 3000, 1600)).toEqual({ width: 1600, height: 1200 });
    });

    it("scales a portrait image down so the long side is the cap", () => {
        expect(fitWithin(3000, 4000, 1600)).toEqual({ width: 1200, height: 1600 });
    });

    it("rounds to whole pixels and never returns less than 1", () => {
        expect(fitWithin(5001, 3333, 1600)).toEqual({ width: 1600, height: 1066 });
        expect(fitWithin(10000, 1, 1600)).toEqual({ width: 1600, height: 1 });
    });

    it("returns an empty size for invalid dimensions", () => {
        expect(fitWithin(0, 100, 1600)).toEqual({ width: 0, height: 0 });
        expect(fitWithin(Number.NaN, 100, 1600)).toEqual({ width: 0, height: 0 });
    });
});
