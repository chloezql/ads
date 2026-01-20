import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  getTimeOfDay,
  getSeason,
  detectHoliday,
  parseReferrerDomain,
  detectDeviceType,
  isNorthernHemisphere,
  buildUserContext,
  generateContextCacheKey,
  contextToNaturalLanguage,
} from "./context.server";

describe("context.server", () => {
  describe("getTimeOfDay", () => {
    it("returns morning for hours 5-11", () => {
      expect(getTimeOfDay(5)).toBe("morning");
      expect(getTimeOfDay(8)).toBe("morning");
      expect(getTimeOfDay(11)).toBe("morning");
    });

    it("returns afternoon for hours 12-16", () => {
      expect(getTimeOfDay(12)).toBe("afternoon");
      expect(getTimeOfDay(14)).toBe("afternoon");
      expect(getTimeOfDay(16)).toBe("afternoon");
    });

    it("returns evening for hours 17-20", () => {
      expect(getTimeOfDay(17)).toBe("evening");
      expect(getTimeOfDay(19)).toBe("evening");
      expect(getTimeOfDay(20)).toBe("evening");
    });

    it("returns night for hours 21-4", () => {
      expect(getTimeOfDay(21)).toBe("night");
      expect(getTimeOfDay(0)).toBe("night");
      expect(getTimeOfDay(4)).toBe("night");
    });
  });

  describe("getSeason", () => {
    it("returns correct season for northern hemisphere", () => {
      expect(getSeason(0, true)).toBe("winter");   // January
      expect(getSeason(3, true)).toBe("spring");   // April
      expect(getSeason(6, true)).toBe("summer");   // July
      expect(getSeason(9, true)).toBe("autumn");   // October
    });

    it("returns opposite season for southern hemisphere", () => {
      expect(getSeason(0, false)).toBe("summer");  // January
      expect(getSeason(6, false)).toBe("winter");  // July
    });
  });

  describe("detectHoliday", () => {
    it("detects Christmas", () => {
      const dec25 = new Date("2024-12-25");
      expect(detectHoliday(dec25)).toBe("christmas");
    });

    it("detects Valentine's Day", () => {
      const feb14 = new Date("2024-02-14");
      expect(detectHoliday(feb14)).toBe("valentine");
    });

    it("detects Halloween", () => {
      const oct31 = new Date("2024-10-31");
      expect(detectHoliday(oct31)).toBe("halloween");
    });

    it("detects Black Friday", () => {
      const nov29 = new Date("2024-11-29");
      expect(detectHoliday(nov29)).toBe("black_friday");
    });

    it("returns undefined for non-holiday dates", () => {
      const aug15 = new Date("2024-08-15");
      expect(detectHoliday(aug15)).toBeUndefined();
    });
  });

  describe("parseReferrerDomain", () => {
    it("extracts domain from URL", () => {
      expect(parseReferrerDomain("https://www.instagram.com/p/123")).toBe("instagram.com");
      expect(parseReferrerDomain("https://facebook.com/ads/123")).toBe("facebook.com");
    });

    it("removes www prefix", () => {
      expect(parseReferrerDomain("https://www.google.com/search")).toBe("google.com");
    });

    it("returns empty string for invalid URLs", () => {
      expect(parseReferrerDomain("")).toBe("");
      expect(parseReferrerDomain("not-a-url")).toBe("");
    });
  });

  describe("detectDeviceType", () => {
    it("detects mobile devices", () => {
      expect(detectDeviceType("Mozilla/5.0 (iPhone; CPU iPhone OS 14_0 like Mac OS X)")).toBe("mobile");
      expect(detectDeviceType("Mozilla/5.0 (Linux; Android 10; SM-G975F)")).toBe("mobile");
    });

    it("detects tablets", () => {
      expect(detectDeviceType("Mozilla/5.0 (iPad; CPU OS 14_0 like Mac OS X)")).toBe("tablet");
    });

    it("detects desktop", () => {
      expect(detectDeviceType("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)")).toBe("desktop");
      expect(detectDeviceType("Mozilla/5.0 (Windows NT 10.0; Win64; x64)")).toBe("desktop");
    });
  });

  describe("isNorthernHemisphere", () => {
    it("returns true for northern countries", () => {
      expect(isNorthernHemisphere("US")).toBe(true);
      expect(isNorthernHemisphere("CN")).toBe(true);
      expect(isNorthernHemisphere("JP")).toBe(true);
    });

    it("returns false for southern countries", () => {
      expect(isNorthernHemisphere("AU")).toBe(false);
      expect(isNorthernHemisphere("NZ")).toBe(false);
      expect(isNorthernHemisphere("BR")).toBe(false);
    });

    it("defaults to true for undefined", () => {
      expect(isNorthernHemisphere(undefined)).toBe(true);
    });
  });

  describe("buildUserContext", () => {
    it("builds context with all parameters", () => {
      const context = buildUserContext({
        utmSource: "instagram",
        utmCampaign: "holiday_sale",
        referrer: "https://instagram.com/stories",
        userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 14_0 like Mac OS X)",
        clientTime: "2024-12-20T10:30:00Z",
        weather: { condition: "sunny", temperature: "warm" },
      });

      expect(context.utmSource).toBe("instagram");
      expect(context.utmCampaign).toBe("holiday_sale");
      expect(context.referrerDomain).toBe("instagram.com");
      expect(context.deviceType).toBe("mobile");
      expect(context.timeOfDay).toBe("morning");
      expect(context.season).toBe("winter");
      expect(context.holiday).toBe("christmas");
      expect(context.weather?.condition).toBe("sunny");
    });

    it("uses server time when clientTime not provided", () => {
      const context = buildUserContext({});
      expect(context.timeOfDay).toBeDefined();
      expect(context.season).toBeDefined();
    });
  });

  describe("generateContextCacheKey", () => {
    it("generates consistent cache keys", () => {
      const context = buildUserContext({
        utmCampaign: "test",
        utmSource: "facebook",
      });

      const key1 = generateContextCacheKey(context, "product123");
      const key2 = generateContextCacheKey(context, "product123");

      expect(key1).toBe(key2);
    });

    it("generates different keys for different contexts", () => {
      const context1 = buildUserContext({ utmCampaign: "campaign1" });
      const context2 = buildUserContext({ utmCampaign: "campaign2" });

      const key1 = generateContextCacheKey(context1, "product123");
      const key2 = generateContextCacheKey(context2, "product123");

      expect(key1).not.toBe(key2);
    });

    it("generates different keys for different products", () => {
      const context = buildUserContext({ utmCampaign: "test" });

      const key1 = generateContextCacheKey(context, "product1");
      const key2 = generateContextCacheKey(context, "product2");

      expect(key1).not.toBe(key2);
    });
  });

  describe("contextToNaturalLanguage", () => {
    it("converts context to readable description", () => {
      const context = buildUserContext({
        utmCampaign: "holiday_sale",
        utmSource: "instagram",
        clientTime: "2024-12-20T18:00:00Z",
        weather: { condition: "snowy", temperature: "cold" },
      });

      const description = contextToNaturalLanguage(context);

      expect(description).toContain("holiday sale");
      expect(description).toContain("instagram");
      expect(description).toContain("evening");
      expect(description).toContain("winter");
      expect(description).toContain("snowy");
    });
  });
});


