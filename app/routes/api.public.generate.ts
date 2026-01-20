import type { LoaderFunctionArgs, ActionFunctionArgs } from "@remix-run/node";
import { json } from "@remix-run/node";
import { authenticate } from "~/shopify.server";
import { generateProductBackground } from "~/services/fal.server";
import { generateScenePrompt, generateEmbedding, contextToEmbeddingText } from "~/services/openai.server";
import { queryProductsByContext, getProductVector } from "~/services/pinecone.server";
import { getCachedImage, setCachedImage, generateContextHash } from "~/services/cache.server";
import { buildUserContext, type UserContext } from "~/services/context.server";
import { getCachedWeather } from "~/services/weather.server";
import { 
  getCustomerPreferencesFromStorefront, 
  parseVisitorPreferences, 
  mergePreferences,
  getCachedCustomerPreferences,
  cacheCustomerPreferences,
  preferencesToDescription,
} from "~/services/customer.server";
import prisma from "~/db.server";

/**
 * App Proxy endpoint for generating AI images
 * 
 * This endpoint is called by the Theme App Extension script
 * URL pattern: /apps/ai-visual/api/public/generate
 */

interface GenerateRequest {
  // Product info
  productId?: string;
  productHandle?: string;
  imageUrl: string;
  
  // UTM Parameters
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
  utmContent?: string;
  utmTerm?: string;
  
  // Referrer
  referrer?: string;
  referrerDomain?: string;
  
  // Time context (from client)
  timeOfDay?: string;
  dayOfWeek?: string;
  isWeekend?: boolean;
  clientTime?: string;
  timezone?: string;
  hour?: number;
  
  // Device
  deviceType?: string;
  screenWidth?: number;
  screenHeight?: number;
  language?: string;
  
  // Location (from client geolocation)
  latitude?: number;
  longitude?: number;
  
  // Cached weather from client
  cachedWeather?: {
    condition: string;
    temperature: string;
  };
  
  // User preferences
  userPreferences?: {
    viewedProducts?: string[];
    viewedCategories?: string[];
    viewedTags?: string[];
    cartItems?: Array<{ title: string; type?: string; vendor?: string }>;
    customerId?: string | null;
    customerAccessToken?: string | null;
    isLoggedIn?: boolean;
  };
  
  // Page info
  pageType: "home" | "product" | "collection" | "other";
  pageUrl?: string;
}

// CORS headers for App Proxy
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

export const loader = async ({ request }: LoaderFunctionArgs) => {
  // #region agent log
  fetch('http://127.0.0.1:7242/ingest/f2a6c172-03d6-48ac-92fd-449f4baadb99',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'api.public.generate.ts:loader:entry',message:'Loader called',data:{method:request.method,url:request.url},timestamp:Date.now(),sessionId:'debug-session',hypothesisId:'E'})}).catch(()=>{});
  // #endregion

  if (request.method === "OPTIONS") {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  const url = new URL(request.url);
  
  // Check for JSON data in query param (for App Proxy compatibility)
  const dataParam = url.searchParams.get('data');
  // #region agent log
  fetch('http://127.0.0.1:7242/ingest/f2a6c172-03d6-48ac-92fd-449f4baadb99',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'api.public.generate.ts:loader:dataCheck',message:'Checking data param',data:{hasDataParam:!!dataParam,dataParamLength:dataParam?.length,allParams:Array.from(url.searchParams.keys())},timestamp:Date.now(),sessionId:'debug-session',hypothesisId:'E'})}).catch(()=>{});
  // #endregion

  if (dataParam) {
    try {
      const params = JSON.parse(dataParam) as GenerateRequest;
      // #region agent log
      fetch('http://127.0.0.1:7242/ingest/f2a6c172-03d6-48ac-92fd-449f4baadb99',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'api.public.generate.ts:loader:parsedData',message:'Data param parsed',data:{hasImageUrl:!!params.imageUrl,pageType:params.pageType},timestamp:Date.now(),sessionId:'debug-session',hypothesisId:'E'})}).catch(()=>{});
      // #endregion
      return handleGenerate(request, params);
    } catch (e) {
      // #region agent log
      fetch('http://127.0.0.1:7242/ingest/f2a6c172-03d6-48ac-92fd-449f4baadb99',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'api.public.generate.ts:loader:parseError',message:'Failed to parse data param',data:{error:e instanceof Error ? e.message : String(e),dataParamPreview:dataParam?.substring(0,100)},timestamp:Date.now(),sessionId:'debug-session',hypothesisId:'E'})}).catch(()=>{});
      // #endregion
      return json({ error: "Invalid JSON in data param" }, { status: 400, headers: corsHeaders });
    }
  }
  
  const params = Object.fromEntries(url.searchParams);
  // #region agent log
  fetch('http://127.0.0.1:7242/ingest/f2a6c172-03d6-48ac-92fd-449f4baadb99',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'api.public.generate.ts:loader:fallback',message:'Using fallback params',data:{paramKeys:Object.keys(params)},timestamp:Date.now(),sessionId:'debug-session',hypothesisId:'E'})}).catch(()=>{});
  // #endregion
  return handleGenerate(request, params as unknown as GenerateRequest);
};

