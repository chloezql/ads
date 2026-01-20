import { describe, it, expect } from "vitest";
import {
  parseVisitorPreferences,
  mergePreferences,
  preferencesToDescription,
  type CustomerPreferences,
} from "./customer.server";

describe("customer.server", () => {
  describe("parseVisitorPreferences", () => {
    it("parses visitor data correctly", () => {
      const prefs = parseVisitorPreferences({
        recentlyViewed: ["prod1", "prod2"],
        viewedCategories: ["shoes", "clothing"],
        viewedTags: ["summer", "casual"],
        cartItems: ["Blue Sneakers"],
      });

      expect(prefs.favoriteCategories).toEqual(["shoes", "clothing"]);
      expect(prefs.recentlyViewedTags).toEqual(["summer", "casual"]);
      expect(prefs.customerSegment).toBe("anonymous");
    });

    it("handles empty data", () => {
      const prefs = parseVisitorPreferences({});

      expect(prefs.favoriteCategories).toEqual([]);
      expect(prefs.recentlyViewedTags).toEqual([]);
    });
  });

  describe("mergePreferences", () => {
    const customerPrefs: CustomerPreferences = {
      favoriteCategories: ["electronics", "accessories"],
      favoriteTags: ["premium", "new"],
      recentlyViewedTags: ["sale"],
      purchaseHistory: ["iPhone Case", "AirPods"],
      averageOrderValue: "high",
      totalOrders: 5,
      customerSegment: "loyal",
      customerTags: ["VIP"],
    };

    it("returns visitor prefs when customer prefs is null", () => {
      const visitorPrefs = {
        favoriteCategories: ["shoes"],
        recentlyViewedTags: ["running"],
      };

      const merged = mergePreferences(null, visitorPrefs);

      expect(merged.favoriteCategories).toEqual(["shoes"]);
      expect(merged.customerSegment).toBe("anonymous");
    });

    it("merges customer and visitor preferences", () => {
      const visitorPrefs = {
        recentlyViewedTags: ["running", "outdoor"],
        favoriteTags: ["fitness"],
      };

      const merged = mergePreferences(customerPrefs, visitorPrefs);

      expect(merged.favoriteCategories).toEqual(["electronics", "accessories"]);
      expect(merged.recentlyViewedTags).toContain("sale");
      expect(merged.recentlyViewedTags).toContain("running");
      expect(merged.customerSegment).toBe("loyal");
    });

    it("deduplicates merged tags", () => {
      const visitorPrefs = {
        recentlyViewedTags: ["sale", "new-item"], // "sale" is duplicate
        favoriteTags: ["premium"], // duplicate
      };

      const merged = mergePreferences(customerPrefs, visitorPrefs);

      const saleCount = merged.recentlyViewedTags.filter(t => t === "sale").length;
      expect(saleCount).toBe(1);
    });
  });

  describe("preferencesToDescription", () => {
    it("describes VIP customer correctly", () => {
      const prefs: CustomerPreferences = {
        favoriteCategories: ["electronics", "gadgets"],
        favoriteTags: [],
        recentlyViewedTags: ["smart-home"],
        purchaseHistory: ["Smart Speaker", "Tablet"],
        averageOrderValue: "premium",
        totalOrders: 15,
        customerSegment: "vip",
        customerTags: [],
      };

      const description = preferencesToDescription(prefs);

      expect(description).toContain("VIP");
      expect(description).toContain("luxury buyer");
      expect(description).toContain("electronics");
      expect(description).toContain("Smart Speaker");
    });

    it("describes anonymous visitor correctly", () => {
      const prefs: CustomerPreferences = {
        favoriteCategories: ["shoes"],
        favoriteTags: [],
        recentlyViewedTags: ["running"],
        purchaseHistory: [],
        averageOrderValue: "medium",
        totalOrders: 0,
        customerSegment: "anonymous",
        customerTags: [],
      };

      const description = preferencesToDescription(prefs);

      expect(description).toContain("browsing visitor");
      expect(description).toContain("shoes");
      expect(description).toContain("running");
    });

    it("describes budget-conscious customer", () => {
      const prefs: CustomerPreferences = {
        favoriteCategories: ["basics"],
        favoriteTags: [],
        recentlyViewedTags: [],
        purchaseHistory: [],
        averageOrderValue: "low",
        totalOrders: 2,
        customerSegment: "returning",
        customerTags: [],
      };

      const description = preferencesToDescription(prefs);

      expect(description).toContain("returning customer");
      expect(description).toContain("budget-conscious");
    });
  });
});


