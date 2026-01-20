// force rebuild

/**
 * AI Ads Generator - Frontend Script
 * 
 * Collects comprehensive user context and requests AI-generated product backgrounds.
 * Context includes: UTM, referrer, time, weather, location, device, user preferences, purchase history
 */

(function () {
  'use strict';

  // Configuration
  const CONFIG = {
    appProxyPath: '/apps/ai-visual/generate',
    timeoutMs: 5000,
    loadingStyle: 'blur', // 'blur' | 'skeleton' | 'none'
    retryAttempts: 1,
    debug: false,
    enableWeather: true,
    enableGeolocation: true,
    trackViewing: true,
  };

  // Storage keys
  const STORAGE_KEYS = {
    viewedProducts: 'ai_visual_viewed_products',
    viewedCategories: 'ai_visual_viewed_categories',
    viewedTags: 'ai_visual_viewed_tags',
    lastWeather: 'ai_visual_weather',
    lastLocation: 'ai_visual_location',
  };

  // Utility functions
  const log = (...args) => {
    if (CONFIG.debug) {
      console.log('[AI Ads]', ...args);
    }
  };

  const error = (...args) => {
    console.error('[AI Ads]', ...args);
  };

  /**
   * Get data from localStorage safely
   */
  function getStoredData(key, defaultValue = null) {
    try {
      const data = localStorage.getItem(key);
      return data ? JSON.parse(data) : defaultValue;
    } catch {
      return defaultValue;
    }
  }

  /**
   * Store data to localStorage safely
   */
  function storeData(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // Storage might be full or disabled
    }
  }

  /**
   * Parse URL parameters (UTM)
   */
  function getUtmParams() {
    const params = new URLSearchParams(window.location.search);
    return {
      utmSource: params.get('utm_source') || '',
      utmMedium: params.get('utm_medium') || '',
      utmCampaign: params.get('utm_campaign') || '',
      utmContent: params.get('utm_content') || '',
      utmTerm: params.get('utm_term') || '',
    };
  }

  /**
   * Get referrer domain (not full URL for better caching)
   */
  function getReferrerInfo() {
    const referrer = document.referrer || '';
    let referrerDomain = '';

    try {
      if (referrer) {
        const url = new URL(referrer);
        referrerDomain = url.hostname.replace('www.', '');
      }
    } catch {
      // Invalid URL
    }

    return {
      referrer,
      referrerDomain,
    };
  }

  /**
   * Get time-based context
   */
  function getTimeContext() {
    const now = new Date();
    const hour = now.getHours();
    const day = now.getDay();

    let timeOfDay;
    if (hour >= 5 && hour < 12) timeOfDay = 'morning';
    else if (hour >= 12 && hour < 17) timeOfDay = 'afternoon';
    else if (hour >= 17 && hour < 21) timeOfDay = 'evening';
    else timeOfDay = 'night';

    const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

    return {
      timeOfDay,
      dayOfWeek: days[day],
      isWeekend: day === 0 || day === 6,
      hour,
      clientTime: now.toISOString(),
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    };
  }

  /**
   * Get device information
   */
  function getDeviceInfo() {
    const ua = navigator.userAgent.toLowerCase();

    let deviceType;
    if (/tablet|ipad|playbook|silk/i.test(ua)) {
      deviceType = 'tablet';
    } else if (/mobile|iphone|ipod|android|blackberry|opera mini|iemobile/i.test(ua)) {
      deviceType = 'mobile';
    } else {
      deviceType = 'desktop';
    }

    return {
      deviceType,
      screenWidth: window.screen.width,
      screenHeight: window.screen.height,
      language: navigator.language,
    };
  }

  /**
   * Get user's geolocation (with permission)
   */
  async function getGeolocation() {
    // Check cached location first
    const cached = getStoredData(STORAGE_KEYS.lastLocation);
    if (cached && Date.now() - cached.timestamp < 3600000) { // 1 hour cache
      return cached.data;
    }

    if (!CONFIG.enableGeolocation || !navigator.geolocation) {
      return null;
    }

    return new Promise((resolve) => {
      // Set a short timeout - don't block for too long
      const timeout = setTimeout(() => resolve(null), 2000);

      navigator.geolocation.getCurrentPosition(
        (position) => {
          clearTimeout(timeout);
          const data = {
            latitude: position.coords.latitude,
            longitude: position.coords.longitude,
          };
          storeData(STORAGE_KEYS.lastLocation, { data, timestamp: Date.now() });
          resolve(data);
        },
        () => {
          clearTimeout(timeout);
          resolve(null);
        },
        { timeout: 2000, maximumAge: 3600000 }
      );
    });
  }

  /**
   * Get cached weather data
   */
  function getWeatherFromCache() {
    const cached = getStoredData(STORAGE_KEYS.lastWeather);
    if (cached && Date.now() - cached.timestamp < 1800000) { // 30 min cache
      return cached.data;
    }
    return null;
  }

  /**
   * Get customer access token if user is logged in
   * Shopify stores this in various ways depending on the theme
   */
  function getCustomerAccessToken() {
    // Method 1: Check if Shopify exposes it globally
    if (window.__st?.customerAccessToken) {
      return window.__st.customerAccessToken;
    }

    // Method 2: Check for customer object
    if (window.ShopifyAnalytics?.meta?.page?.customerId) {
      // Customer is logged in, but we might not have the access token directly
      // The token is usually stored in a cookie or fetched separately
    }

    // Method 3: Check localStorage (some themes store it there)
    try {
      const storedToken = localStorage.getItem('customerAccessToken');
      if (storedToken) {
        return storedToken;
      }
    } catch {
      // Storage not available
    }

    // Method 4: Check for Shopify Customer Account API token
    // This is set by newer Shopify themes
    if (window.Shopify?.customerPrivacy?.getCustomerAccessToken) {
      return window.Shopify.customerPrivacy.getCustomerAccessToken();
    }

    return null;
  }

  /**
   * Track viewed products and categories
   */
  function trackProductView() {
    if (!CONFIG.trackViewing) return;

    // Get current product info from Shopify global
    const product = window.ShopifyAnalytics?.meta?.product;
    if (!product) return;

    // Track product ID
    const viewedProducts = getStoredData(STORAGE_KEYS.viewedProducts, []);
    if (!viewedProducts.includes(product.id)) {
      viewedProducts.unshift(product.id);
      storeData(STORAGE_KEYS.viewedProducts, viewedProducts.slice(0, 20));
    }

    // Track category/type
    if (product.type) {
      const viewedCategories = getStoredData(STORAGE_KEYS.viewedCategories, []);
      if (!viewedCategories.includes(product.type)) {
        viewedCategories.unshift(product.type);
        storeData(STORAGE_KEYS.viewedCategories, viewedCategories.slice(0, 10));
      }
    }

    // Track tags
    if (product.tags && product.tags.length > 0) {
      const viewedTags = getStoredData(STORAGE_KEYS.viewedTags, []);
      const newTags = product.tags.filter(tag => !viewedTags.includes(tag));
      if (newTags.length > 0) {
        storeData(STORAGE_KEYS.viewedTags, [...newTags, ...viewedTags].slice(0, 30));
      }
    }
  }

  /**
   * Get user preferences from browsing history and customer data
   */
  function getUserPreferences() {
    const viewedProducts = getStoredData(STORAGE_KEYS.viewedProducts, []);
    const viewedCategories = getStoredData(STORAGE_KEYS.viewedCategories, []);
    const viewedTags = getStoredData(STORAGE_KEYS.viewedTags, []);

    // Get cart items if available
    let cartItems = [];
    try {
      const cartData = window.Shopify?.cart || {};
      cartItems = cartData.items?.map(item => ({
        title: item.product_title,
        type: item.product_type,
        vendor: item.vendor,
      })) || [];
    } catch {
      // Cart not available
    }

    // Check if customer is logged in
    const customerId = window.ShopifyAnalytics?.meta?.page?.customerId ||
      window.__st?.cid ||
      null;

    // Get customer access token for Storefront API
    const customerAccessToken = getCustomerAccessToken();

    return {
      viewedProducts: viewedProducts.slice(0, 10),
      viewedCategories: viewedCategories.slice(0, 5),
      viewedTags: viewedTags.slice(0, 10),
      cartItems: cartItems.slice(0, 5),
      customerId: customerId ? String(customerId) : null,
      customerAccessToken: customerAccessToken,
      isLoggedIn: !!customerId,
    };
  }

  /**
   * Detect page type
   */
  function getPageType() {
    const path = window.location.pathname;

    if (path === '/' || path === '/index' || path === '/home') {
      return 'home';
    }

    if (path.includes('/products/')) {
      return 'product';
    }

    if (path.includes('/collections/')) {
      return 'collection';
    }

    return 'other';
  }

  /**
   * Collect all context data
   */
  async function collectFullContext() {
    const [geolocation] = await Promise.all([
      getGeolocation(),
    ]);

    const userPreferences = getUserPreferences();

    const context = {
      // UTM Parameters
      ...getUtmParams(),

      // Referrer
      ...getReferrerInfo(),

      // Time
      ...getTimeContext(),

      // Device
      ...getDeviceInfo(),

      // Location
      ...(geolocation && {
        latitude: geolocation.latitude,
        longitude: geolocation.longitude,
      }),

      // Cached weather (will be fetched server-side with location)
      cachedWeather: getWeatherFromCache(),

      // User preferences including customer access token
      userPreferences,

      // Page info
      pageType: getPageType(),
      pageUrl: window.location.href,
    };

    log('Collected context:', context);
    return context;
  }

  /**
   * Check if context has campaign info worth generating for
   */
  function hasRelevantContext(context) {
    const result = !!(
      context.utmCampaign ||
      context.utmContent ||
      context.utmSource ||
      (context.referrerDomain && !context.referrerDomain.includes(window.location.hostname))
    );
    // #region agent log
    fetch('http://127.0.0.1:7242/ingest/f2a6c172-03d6-48ac-92fd-449f4baadb99', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ location: 'ai-ads-generator.js:hasRelevantContext', message: 'Context check result', data: { result, utmCampaign: context.utmCampaign, utmContent: context.utmContent, utmSource: context.utmSource, referrerDomain: context.referrerDomain }, timestamp: Date.now(), sessionId: 'debug-session', hypothesisId: 'A' }) }).catch(() => { });
    // #endregion
    return result;
  }

  /**
   * Add loading state to image
   */
  function setLoading(img, isLoading) {
    const container = img.closest('[data-ai-visual-hero], [data-ai-visual-product]');
    const loader = container?.querySelector('.ai-hero-loader, .ai-product-loader');

    if (isLoading) {
      if (CONFIG.loadingStyle === 'blur') {
        img.classList.add('loading');
      } else if (CONFIG.loadingStyle === 'skeleton') {
        img.classList.add('skeleton');
      }
      if (loader) loader.style.display = 'block';
    } else {
      img.classList.remove('loading', 'skeleton');
      if (loader) loader.style.display = 'none';
    }
  }

  /**
   * Generate AI image via App Proxy
   */
  async function generateImage(params) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), CONFIG.timeoutMs);

    // #region agent log
    fetch('http://127.0.0.1:7242/ingest/f2a6c172-03d6-48ac-92fd-449f4baadb99', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ location: 'ai-ads-generator.js:generateImage:entry', message: 'generateImage called', data: { params_imageUrl: params.imageUrl, params_pageType: params.pageType, hasProductId: !!params.productId }, timestamp: Date.now(), sessionId: 'debug-session', hypothesisId: 'A-B' }) }).catch(() => { });
    // #endregion

    try {
      const response = await fetch(CONFIG.appProxyPath, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(params),
        signal: controller.signal,
      });

      clearTimeout(timeout);

      // #region agent log
      fetch('http://127.0.0.1:7242/ingest/f2a6c172-03d6-48ac-92fd-449f4baadb99', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ location: 'ai-ads-generator.js:generateImage:response', message: 'Got response from server', data: { status: response.status, ok: response.ok }, timestamp: Date.now(), sessionId: 'debug-session', hypothesisId: 'B' }) }).catch(() => { });
      // #endregion

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      const data = await response.json();

      // #region agent log
      fetch('http://127.0.0.1:7242/ingest/f2a6c172-03d6-48ac-92fd-449f4baadb99', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ location: 'ai-ads-generator.js:generateImage:data', message: 'Parsed response data', data: { success: data.success, hasImageUrl: !!data.imageUrl, error: data.error, cached: data.cached, processingTime: data.processingTime }, timestamp: Date.now(), sessionId: 'debug-session', hypothesisId: 'C-D-E' }) }).catch(() => { });
      // #endregion

      // Cache weather if returned
      if (data.weather) {
        storeData(STORAGE_KEYS.lastWeather, {
          data: data.weather,
          timestamp: Date.now()
        });
      }

      if (!data.success) {
        throw new Error(data.error || 'Generation failed');
      }

      return data;
    } catch (err) {
      clearTimeout(timeout);

      // #region agent log
      fetch('http://127.0.0.1:7242/ingest/f2a6c172-03d6-48ac-92fd-449f4baadb99', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ location: 'ai-ads-generator.js:generateImage:error', message: 'generateImage error', data: { errorName: err.name, errorMessage: err.message, isAbort: err.name === 'AbortError' }, timestamp: Date.now(), sessionId: 'debug-session', hypothesisId: 'B' }) }).catch(() => { });
      // #endregion

      if (err.name === 'AbortError') {
        error('Request timed out');
      } else {
        error('Generation error:', err.message);
      }

      return null;
    }
  }

  /**
   * Replace image source with fade transition
   */
  function replaceImageSource(img, newSrc) {
    return new Promise((resolve) => {
      const tempImg = new Image();

      tempImg.onload = () => {
        img.style.opacity = '0';

        setTimeout(() => {
          img.src = newSrc;
          img.style.opacity = '1';
          resolve(true);
        }, 150);
      };

      tempImg.onerror = () => {
        error('Failed to load generated image');
        resolve(false);
      };

      tempImg.src = newSrc;
    });
  }

  /**
   * Process hero image element
   */
  async function processHeroImage(container) {
    const img = container.querySelector('.ai-hero-image');
    if (!img) return;

    const context = await collectFullContext();

    // Only process if there's relevant context
    if (!hasRelevantContext(context)) {
      log('No relevant context, skipping hero image');
      return;
    }

    const originalSrc = img.dataset.originalSrc || img.src;
    const productId = img.dataset.productId || '';

    log('Processing hero image', { productId });
    setLoading(img, true);

    const result = await generateImage({
      productId,
      imageUrl: originalSrc,
      ...context,
    });

    setLoading(img, false);

    if (result?.imageUrl) {
      log('Generated image URL:', result.imageUrl);
      log('Prompt used:', result.prompt);
      log('Customer segment:', result.customerSegment);
      await replaceImageSource(img, result.imageUrl);
    } else {
      log('Falling back to original image');
    }
  }

  /**
   * Process product image element
   */
  async function processProductImage(container) {
    const img = container.querySelector('.ai-product-image');
    if (!img) return;

    const context = await collectFullContext();

    // Only process if there's relevant context
    if (!hasRelevantContext(context)) {
      log('No relevant context, skipping product image');
      return;
    }

    const originalSrc = img.dataset.originalSrc || img.src;
    const productId = container.dataset.productId || '';
    const productHandle = container.dataset.productHandle || '';

    log('Processing product image', { productId, productHandle });
    setLoading(img, true);

    const result = await generateImage({
      productId,
      productHandle,
      imageUrl: originalSrc,
      ...context,
    });

    setLoading(img, false);

    if (result?.imageUrl) {
      log('Generated image URL:', result.imageUrl);
      await replaceImageSource(img, result.imageUrl);
    } else {
      log('Falling back to original image');
    }
  }

  /**
   * Auto-detect and process main product image on product pages
   */
  async function processMainProductImage() {
    const pageType = getPageType();
    if (pageType !== 'product') return;

    const context = await collectFullContext();
    if (!hasRelevantContext(context)) {
      log('No relevant context for product page');
      return;
    }

    // Find the main product image (common selectors)
    const mainImageSelectors = [
      '.product__media-item img',
      '.product-single__photo img',
      '.product-featured-media img',
      '[data-product-featured-image]',
      '.product-gallery__image',
      '.product__main-photos img',
    ];

    let mainImage = null;
    for (const selector of mainImageSelectors) {
      mainImage = document.querySelector(selector);
      if (mainImage) break;
    }

    if (!mainImage) {
      log('Could not find main product image');
      return;
    }

    // Get product ID from page
    const productId = window.ShopifyAnalytics?.meta?.product?.id ||
      document.querySelector('[data-product-id]')?.dataset.productId || '';

    log('Processing main product image', { productId });

    const originalSrc = mainImage.src;
    mainImage.style.transition = 'filter 0.3s ease, opacity 0.3s ease';
    mainImage.style.filter = 'blur(5px)';
    mainImage.style.opacity = '0.8';

    const result = await generateImage({
      productId: String(productId),
      imageUrl: originalSrc,
      ...context,
    });

    mainImage.style.filter = '';
    mainImage.style.opacity = '';

    if (result?.imageUrl) {
      await replaceImageSource(mainImage, result.imageUrl);
    }
  }

  /**
   * Initialize the AI Ads Generator
   */
  function init() {
    log('Initializing AI Ads Generator');

    // Track current product view
    trackProductView();

    // Process any hero images on the page
    document.querySelectorAll('[data-ai-visual-hero]').forEach(processHeroImage);

    // Process any product images on the page
    document.querySelectorAll('[data-ai-visual-product]').forEach(processProductImage);

    // Auto-detect main product image on product pages
    processMainProductImage();

    log('Initialization complete');
  }

  // Public API
  window.AIVisualGenerator = {
    init,
    initHeroImage: processHeroImage,
    initProductImage: processProductImage,
    generateImage,
    collectContext: collectFullContext,
    config: CONFIG,
  };

  // Auto-initialize when DOM is ready
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    // Small delay to ensure Shopify data is available
    setTimeout(init, 100);
  }

})();
