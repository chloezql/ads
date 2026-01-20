import { describe, it, expect, vi, beforeEach } from "vitest";
import { generateSimpleContextHash } from "./cache.server";

describe("cache.server", () => {
  describe("generateSimpleContextHash", () => {
    it("generates consistent hash for same inputs", () => {
      const hash1 = generateSimpleContextHash({
        productId: "123",
        utmCampaign: "holiday",
        utmSource: "instagram",
      });

      const hash2 = generateSimpleContextHash({
        productId: "123",
        utmCampaign: "holiday",
        utmSource: "instagram",
      });

      expect(hash1).toBe(hash2);
    });

    it("generates different hash for different inputs", () => {
      const hash1 = generateSimpleContextHash({
        productId: "123",
        utmCampaign: "holiday",
      });

      const hash2 = generateSimpleContextHash({
        productId: "123",
        utmCampaign: "summer",
      });

      expect(hash1).not.toBe(hash2);
    });

    it("extracts domain from referrer URL", () => {
      const hash1 = generateSimpleContextHash({
        productId: "123",
        referrer: "https://instagram.com/stories/123",
      });

      const hash2 = generateSimpleContextHash({
        productId: "123",
        referrer: "https://instagram.com/reels/456",
      });

      // Same domain should produce same hash
      expect(hash1).toBe(hash2);
    });

    it("removes www from referrer domain", () => {
      const hash1 = generateSimpleContextHash({
        productId: "123",
        referrer: "https://www.instagram.com/page",
      });

      const hash2 = generateSimpleContextHash({
        productId: "123",
        referrer: "https://instagram.com/page",
      });

      expect(hash1).toBe(hash2);
    });

    it("handles empty/undefined values", () => {
      const hash = generateSimpleContextHash({
        productId: "123",
      });

      expect(hash).toBeDefined();
      expect(typeof hash).toBe("string");
      expect(hash.length).toBe(32); // MD5 hash length
    });

    it("ignores utm_medium in hash (doesn't affect scene)", () => {
      const hash1 = generateSimpleContextHash({
        productId: "123",
        utmCampaign: "holiday",
        utmMedium: "cpc",
      });

      const hash2 = generateSimpleContextHash({
        productId: "123",
        utmCampaign: "holiday",
        utmMedium: "social",
      });

      // utm_medium should not affect the hash
      expect(hash1).toBe(hash2);
    });
  });
});


