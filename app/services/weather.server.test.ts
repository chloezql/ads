import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// Mock fetch for weather API tests
const mockFetch = vi.fn();
global.fetch = mockFetch;

// Import after mocking
import { getWeatherForLocation } from "./weather.server";

describe("weather.server", () => {
  beforeEach(() => {
    mockFetch.mockReset();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe("getWeatherForLocation", () => {
    it("returns weather data for valid location", async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          current: {
            temperature_2m: 22,
            relative_humidity_2m: 65,
            weather_code: 0, // Clear sky
          },
        }),
      });

      const weather = await getWeatherForLocation(40.7128, -74.006);

      expect(weather).not.toBeNull();
      expect(weather?.condition).toBe("sunny");
      expect(weather?.temperature).toBe("warm");
      expect(weather?.temperatureCelsius).toBe(22);
    });

    it("returns correct condition for rainy weather", async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          current: {
            temperature_2m: 15,
            relative_humidity_2m: 80,
            weather_code: 61, // Slight rain
          },
        }),
      });

      const weather = await getWeatherForLocation(51.5074, -0.1278);

      expect(weather?.condition).toBe("rainy");
      expect(weather?.temperature).toBe("cool");
    });

    it("returns correct condition for snowy weather", async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          current: {
            temperature_2m: -5,
            relative_humidity_2m: 70,
            weather_code: 73, // Moderate snow fall
          },
        }),
      });

      const weather = await getWeatherForLocation(60.1699, 24.9384);

      expect(weather?.condition).toBe("snowy");
      expect(weather?.temperature).toBe("cold");
    });

    it("returns null on API error", async () => {
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 500,
      });

      const weather = await getWeatherForLocation(0, 0);

      expect(weather).toBeNull();
    });

    it("returns null on network error", async () => {
      mockFetch.mockRejectedValueOnce(new Error("Network error"));

      const weather = await getWeatherForLocation(0, 0);

      expect(weather).toBeNull();
    });

    it("categorizes temperature correctly", async () => {
      // Hot (>= 30)
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          current: { temperature_2m: 35, relative_humidity_2m: 50, weather_code: 0 },
        }),
      });
      let weather = await getWeatherForLocation(0, 0);
      expect(weather?.temperature).toBe("hot");

      // Warm (20-29)
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          current: { temperature_2m: 25, relative_humidity_2m: 50, weather_code: 0 },
        }),
      });
      weather = await getWeatherForLocation(0, 0);
      expect(weather?.temperature).toBe("warm");

      // Cool (10-19)
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          current: { temperature_2m: 15, relative_humidity_2m: 50, weather_code: 0 },
        }),
      });
      weather = await getWeatherForLocation(0, 0);
      expect(weather?.temperature).toBe("cool");

      // Cold (< 10)
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          current: { temperature_2m: 5, relative_humidity_2m: 50, weather_code: 0 },
        }),
      });
      weather = await getWeatherForLocation(0, 0);
      expect(weather?.temperature).toBe("cold");
    });
  });
});