export const action = async ({ request }: ActionFunctionArgs) => {
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  const body = await request.json();
  return handleGenerate(request, body as GenerateRequest);
};

async function handleGenerate(request: Request, params: GenerateRequest) {
  const startTime = Date.now();
  
  try {
    // Authenticate the App Proxy request
    const { shop } = await authenticate.public.appProxy(request);
    
    if (!shop) {
      return json(
        { error: "Unauthorized" },
        { status: 401, headers: corsHeaders }
      );
    }

    const shopDomain = shop;

    // Validate required fields
    if (!params.imageUrl) {
      return json(
        { error: "imageUrl is required" },
        { status: 400, headers: corsHeaders }
      );
    }

    // Get user agent from request
    const userAgent = request.headers.get("user-agent") || "";

    // Fetch weather if location is provided
    let weather = params.cachedWeather as UserContext["weather"] | undefined;
    if (!weather && params.latitude && params.longitude) {
      try {
        const weatherData = await getCachedWeather(params.latitude, params.longitude);
        if (weatherData) {
          weather = {
            condition: weatherData.condition,
            temperature: weatherData.temperature,
          };
        }
      } catch (e) {
        console.error("Weather fetch error:", e);
      }
    }

    // Get customer preferences
    let customerPrefs = null;
    let customerSegment = "anonymous";
    
    if (params.userPreferences?.customerId) {
      const customerId = params.userPreferences.customerId;
      
      // Try cached preferences first
      customerPrefs = await getCachedCustomerPreferences(customerId, shopDomain);
      
      // If not cached and we have access token, fetch from Storefront API
      if (!customerPrefs && params.userPreferences.customerAccessToken) {
        // Get shop's Storefront API token
        const shopSettings = await prisma.shopSettings.findUnique({
          where: { shopDomain },
        });
        
        if (shopSettings?.storefrontAccessToken) {
          customerPrefs = await getCustomerPreferencesFromStorefront(
            shopDomain,
            shopSettings.storefrontAccessToken,
            params.userPreferences.customerAccessToken
          );
          
          // Cache the preferences for future requests
          if (customerPrefs) {
            await cacheCustomerPreferences(customerId, shopDomain, customerPrefs);
          }
        }
      }
      
      if (customerPrefs) {
        customerSegment = customerPrefs.customerSegment;
      }
    }
    
    // Parse visitor preferences from request
    const visitorPrefs = parseVisitorPreferences({
      recentlyViewed: params.userPreferences?.viewedProducts,
      cartItems: params.userPreferences?.cartItems?.map(item => item.title),
      viewedCategories: params.userPreferences?.viewedCategories,
      viewedTags: params.userPreferences?.viewedTags,
    });

    // Merge customer and visitor preferences
    const mergedPreferences = mergePreferences(customerPrefs, visitorPrefs);

    // Build comprehensive user context
    const context = buildUserContext({
      utmSource: params.utmSource,
      utmMedium: params.utmMedium,
      utmCampaign: params.utmCampaign,
      utmContent: params.utmContent,
      referrer: params.referrer,
      userAgent,
      timezone: params.timezone,
      weather,
      userPreferences: mergedPreferences.favoriteCategories.length > 0 ? {
        favoriteCategories: mergedPreferences.favoriteCategories,
        recentlyViewedTags: mergedPreferences.recentlyViewedTags,
        purchaseHistory: mergedPreferences.purchaseHistory,
        averageOrderValue: mergedPreferences.averageOrderValue,
      } : undefined,
      clientTime: params.clientTime,
    });

    // Determine product info based on page type
    let productMetadata;
    let productId = params.productId || "";

    if (params.pageType === "product" && (params.productId || params.productHandle)) {
      // Product detail page - get specific product
      if (params.productId) {
        productMetadata = await getProductVector(params.productId, shopDomain);
      }
    } else if (params.pageType === "home") {
      // Home page - match product based on context
      const contextText = contextToEmbeddingText(context);
      const contextEmbedding = await generateEmbedding(contextText);
      const matches = await queryProductsByContext(contextEmbedding, shopDomain, 1);
      
      if (matches.length > 0) {
        productMetadata = matches[0];
        productId = productMetadata.productId;
      }
    }

    // Generate context hash for caching
    const contextHash = generateContextHash(context, productId);

    // Check cache first
    const cached = await getCachedImage(productId, contextHash);
    if (cached) {
      console.log(`[Generate] Cache hit for product ${productId} (${Date.now() - startTime}ms)`);
      return json(
        {
          success: true,
          imageUrl: cached.imageUrl,
          prompt: cached.prompt,
          cached: true,
          weather,
          customerSegment,
          processingTime: Date.now() - startTime,
        },
        { headers: corsHeaders }
      );
    }

    // Generate scene prompt using OpenAI with full context
    const scenePrompt = await generateScenePrompt({
      context,
      productTitle: productMetadata?.title || "Product",
      productDescription: productMetadata?.description,
      productTags: productMetadata?.tags,
    });

    console.log(`[Generate] Scene prompt: ${scenePrompt}`);
    console.log(`[Generate] Customer: ${preferencesToDescription(mergedPreferences)}`);

    // #region agent log
    fetch('http://127.0.0.1:7242/ingest/f2a6c172-03d6-48ac-92fd-449f4baadb99',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'api.public.generate.ts:beforeFalCall',message:'About to call fal.ai',data:{imageUrl:params.imageUrl,promptLength:scenePrompt.length,scenePromptPreview:scenePrompt.substring(0,100)},timestamp:Date.now(),sessionId:'debug-session',hypothesisId:'C'})}).catch(()=>{});
    // #endregion

    // Generate image using fal.ai
    let result;
    try {
      result = await generateProductBackground({
        imageUrl: params.imageUrl,
        prompt: scenePrompt,
      });
      // #region agent log
      fetch('http://127.0.0.1:7242/ingest/f2a6c172-03d6-48ac-92fd-449f4baadb99',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'api.public.generate.ts:afterFalCall',message:'fal.ai call completed',data:{hasImageUrl:!!result?.imageUrl,seed:result?.seed},timestamp:Date.now(),sessionId:'debug-session',hypothesisId:'C-D'})}).catch(()=>{});
      // #endregion
    } catch (falError) {
      // #region agent log
      fetch('http://127.0.0.1:7242/ingest/f2a6c172-03d6-48ac-92fd-449f4baadb99',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'api.public.generate.ts:falError',message:'fal.ai call failed',data:{error:falError instanceof Error ? falError.message : String(falError)},timestamp:Date.now(),sessionId:'debug-session',hypothesisId:'C'})}).catch(()=>{});
      // #endregion
      throw falError;
    }

    // Cache the result
    await setCachedImage(productId, contextHash, {
      imageUrl: result.imageUrl,
      prompt: scenePrompt,
      createdAt: Date.now(),
      context: {
        timeOfDay: context.timeOfDay,
        season: context.season,
        weather: context.weather?.condition,
      },
    });

    const processingTime = Date.now() - startTime;
    console.log(`[Generate] Generated image for product ${productId} (${processingTime}ms)`);

    return json(
      {
        success: true,
        imageUrl: result.imageUrl,
        prompt: scenePrompt,
        cached: false,
        weather,
        customerSegment,
        processingTime,
        context: {
          timeOfDay: context.timeOfDay,
          season: context.season,
          holiday: context.holiday,
          weather: context.weather?.condition,
        },
      },
      { headers: corsHeaders }
    );
  } catch (error) {
    console.error("[Generate] Error:", error);
    
    return json(
      {
        success: false,
        error: error instanceof Error ? error.message : "Unknown error",
        processingTime: Date.now() - startTime,
      },
      { status: 500, headers: corsHeaders }
    );
  }
}
