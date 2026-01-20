/**
 * Context Analysis Service
 * 
 * Analyzes user context from multiple sources to generate relevant scene prompts
 */

export interface UserContext {
  // UTM Parameters
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
  utmContent?: string;
  
  // Referrer (domain only for caching)
  referrerDomain?: string;
  referrerFull?: string;
  
  // Time Context
  timeOfDay: "morning" | "afternoon" | "evening" | "night";
  dayOfWeek: string;
  isWeekend: boolean;
  
  // Seasonal Context
  season: "spring" | "summer" | "autumn" | "winter";
  holiday?: string; // e.g., "christmas", "valentine", "halloween"
  
  // Weather (if available)
  weather?: {
    condition: "sunny" | "cloudy" | "rainy" | "snowy" | "stormy";
    temperature: "hot" | "warm" | "cool" | "cold";
  };
  
  // Geographic
  country?: string;
  region?: string;
  city?: string;
  timezone?: string;
  
  // Device
  deviceType: "mobile" | "tablet" | "desktop";
  
  // User Behavior (from Shopify customer data)
  userPreferences?: {
    favoriteCategories: string[];
    recentlyViewedTags: string[];
    purchaseHistory: string[];
    averageOrderValue: "low" | "medium" | "high";
  };
}

/**
 * Get time of day based on hour
 */
export function getTimeOfDay(hour: number): UserContext["timeOfDay"] {
  if (hour >= 5 && hour < 12) return "morning";
  if (hour >= 12 && hour < 17) return "afternoon";
  if (hour >= 17 && hour < 21) return "evening";
  return "night";
}

/**
 * Get season based on month and hemisphere
 */
export function getSeason(month: number, isNorthernHemisphere: boolean = true): UserContext["season"] {
  // Months are 0-indexed
  const seasons: UserContext["season"][] = isNorthernHemisphere
    ? ["winter", "winter", "spring", "spring", "spring", "summer", "summer", "summer", "autumn", "autumn", "autumn", "winter"]
    : ["summer", "summer", "autumn", "autumn", "autumn", "winter", "winter", "winter", "spring", "spring", "spring", "summer"];
  
  return seasons[month];
}

/**
 * Detect current holiday based on date
 */
export function detectHoliday(date: Date): string | undefined {
  const month = date.getMonth(); // 0-indexed
  const day = date.getDate();
  
  // Major holidays (can be expanded)
  const holidays: Record<string, { month: number; dayStart: number; dayEnd: number }> = {
    "new_year": { month: 0, dayStart: 1, dayEnd: 7 },
    "valentine": { month: 1, dayStart: 10, dayEnd: 14 },
    "st_patrick": { month: 2, dayStart: 14, dayEnd: 17 },
    "easter": { month: 3, dayStart: 1, dayEnd: 20 }, // Approximate
    "mothers_day": { month: 4, dayStart: 8, dayEnd: 14 },
    "fathers_day": { month: 5, dayStart: 15, dayEnd: 21 },
    "independence_day": { month: 6, dayStart: 1, dayEnd: 4 },
    "halloween": { month: 9, dayStart: 20, dayEnd: 31 },
    "thanksgiving": { month: 10, dayStart: 20, dayEnd: 28 },
    "black_friday": { month: 10, dayStart: 24, dayEnd: 30 },
    "christmas": { month: 11, dayStart: 1, dayEnd: 26 },
    "boxing_day": { month: 11, dayStart: 26, dayEnd: 31 },
    "chinese_new_year": { month: 0, dayStart: 20, dayEnd: 31 }, // Approximate, varies
  };
  
  for (const [holiday, range] of Object.entries(holidays)) {
    if (month === range.month && day >= range.dayStart && day <= range.dayEnd) {
      return holiday;
    }
  }
  
  return undefined;
}

/**
 * Parse referrer to extract domain
 */
export function parseReferrerDomain(referrer: string): string {
  if (!referrer) return "";
  
  try {
    const url = new URL(referrer);
    // Return just the domain, e.g., "instagram.com"
    return url.hostname.replace("www.", "");
  } catch {
    return "";
  }
}

/**
 * Detect device type from user agent
 */
export function detectDeviceType(userAgent: string): UserContext["deviceType"] {
  const ua = userAgent.toLowerCase();
  
  if (/tablet|ipad|playbook|silk/i.test(ua)) {
    return "tablet";
  }
  
  if (/mobile|iphone|ipod|android|blackberry|opera mini|iemobile/i.test(ua)) {
    return "mobile";
  }
  
  return "desktop";
}

/**
 * Determine hemisphere from country code
 */
