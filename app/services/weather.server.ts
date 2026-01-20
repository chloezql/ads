/**
 * Weather Service
 * 
 * Fetches weather data for user location to enhance scene generation
 * Uses Open-Meteo API (free, no API key required)
 */

export interface WeatherData {
  condition: "sunny" | "cloudy" | "rainy" | "snowy" | "stormy";
  temperature: "hot" | "warm" | "cool" | "cold";
  temperatureCelsius: number;
  humidity: number;
  description: string;
}

// Weather code mapping from Open-Meteo
// https://open-meteo.com/en/docs
const WEATHER_CODE_MAP: Record<number, WeatherData["condition"]> = {
  0: "sunny",   // Clear sky
  1: "sunny",   // Mainly clear
  2: "cloudy",  // Partly cloudy
  3: "cloudy",  // Overcast
  45: "cloudy", // Fog
  48: "cloudy", // Depositing rime fog
  51: "rainy",  // Light drizzle
  53: "rainy",  // Moderate drizzle
  55: "rainy",  // Dense drizzle
  61: "rainy",  // Slight rain
  63: "rainy",  // Moderate rain
  65: "rainy",  // Heavy rain
  66: "rainy",  // Light freezing rain
  67: "rainy",  // Heavy freezing rain
  71: "snowy",  // Slight snow fall
  73: "snowy",  // Moderate snow fall
  75: "snowy",  // Heavy snow fall
  77: "snowy",  // Snow grains
  80: "rainy",  // Slight rain showers
  81: "rainy",  // Moderate rain showers
  82: "stormy", // Violent rain showers
  85: "snowy",  // Slight snow showers
  86: "snowy",  // Heavy snow showers
  95: "stormy", // Thunderstorm
  96: "stormy", // Thunderstorm with slight hail
  99: "stormy", // Thunderstorm with heavy hail
};

/**
 * Get temperature category from Celsius value
 */
function getTemperatureCategory(celsius: number): WeatherData["temperature"] {
  if (celsius >= 30) return "hot";
  if (celsius >= 20) return "warm";
  if (celsius >= 10) return "cool";
  return "cold";
}

/**
 * Fetch weather data for a location
 * Uses Open-Meteo API (free, no authentication required)
 */
export async function getWeatherForLocation(
  latitude: number,
  longitude: number
): Promise<WeatherData | null> {
  try {
    const url = new URL("https://api.open-meteo.com/v1/forecast");
    url.searchParams.set("latitude", latitude.toString());
    url.searchParams.set("longitude", longitude.toString());
    url.searchParams.set("current", "temperature_2m,relative_humidity_2m,weather_code");
    url.searchParams.set("timezone", "auto");

    const response = await fetch(url.toString(), {
      headers: {
        "Accept": "application/json",
      },
    });

    if (!response.ok) {
      console.error(`Weather API error: ${response.status}`);
      return null;
    }

    const data = await response.json();
    const current = data.current;

    if (!current) {
      return null;
    }

    const weatherCode = current.weather_code as number;
    const temperature = current.temperature_2m as number;
    const humidity = current.relative_humidity_2m as number;

    const condition = WEATHER_CODE_MAP[weatherCode] || "cloudy";
    const temperatureCategory = getTemperatureCategory(temperature);

    // Generate description
    const descriptions: Record<WeatherData["condition"], string> = {
      sunny: temperature > 25 ? "bright sunny day" : "clear skies",
      cloudy: "overcast sky",
      rainy: temperature < 10 ? "cold rain" : "rainy weather",
      snowy: "snowy winter day",
      stormy: "dramatic stormy weather",
    };

    return {
      condition,
      temperature: temperatureCategory,
      temperatureCelsius: temperature,
      humidity,
      description: descriptions[condition],
    };
  } catch (error) {
    console.error("Error fetching weather:", error);
    return null;
  }
}

/**
 * Get weather from city name using geocoding
 */
export async function getWeatherForCity(city: string, country?: string): Promise<WeatherData | null> {
  try {
    // First, geocode the city
    const geoUrl = new URL("https://geocoding-api.open-meteo.com/v1/search");
    geoUrl.searchParams.set("name", city);
    geoUrl.searchParams.set("count", "1");
    
    if (country) {
      geoUrl.searchParams.set("country", country);
    }

    const geoResponse = await fetch(geoUrl.toString());
    
    if (!geoResponse.ok) {
      return null;
    }

    const geoData = await geoResponse.json();
    const location = geoData.results?.[0];

    if (!location) {
      return null;
    }

    return getWeatherForLocation(location.latitude, location.longitude);
  } catch (error) {
    console.error("Error geocoding city:", error);
    return null;
  }
}

/**
 * Cache weather data (weather doesn't change frequently)
 */
const weatherCache = new Map<string, { data: WeatherData; timestamp: number }>();
const CACHE_TTL = 30 * 60 * 1000; // 30 minutes

export async function getCachedWeather(
  latitude: number,
  longitude: number
): Promise<WeatherData | null> {
  // Round coordinates for cache key (0.1 degree precision ≈ 11km)
  const cacheKey = `${Math.round(latitude * 10) / 10},${Math.round(longitude * 10) / 10}`;
  
  const cached = weatherCache.get(cacheKey);
  if (cached && Date.now() - cached.timestamp < CACHE_TTL) {
    return cached.data;
  }

  const weather = await getWeatherForLocation(latitude, longitude);
  
  if (weather) {
    weatherCache.set(cacheKey, { data: weather, timestamp: Date.now() });
  }

  return weather;
}


