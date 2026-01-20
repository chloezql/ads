import OpenAI from "openai";
import type { UserContext } from "./context.server";
import { contextToNaturalLanguage } from "./context.server";

let openaiClient: OpenAI | null = null;

export function getOpenAIClient(): OpenAI {
  if (!openaiClient) {
    openaiClient = new OpenAI({
      apiKey: process.env.OPENAI_API_KEY!,
    });
  }
  return openaiClient;
}

/**
 * Generate embedding vector for text using text-embedding-3-small
 */
export async function generateEmbedding(text: string): Promise<number[]> {
  const client = getOpenAIClient();
  
  const response = await client.embeddings.create({
    model: "text-embedding-3-small",
    input: text,
    dimensions: 1536,
  });

  return response.data[0].embedding;
}

/**
 * Generate a scene prompt based on comprehensive user context
 * Returns a short scene description for image generation
 */
export async function generateScenePrompt(params: {
  context: UserContext;
  productTitle: string;
  productDescription?: string;
  productTags?: string[];
}): Promise<string> {
  const client = getOpenAIClient();
  const { context, productTitle, productDescription, productTags } = params;

  // Build context description
  const contextDescription = contextToNaturalLanguage(context);

  // Build user preference context
  let preferenceContext = "";
  if (context.userPreferences) {
    const prefs = context.userPreferences;
    const parts: string[] = [];
    
    if (prefs.favoriteCategories.length > 0) {
      parts.push(`Customer typically buys: ${prefs.favoriteCategories.slice(0, 3).join(", ")}`);
    }
    if (prefs.purchaseHistory.length > 0) {
      parts.push(`Previous purchases include: ${prefs.purchaseHistory.slice(0, 3).join(", ")}`);
    }
    if (prefs.averageOrderValue) {
      parts.push(`Customer segment: ${prefs.averageOrderValue} value`);
    }
    
    if (parts.length > 0) {
      preferenceContext = `\n\nCustomer Profile:\n${parts.join("\n")}`;
    }
  }

  // Build weather context
  let weatherContext = "";
  if (context.weather) {
    weatherContext = `\nCurrent weather: ${context.weather.condition}, ${context.weather.temperature}`;
  }

  // Build location context
  let locationContext = "";
  if (context.city || context.country) {
    locationContext = `\nLocation: ${[context.city, context.region, context.country].filter(Boolean).join(", ")}`;
  }

  const systemPrompt = `You are an expert at creating evocative scene descriptions for product photography backgrounds.
Your task is to generate a single scene description (max 30 words) that:
1. Matches the user's current context (time, weather, season, campaign theme)
2. Appeals to the customer's preferences and purchase history
3. Enhances the product's appeal
4. Creates an emotional connection

Guidelines:
- Focus on atmosphere, lighting, colors, and environment
- Match the mood to the campaign and user context
- Consider the time of day for appropriate lighting
- Factor in weather and season for ambiance
- If it's a holiday period, incorporate subtle festive elements
- For returning customers, tailor to their style preferences
- Be specific but concise
- Output ONLY the scene description, no explanations

Examples:
- "Warm cozy living room, soft morning light through sheer curtains, minimalist scandinavian interior, coffee steam rising"
- "Vibrant summer beach sunset, golden hour lighting, tropical paradise, palm shadows"
- "Elegant holiday dinner table, candlelit ambiance, festive winter decorations, warm family gathering"
- "Rainy afternoon cafe window, moody urban aesthetic, neon reflections, indie atmosphere"
- "Luxury penthouse terrace, city skyline at dusk, sophisticated modern design"`;

  const userPrompt = `Product: ${productTitle}
${productDescription ? `Description: ${productDescription.slice(0, 200)}` : ""}
${productTags && productTags.length > 0 ? `Tags: ${productTags.slice(0, 5).join(", ")}` : ""}

User Context:
${contextDescription}${weatherContext}${locationContext}${preferenceContext}

Generate a scene description for the product background that resonates with this specific user:`;

  const response = await client.chat.completions.create({
    model: "gpt-4o-mini",
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: userPrompt },
    ],
    max_tokens: 80,
    temperature: 0.8, // Slightly higher for more creative outputs
  });

  const result = response.choices[0]?.message?.content?.trim();
  
  // Fallback based on context
  if (!result) {
    return generateFallbackPrompt(context);
  }

  return result;
}

/**
 * Generate a fallback prompt based on context without API call
 */
function generateFallbackPrompt(context: UserContext): string {
  const parts: string[] = [];

  // Time-based lighting
  const lightingMap = {
    morning: "soft morning light, warm sunrise tones",
    afternoon: "bright natural daylight, clean modern space",
    evening: "golden hour lighting, warm ambient glow",
    night: "cozy evening ambiance, soft lamp lighting",
  };
  parts.push(lightingMap[context.timeOfDay]);

  // Season-based environment
  const seasonMap = {
    spring: "fresh spring garden, blooming flowers",
    summer: "bright summer vibes, outdoor terrace",
    autumn: "cozy autumn interior, warm earth tones",
    winter: "cozy winter scene, warm fireplace glow",
  };
  parts.push(seasonMap[context.season]);

  // Weather influence
  if (context.weather) {
    const weatherMap = {
      sunny: "bright and cheerful",
      cloudy: "soft diffused lighting",
      rainy: "moody rainy day atmosphere, window reflections",
      snowy: "winter wonderland, frost-kissed",
      stormy: "dramatic stormy backdrop",
    };
    parts.push(weatherMap[context.weather.condition]);
  }

  // Holiday themes
  if (context.holiday) {
    const holidayMap: Record<string, string> = {
      christmas: "festive holiday decorations, Christmas tree lights",
      valentine: "romantic ambiance, red and pink accents",
      halloween: "mysterious autumn setting, subtle spooky vibes",
      thanksgiving: "warm family gathering, rustic table setting",
      easter: "spring garden, pastel colors",
      new_year: "celebration atmosphere, sparkle and glamour",
    };
    if (holidayMap[context.holiday]) {
      parts.push(holidayMap[context.holiday]);
    }
  }

  return parts.slice(0, 3).join(", ");
}

/**
 * Convert context to a string for embedding (for product matching)
 */
export function contextToEmbeddingText(context: Partial<UserContext>): string {
  const parts: string[] = [];

  // Campaign info (highest weight)
  if (context.utmCampaign) {
    parts.push(context.utmCampaign.replace(/_/g, " ").replace(/-/g, " "));
  }

  if (context.utmContent) {
    parts.push(context.utmContent.replace(/_/g, " ").replace(/-/g, " "));
  }

  // Source
  if (context.utmSource) {
    parts.push(`from ${context.utmSource}`);
  } else if (context.referrerDomain) {
    parts.push(context.referrerDomain);
  }

  // Time and season
  if (context.timeOfDay) {
    parts.push(`${context.timeOfDay} time`);
  }
  
  if (context.season) {
    parts.push(`${context.season} season`);
  }

  if (context.holiday) {
    parts.push(context.holiday.replace(/_/g, " "));
  }

  // Weather
  if (context.weather) {
    parts.push(`${context.weather.condition} weather`);
  }

  // User preferences for personalization
  if (context.userPreferences) {
    if (context.userPreferences.favoriteCategories.length > 0) {
      parts.push(...context.userPreferences.favoriteCategories.slice(0, 2));
    }
  }

  return parts.join(" ") || "general shopping";
}