export function isNorthernHemisphere(countryCode?: string): boolean {
  const southernCountries = [
    "AU", "NZ", "ZA", "AR", "CL", "BR", "PE", "UY", "PY", "BO",
    "EC", "CO", "VE", "ID", "PG", "FJ", "NC"
  ];
  
  if (!countryCode) return true; // Default to northern
  return !southernCountries.includes(countryCode.toUpperCase());
}

/**
 * Build complete user context from request data
 */
export function buildUserContext(params: {
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
  utmContent?: string;
  referrer?: string;
  userAgent?: string;
  timezone?: string;
  country?: string;
  region?: string;
  city?: string;
  weather?: UserContext["weather"];
  userPreferences?: UserContext["userPreferences"];
  clientTime?: string; // ISO string from client
}): UserContext {
  // Use client time if provided, otherwise server time
  const now = params.clientTime ? new Date(params.clientTime) : new Date();
  const hour = now.getHours();
  const dayOfWeek = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][now.getDay()];
  const isWeekend = now.getDay() === 0 || now.getDay() === 6;
  
  const northern = isNorthernHemisphere(params.country);
  
  return {
    // UTM
    utmSource: params.utmSource,
    utmMedium: params.utmMedium,
    utmCampaign: params.utmCampaign,
    utmContent: params.utmContent,
    
    // Referrer
    referrerDomain: parseReferrerDomain(params.referrer || ""),
    referrerFull: params.referrer,
    
    // Time
    timeOfDay: getTimeOfDay(hour),
    dayOfWeek,
    isWeekend,
    
    // Season
    season: getSeason(now.getMonth(), northern),
    holiday: detectHoliday(now),
    
    // Weather (passed from client or external API)
    weather: params.weather,
    
    // Geographic
    country: params.country,
    region: params.region,
    city: params.city,
    timezone: params.timezone,
    
    // Device
    deviceType: detectDeviceType(params.userAgent || ""),
    
    // User Preferences
    userPreferences: params.userPreferences,
  };
}

/**
 * Generate cache key from context (normalized for better hit rate)
 */
export function generateContextCacheKey(context: UserContext, productId: string): string {
  // Only use stable, meaningful fields for caching
  const cacheableContext = {
    p: productId,
    // UTM (most important for campaign matching)
    c: context.utmCampaign || "",
    ct: context.utmContent || "",
    s: context.utmSource || "",
    // Referrer domain only (not full URL)
    r: context.referrerDomain || "",
    // Time bucket (not exact time)
    t: context.timeOfDay,
    // Season is stable
    sn: context.season,
    // Holiday if present
    h: context.holiday || "",
    // Weather condition (not temperature for more hits)
    w: context.weather?.condition || "",
    // Device type
    d: context.deviceType,
    // User preference categories (top 3)
    up: context.userPreferences?.favoriteCategories?.slice(0, 3).sort().join(",") || "",
  };
  
  return JSON.stringify(cacheableContext);
}

/**
 * Convert context to natural language for scene prompt generation
 */
export function contextToNaturalLanguage(context: UserContext): string {
  const parts: string[] = [];
  
  // Campaign context
  if (context.utmCampaign) {
    parts.push(`campaign: ${context.utmCampaign.replace(/_/g, " ").replace(/-/g, " ")}`);
  }
  
  if (context.utmContent) {
    parts.push(`theme: ${context.utmContent.replace(/_/g, " ")}`);
  }
  
  // Source
  if (context.utmSource) {
    parts.push(`from ${context.utmSource}`);
  } else if (context.referrerDomain) {
    parts.push(`from ${context.referrerDomain}`);
  }
  
  // Time context
  parts.push(`${context.timeOfDay} time`);
  
  if (context.isWeekend) {
    parts.push("weekend");
  }
  
  // Season and holiday
  parts.push(`${context.season} season`);
  
  if (context.holiday) {
    parts.push(`${context.holiday.replace(/_/g, " ")} holiday`);
  }
  
  // Weather
  if (context.weather) {
    parts.push(`${context.weather.condition} ${context.weather.temperature} weather`);
  }
  
  // Location
  if (context.city && context.country) {
    parts.push(`location: ${context.city}, ${context.country}`);
  } else if (context.country) {
    parts.push(`location: ${context.country}`);
  }
  
  // Device
  parts.push(`${context.deviceType} device`);
  
  // User preferences
  if (context.userPreferences) {
    if (context.userPreferences.favoriteCategories.length > 0) {
      parts.push(`user likes: ${context.userPreferences.favoriteCategories.slice(0, 3).join(", ")}`);
    }
    if (context.userPreferences.purchaseHistory.length > 0) {
      parts.push(`previously bought: ${context.userPreferences.purchaseHistory.slice(0, 3).join(", ")}`);
    }
  }
  
  return parts.join(", ");
}


