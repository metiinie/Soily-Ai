import { MockWeatherProvider } from "./mock";
import type { WeatherProvider } from "./types";

export type { WeatherForecastSummary, WeatherProvider } from "./types";

export function createWeatherProvider(): WeatherProvider {
  return new MockWeatherProvider();
}
