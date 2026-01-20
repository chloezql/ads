/**
 * Customer Preferences Service
 * 
 * Fetches and analyzes customer purchase history and preferences
 * Supports both Storefront API (for logged-in customers) and anonymous tracking
 */

import { getCustomerByAccessToken, type CustomerData, type CustomerPreferences as StorefrontPreferences } from "./storefront.server";
import prisma from "~/db.server";

export interface CustomerPreferences {
  favoriteCategories: string[];
  favoriteTags: string[];
  recentlyViewedTags: string[];
  purchaseHistory: string[];
  averageOrderValue: "low" | "medium" | "high" | "premium";
  totalOrders: number;
  customerSegment: "new" | "returning" | "loyal" | "vip" | "anonymous";
  customerTags: string[];
}

/**
 * Get customer preferences using Storefront API
 * Requires customer access token from the frontend
 */
export async function getCustomerPreferencesFromStorefront(
  shopDomain: string,
  storefrontAccessToken: string,
  customerAccessToken: string
): Promise<CustomerPreferences | null> {
  if (!customerAccessToken || !storefrontAccessToken) {
    return null;
  }

  try {
    const customerData = await getCustomerByAccessToken(
      shopDomain,
      storefrontAccessToken,
      customerAccessToken
    );

    if (!customerData) {
      return null;
    }

    return transformToPreferences(customerData);
  } catch (error) {
    console.error("Error fetching customer preferences:", error);
    return null;
  }
}

/**
 * Transform Storefront customer data to our preferences format
 */
function transformToPreferences(customer: CustomerData): CustomerPreferences {
  const prefs = customer.preferences;

  return {
    favoriteCategories: prefs.favoriteCategories,
    favoriteTags: prefs.favoriteTags,
    recentlyViewedTags: [], // Will be merged with visitor data
    purchaseHistory: prefs.purchasedProductTitles,
    averageOrderValue: prefs.averageOrderValue,
    totalOrders: prefs.totalOrders,
    customerSegment: prefs.customerSegment,
    customerTags: customer.tags,
  };
}

/**
 * Get anonymous visitor preferences from frontend data
 */
export function parseVisitorPreferences(data: {
  recentlyViewed?: string[];
  cartItems?: string[];
  viewedCategories?: string[];
  viewedTags?: string[];
}): Partial<CustomerPreferences> {
  return {
    recentlyViewedTags: data.viewedTags || data.viewedCategories || [],
    purchaseHistory: [], // Anonymous users don't have purchase history
    favoriteCategories: data.viewedCategories?.slice(0, 5) || [],
    favoriteTags: data.viewedTags?.slice(0, 10) || [],
    customerSegment: "anonymous",
  };
}

/**
 * Merge customer data with anonymous tracking data
 */
export function mergePreferences(
  customerPrefs: CustomerPreferences | null,
  visitorPrefs: Partial<CustomerPreferences>
): CustomerPreferences {
  if (!customerPrefs) {
    return {
      favoriteCategories: visitorPrefs.favoriteCategories || [],
      favoriteTags: visitorPrefs.favoriteTags || [],
      recentlyViewedTags: visitorPrefs.recentlyViewedTags || [],
      purchaseHistory: visitorPrefs.purchaseHistory || [],
      averageOrderValue: "medium",
      totalOrders: 0,
      customerSegment: "anonymous",
      customerTags: [],
    };
  }

  // Merge with priority to customer data, but include recent browsing
  return {
    ...customerPrefs,
    recentlyViewedTags: [
      ...new Set([
        ...customerPrefs.recentlyViewedTags,
        ...(visitorPrefs.recentlyViewedTags || []),
      ]),
    ].slice(0, 15),
    // Merge favorite tags with recently viewed
    favoriteTags: [
      ...new Set([
        ...customerPrefs.favoriteTags,
        ...(visitorPrefs.favoriteTags || []),
      ]),
    ].slice(0, 15),
  };
}

/**
 * Cache customer preferences to database for faster access
 * Called when we successfully fetch from Storefront API
 */
export async function cacheCustomerPreferences(
  customerId: string,
  shopDomain: string,
  preferences: CustomerPreferences
): Promise<void> {
  try {
    await prisma.customerPreference.upsert({
      where: {
        customerId_shopDomain: {
          customerId,
          shopDomain,
        },
      },
      update: {
        preferences: JSON.stringify(preferences),
        updatedAt: new Date(),
      },
      create: {
        customerId,
        shopDomain,
        preferences: JSON.stringify(preferences),
      },
    });
  } catch (error) {
    console.error("Error caching customer preferences:", error);
  }
}

/**
 * Get cached customer preferences from database
 */
export async function getCachedCustomerPreferences(
  customerId: string,
  shopDomain: string
): Promise<CustomerPreferences | null> {
  try {
    const cached = await prisma.customerPreference.findUnique({
      where: {
        customerId_shopDomain: {
          customerId,
          shopDomain,
        },
      },
    });

    if (!cached) {
      return null;
    }

    // Check if cache is still valid (24 hours)
    const cacheAge = Date.now() - cached.updatedAt.getTime();
    if (cacheAge > 24 * 60 * 60 * 1000) {
      return null; // Cache expired
    }

    return JSON.parse(cached.preferences) as CustomerPreferences;
  } catch (error) {
    console.error("Error getting cached preferences:", error);
    return null;
  }
}

/**
 * Convert preferences to natural language for prompt generation
 */
export function preferencesToDescription(prefs: CustomerPreferences): string {
  const parts: string[] = [];

  // Customer segment
  const segmentDescriptions: Record<string, string> = {
    new: "new customer",
    returning: "returning customer",
    loyal: "loyal customer",
    vip: "VIP customer",
    anonymous: "browsing visitor",
  };
  parts.push(segmentDescriptions[prefs.customerSegment] || "customer");

  // Spending tier
  if (prefs.averageOrderValue !== "medium") {
    const spendingDescriptions: Record<string, string> = {
      low: "budget-conscious",
      high: "quality-focused",
      premium: "luxury buyer",
    };
    if (spendingDescriptions[prefs.averageOrderValue]) {
      parts.push(spendingDescriptions[prefs.averageOrderValue]);
    }
  }

  // Favorite categories
  if (prefs.favoriteCategories.length > 0) {
    parts.push(`interested in ${prefs.favoriteCategories.slice(0, 3).join(", ")}`);
  }

  // Recent browsing
  if (prefs.recentlyViewedTags.length > 0) {
    parts.push(`recently browsed ${prefs.recentlyViewedTags.slice(0, 2).join(", ")}`);
  }

  // Purchase history
  if (prefs.purchaseHistory.length > 0) {
    parts.push(`previously purchased ${prefs.purchaseHistory.slice(0, 2).join(", ")}`);
  }

  return parts.join(", ");
}
