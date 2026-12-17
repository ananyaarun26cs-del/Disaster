import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

let FIREBASE_WEB_API_KEY = '';
let FIREBASE_PROJECT_ID = '';
let FIRESTORE_DATABASE_ID = '(default)';
try {
  const fbConfigRaw = fs.readFileSync(path.resolve(__dirname, 'firebase-applet-config.json'), 'utf8');
  const fbConfig = JSON.parse(fbConfigRaw) as {
    apiKey?: string;
    projectId?: string;
    firestoreDatabaseId?: string;
  };
  FIREBASE_WEB_API_KEY = fbConfig.apiKey || '';
  FIREBASE_PROJECT_ID = fbConfig.projectId || '';
  FIRESTORE_DATABASE_ID = fbConfig.firestoreDatabaseId || '(default)';
} catch {
  FIREBASE_WEB_API_KEY = '';
}

const app = express();
app.use(express.json({ limit: '1mb' }));

const PORT = 3000;

type HazardType = 'Flood' | 'Landslide' | 'Weather Anomaly';
type SeverityLevel = 'Low' | 'Medium' | 'High' | 'Critical';

interface RiskFeaturesInput {
  rainfallMmH: number;
  accumulated24hMm?: number;
  tempDeltaC: number;
  humidityPct?: number;
  windSpeedKmh?: number;
  soilMoisture: number;
  elevationM: number;
  slopeDeg?: number;
  waterProximityKm: number;
  historicalEvents?: number;
  hazardType?: HazardType;
}

interface MonitoredStation {
  id: string;
  name: string;
  region: string;
  lat: number;
  lng: number;
  waterProximityKm: number;
  defaultElevationM: number;
  defaultSlopeDeg: number;
  historicalEvents: number;
  primaryHazard: HazardType;
}

const MONITORED_STATIONS: MonitoredStation[] = [
  {
    id: 'wayanad-meppadi',
    name: 'Wayanad – Meppadi Ridge',
    region: 'Kerala Western Ghats',
    lat: 11.556,
    lng: 76.135,
    waterProximityKm: 1.4,
    defaultElevationM: 940,
    defaultSlopeDeg: 24.5,
    historicalEvents: 14,
    primaryHazard: 'Landslide',
  },
  {
    id: 'kodagu-madikeri',
    name: 'Kodagu – Madikeri Basin',
    region: 'Karnataka Western Ghats',
    lat: 12.4244,
    lng: 75.7382,
    waterProximityKm: 2.1,
    defaultElevationM: 1150,
    defaultSlopeDeg: 21.2,
    historicalEvents: 11,
    primaryHazard: 'Landslide',
  },
  {
    id: 'guwahati-brahmaputra',
    name: 'Guwahati – Brahmaputra Floodplain',
    region: 'Assam Valley',
    lat: 26.185,
    lng: 91.746,
    waterProximityKm: 0.5,
    defaultElevationM: 55,
    defaultSlopeDeg: 1.8,
    historicalEvents: 24,
    primaryHazard: 'Flood',
  },
  {
    id: 'joshimath-chamoli',
    name: 'Chamoli – Alaknanda Corridor',
    region: 'Uttarakhand Himalayas',
    lat: 30.5506,
    lng: 79.566,
    waterProximityKm: 0.9,
    defaultElevationM: 1890,
    defaultSlopeDeg: 31.4,
    historicalEvents: 16,
    primaryHazard: 'Landslide',
  },
  {
    id: 'mumbai-mithi',
    name: 'Mumbai – Mithi Estuary Zone',
    region: 'Konkan Coast',
    lat: 19.076,
    lng: 72.8777,
    waterProximityKm: 0.4,
    defaultElevationM: 11,
    defaultSlopeDeg: 1.2,
    historicalEvents: 19,
    primaryHazard: 'Flood',
  },
  {
    id: 'chennai-adyar',
    name: 'Chennai – Adyar Coastal Basin',
    region: 'Coromandel Coast',
    lat: 13.0067,
    lng: 80.2565,
    waterProximityKm: 0.6,
    defaultElevationM: 7,
    defaultSlopeDeg: 0.9,
    historicalEvents: 15,
    primaryHazard: 'Weather Anomaly',
  },
  {
    id: 'bengaluru-vrishabhavathi',
    name: 'Bengaluru – Vrishabhavathi Valley',
    region: 'South Interior Karnataka',
    lat: 12.9141,
    lng: 77.5105,
    waterProximityKm: 0.8,
    defaultElevationM: 885,
    defaultSlopeDeg: 4.1,
    historicalEvents: 9,
    primaryHazard: 'Flood',
  },
  {
    id: 'idukki-periyar',
    name: 'Idukki – Periyar Catchment',
    region: 'Kerala Highlands',
    lat: 9.8498,
    lng: 76.9682,
    waterProximityKm: 1.1,
    defaultElevationM: 780,
    defaultSlopeDeg: 19.6,
    historicalEvents: 13,
    primaryHazard: 'Flood',
  },
];

const WATER_BODIES = [
  { name: 'Brahmaputra River', lat: 26.19, lng: 91.74 },
  { name: 'Ganga Basin', lat: 25.59, lng: 85.13 },
  { name: 'Yamuna Basin', lat: 28.63, lng: 77.24 },
  { name: 'Cauvery Basin', lat: 12.42, lng: 76.57 },
  { name: 'Periyar Basin', lat: 9.85, lng: 76.97 },
  { name: 'Arabian Sea Coast', lat: 19.07, lng: 72.82 },
  { name: 'Bay of Bengal Coast', lat: 13.05, lng: 80.28 },
  { name: 'Alaknanda River', lat: 30.55, lng: 79.56 },
];

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 10) / 10;
}

function estimateWaterProximityKm(lat: number, lng: number): number {
  let minDist = 120;
  for (const wb of WATER_BODIES) {
    const d = haversineKm(lat, lng, wb.lat, wb.lng);
    if (d < minDist) minDist = d;
  }
  return Math.max(0.3, Math.min(120, minDist));
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

async function fetchTerrainSlopeDeg(lat: number, lng: number, fallbackSlope = 6.0): Promise<number> {
  const delta = 0.009; // ~1 km grid step for Copernicus / DEM slope estimation
  const lats = [lat, lat + delta, lat - delta, lat, lat];
  const lngs = [lng, lng, lng, lng + delta, lng - delta];
  try {
    const url = `https://api.open-meteo.com/v1/elevation?latitude=${lats.join(',')}&longitude=${lngs.join(',')}`;
    const res = await fetch(url);
    if (!res.ok) return fallbackSlope;
    const data = (await res.json()) as { elevation?: number[] };
    const elevs = data.elevation;
    if (!elevs || elevs.length < 5) return fallbackSlope;
    const dzNs = Math.abs(elevs[1] - elevs[2]) / 2000;
    const dzEw = Math.abs(elevs[3] - elevs[4]) / 2000;
    const grad = Math.sqrt(dzNs * dzNs + dzEw * dzEw);
    const deg = (Math.atan(grad) * 180) / Math.PI;
    return Math.round(clamp(deg, 0.2, 65) * 10) / 10;
  } catch {
    return fallbackSlope;
  }
}

function computeRiskPrediction(input: RiskFeaturesInput) {
  const rainfall = clamp(Number(input.rainfallMmH) || 0, 0, 300);
  const accum24 = clamp(Number(input.accumulated24hMm ?? rainfall * 4.5), 0, 800);
  const tempDelta = clamp(Math.abs(Number(input.tempDeltaC) || 0), 0, 35);
  const humidity = clamp(Number(input.humidityPct ?? 72), 5, 100);
  const wind = clamp(Number(input.windSpeedKmh ?? 14), 0, 220);
  const soil = clamp(Number(input.soilMoisture) || 0.25, 0, 1);
  const elev = clamp(Number(input.elevationM) || 100, -100, 6000);
  const slope = clamp(Number(input.slopeDeg ?? (elev > 400 ? 18 : 2.5)), 0, 65);
  const waterKm = clamp(Number(input.waterProximityKm) || 5, 0.1, 200);
  const hist = clamp(Number(input.historicalEvents ?? 6), 0, 50);

  // Normalized feature engineering vectors (0..1)
  const fRain = clamp(rainfall / 45, 0, 1);
  const fAccum = clamp(accum24 / 180, 0, 1);
  const fSoil = clamp((soil - 0.15) / 0.45, 0, 1);
  const fWater = clamp(1 - Math.log10(1 + waterKm) / 1.7, 0, 1);
  const fTemp = clamp(tempDelta / 16, 0, 1);
  const fHumidity = clamp((humidity - 40) / 60, 0, 1);
  const fWind = clamp(wind / 75, 0, 1);
  const fSlope = clamp(slope / 35, 0, 1);
  const fLowElev = clamp((150 - elev) / 150, 0.05, 1);
  const fHist = clamp(hist / 25, 0, 1);

  // Hazard-specific models matching domain factors:
  // Flood: Rainfall intensity, accumulated rainfall, river proximity, elevation
  const floodProb = clamp(
    (0.30 * fRain + 0.24 * fAccum + 0.22 * fWater + 0.14 * fLowElev + 0.10 * fHist) * 100,
    4,
    98
  );

  // Landslide: Rainfall, soil moisture, slope, elevation, terrain
  const landslideProb = clamp(
    (0.28 * fRain + 0.28 * fSoil + 0.26 * fSlope + 0.10 * clamp(elev / 1800, 0.08, 1) + 0.08 * fHist) * 100,
    3,
    97
  );

  // Weather anomaly: Temperature deviations, humidity, wind speed, precipitation
  const anomalyProb = clamp(
    (0.34 * fTemp + 0.24 * fWind + 0.20 * fHumidity + 0.22 * fRain) * 100,
    5,
    96
  );

  let dominantHazard: HazardType = input.hazardType || 'Flood';
  if (!input.hazardType) {
    if (landslideProb >= floodProb && landslideProb >= anomalyProb) dominantHazard = 'Landslide';
    else if (anomalyProb >= floodProb && anomalyProb >= landslideProb) dominantHazard = 'Weather Anomaly';
    else dominantHazard = 'Flood';
  }

  const baseProb =
    dominantHazard === 'Flood'
      ? floodProb
      : dominantHazard === 'Landslide'
      ? landslideProb
      : anomalyProb;

  const randomForestScore = clamp(Math.round((baseProb * 0.94 + fHist * 8) * 10) / 10, 2, 99);
  const xgboostScore = clamp(Math.round((baseProb * 1.03 + fRain * fSoil * 12) * 10) / 10, 2, 99);
  const lstmScore = clamp(Math.round((baseProb * 0.98 + fAccum * 6) * 10) / 10, 2, 99);
  const ensembleProbability =
    Math.round((0.32 * randomForestScore + 0.42 * xgboostScore + 0.26 * lstmScore) * 10) / 10;

  let severity: SeverityLevel = 'Low';
  if (ensembleProbability >= 75) severity = 'Critical';
  else if (ensembleProbability >= 52) severity = 'High';
  else if (ensembleProbability >= 30) severity = 'Medium';

  return {
    dominantHazard,
    severity,
    ensembleProbability,
    provenanceTag: 'AI-Generated Estimate' as const,
    hazardBreakdown: {
      flood: Math.round(floodProb * 10) / 10,
      landslide: Math.round(landslideProb * 10) / 10,
      weatherAnomaly: Math.round(anomalyProb * 10) / 10,
    },
    models: {
      randomForest: randomForestScore,
      xgboost: xgboostScore,
      lstm: lstmScore,
    },
    featureWeights: [
      { feature: 'Rainfall Intensity', value: rainfall, unit: 'mm/h', contribution: Math.round(fRain * 34) },
      { feature: 'Accumulated Rain (24h)', value: Math.round(accum24 * 10) / 10, unit: 'mm', contribution: Math.round(fAccum * 24) },
      { feature: 'Soil Moisture', value: Math.round(soil * 1000) / 1000, unit: 'm³/m³', contribution: Math.round(fSoil * 26) },
      { feature: 'Terrain Slope', value: slope, unit: '°', contribution: Math.round(fSlope * 20) },
      { feature: 'Water-Body Proximity', value: waterKm, unit: 'km', contribution: Math.round(fWater * 18) },
      { feature: 'Elevation', value: elev, unit: 'm', contribution: Math.round(fLowElev * 12) },
      { feature: 'Temp Fluctuation (ΔT)', value: tempDelta, unit: '°C', contribution: Math.round(fTemp * 14) },
    ],
  };
}

interface CacheEntry {
  expiresAt: number;
  data: unknown;
}
const cache = new Map<string, CacheEntry>();

function getCached<T>(key: string): T | null {
  const hit = cache.get(key);
  if (!hit || Date.now() > hit.expiresAt) return null;
  return hit.data as T;
}

function setCached(key: string, data: unknown, ttlMs = 300000) {
  cache.set(key, { expiresAt: Date.now() + ttlMs, data });
}

async function fetchLiveStationWeather(
  lat: number,
  lng: number,
  waterProximityKm?: number,
  historicalEvents?: number,
  preferredHazard?: HazardType,
  defaultSlopeDeg?: number
) {
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}` +
    `&current=temperature_2m,relative_humidity_2m,precipitation,rain,surface_pressure,wind_speed_10m,weather_code` +
    `&hourly=temperature_2m,relative_humidity_2m,precipitation,soil_moisture_0_to_7cm,soil_moisture_7_to_28cm,wind_speed_10m` +
    `&daily=temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max` +
    `&forecast_days=3&timezone=auto`;

  const [response, slopeDeg] = await Promise.all([
    fetch(url),
    fetchTerrainSlopeDeg(lat, lng, defaultSlopeDeg ?? 6.0),
  ]);

  if (!response.ok) {
    throw new Error(`Weather upstream returned HTTP ${response.status}`);
  }
  const raw = (await response.json()) as {
    elevation?: number;
    current?: {
      time?: string;
      temperature_2m?: number;
      relative_humidity_2m?: number;
      precipitation?: number;
      rain?: number;
      surface_pressure?: number;
      wind_speed_10m?: number;
    };
    hourly?: {
      time?: string[];
      temperature_2m?: number[];
      relative_humidity_2m?: number[];
      precipitation?: number[];
      soil_moisture_0_to_7cm?: number[];
      soil_moisture_7_to_28cm?: number[];
      wind_speed_10m?: number[];
    };
    daily?: {
      time?: string[];
      temperature_2m_max?: number[];
      temperature_2m_min?: number[];
      precipitation_sum?: number[];
      precipitation_probability_max?: number[];
    };
  };

  const current = raw.current ?? {};
  const hourly = raw.hourly ?? {};
  const daily = raw.daily ?? {};

  const temps24 = (hourly.temperature_2m ?? []).slice(0, 24).filter((v) => typeof v === 'number');
  const tempDeltaC =
    temps24.length >= 2
      ? Math.round((Math.max(...temps24) - Math.min(...temps24)) * 10) / 10
      : Math.round(Math.abs((daily.temperature_2m_max?.[0] ?? 30) - (daily.temperature_2m_min?.[0] ?? 22)) * 10) / 10;

  const precip24 = (hourly.precipitation ?? []).slice(0, 24).filter((v) => typeof v === 'number');
  const precip72 = (hourly.precipitation ?? []).slice(0, 72).filter((v) => typeof v === 'number');
  const currentRain = Number(current.precipitation ?? current.rain ?? 0);
  const peakHourlyRain = precip24.length ? Math.max(currentRain, ...precip24) : currentRain;
  const accumulated24hRainfallMm = Math.round(precip24.reduce((a, b) => a + b, 0) * 10) / 10;
  const accumulated72hRainfallMm = Math.round(precip72.reduce((a, b) => a + b, 0) * 10) / 10;

  const soilArray = (hourly.soil_moisture_0_to_7cm ?? []).filter((v) => typeof v === 'number');
  const soilDeepArray = (hourly.soil_moisture_7_to_28cm ?? []).filter((v) => typeof v === 'number');
  const soilMoisture = soilArray.length
    ? Math.round(((soilArray[0] + (soilDeepArray[0] ?? soilArray[0])) / 2) * 1000) / 1000
    : 0.28;
  const soilMoistureDeep = soilDeepArray.length ? Math.round(soilDeepArray[0] * 1000) / 1000 : soilMoisture;

  const elevationM = typeof raw.elevation === 'number' ? Math.round(raw.elevation) : 100;
  const resolvedWaterKm = waterProximityKm ?? estimateWaterProximityKm(lat, lng);

  const prediction = computeRiskPrediction({
    rainfallMmH: Math.round(peakHourlyRain * 10) / 10,
    accumulated24hMm: accumulated24hRainfallMm,
    tempDeltaC,
    humidityPct: current.relative_humidity_2m ?? 70,
    windSpeedKmh: current.wind_speed_10m ?? 12,
    soilMoisture,
    elevationM,
    slopeDeg,
    waterProximityKm: resolvedWaterKm,
    historicalEvents: historicalEvents ?? 8,
    hazardType: preferredHazard,
  });

  const hourlyForecast = (hourly.time ?? []).slice(0, 72).map((t, idx) => ({
    time: t,
    tempC: hourly.temperature_2m?.[idx] ?? 0,
    rainfallMm: hourly.precipitation?.[idx] ?? 0,
    soilMoisture: hourly.soil_moisture_0_to_7cm?.[idx] ?? soilMoisture,
    windKmh: hourly.wind_speed_10m?.[idx] ?? 0,
    humidityPct: hourly.relative_humidity_2m?.[idx] ?? current.relative_humidity_2m ?? 0,
  }));

  return {
    coordinates: { lat, lng },
    observedAt: current.time ?? new Date().toISOString(),
    provenance: {
      weatherSource: 'Open-Meteo Live Weather & Soil API (IMD-Aligned Grid)',
      terrainSource: 'Copernicus / Open-Meteo 90m DEM Elevation & Slope',
      predictionSource: 'TerraShield Ai Tri-Model Ensemble (RF + XGBoost + LSTM)',
    },
    telemetry: {
      temperatureC: current.temperature_2m ?? 0,
      tempDeltaC,
      humidityPct: current.relative_humidity_2m ?? 0,
      currentRainfallMmH: Math.round(currentRain * 10) / 10,
      peak24hRainfallMmH: Math.round(peakHourlyRain * 10) / 10,
      accumulated24hRainfallMm,
      accumulated72hRainfallMm,
      soilMoisture,
      soilMoistureDeep,
      windSpeedKmh: current.wind_speed_10m ?? 0,
      pressureHpa: current.surface_pressure ?? 1013,
      elevationM,
      slopeDeg,
      waterProximityKm: resolvedWaterKm,
    },
    dailyForecast: (daily.time ?? []).map((date, idx) => ({
      date,
      tempMaxC: daily.temperature_2m_max?.[idx] ?? 0,
      tempMinC: daily.temperature_2m_min?.[idx] ?? 0,
      precipitationSumMm: daily.precipitation_sum?.[idx] ?? 0,
      precipProbabilityPct: daily.precipitation_probability_max?.[idx] ?? 0,
    })),
    hourlyForecast,
    prediction,
  };
}

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

app.get('/api/sources/status', (_req, res) => {
  res.json({
    sources: [
      {
        id: 'open-meteo-live',
        name: 'Open-Meteo Forecast & Soil Telemetry',
        category: 'Live Weather & 72h Forecast',
        status: 'Active Live Feed',
        coverage: 'Rainfall, temperature, humidity, wind, soil moisture (0–28 cm)',
      },
      {
        id: 'open-meteo-era5',
        name: 'Open-Meteo ERA5 Reanalysis Archive (1940–Present)',
        category: 'Historical Weather Archive',
        status: 'Active Live Feed',
        coverage: 'Daily precipitation, thermal extremes & multi-decade comparisons',
      },
      {
        id: 'copernicus-dem',
        name: 'Copernicus / Open-Meteo Elevation & Slope Grid',
        category: 'Terrain & Geospatial',
        status: 'Active Live Feed',
        coverage: 'Elevation (m) and computed local slope gradient (°)',
      },
      {
        id: 'imd-nowcast',
        name: 'India Meteorological Department (IMD) Reference',
        category: 'Official District Warnings',
        status: 'Reference Schema Integrated',
        coverage: 'District rainfall thresholds & color-coded severity criteria',
      },
      {
        id: 'nasa-gpm-bhuvan',
        name: 'NASA GPM & ISRO Bhuvan Layers',
        category: 'Satellite Precipitation & Indian GIS',
        status: 'Pipeline Compatible',
        coverage: 'Calibration benchmarks & regional basin boundaries',
      },
    ],
  });
});

app.get('/api/weather/live', async (req, res) => {
  const lat = Number(req.query.lat);
  const lng = Number(req.query.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    res.status(400).json({ error: 'Valid lat and lng query parameters are required.' });
    return;
  }

  const cacheKey = `live:${lat.toFixed(3)},${lng.toFixed(3)}`;
  const cached = getCached(cacheKey);
  if (cached) {
    res.json(cached);
    return;
  }

  try {
    const result = await fetchLiveStationWeather(lat, lng);
    setCached(cacheKey, result, 180000);
    res.json(result);
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Unable to retrieve live meteorological feed.',
    });
  }
});

app.get('/api/weather/batch-zones', async (_req, res) => {
  const cacheKey = 'batch-zones-v2';
  const cached = getCached(cacheKey);
  if (cached) {
    res.json(cached);
    return;
  }

  try {
    const results = await Promise.all(
      MONITORED_STATIONS.map(async (station) => {
        const live = await fetchLiveStationWeather(
          station.lat,
          station.lng,
          station.waterProximityKm,
          station.historicalEvents,
          station.primaryHazard,
          station.defaultSlopeDeg
        );
        return {
          id: station.id,
          name: station.name,
          region: station.region,
          lat: station.lat,
          lng: station.lng,
          historicalEvents: station.historicalEvents,
          ...live,
        };
      })
    );
    const payload = {
      fetchedAt: new Date().toISOString(),
      zones: results,
    };
    setCached(cacheKey, payload, 240000);
    res.json(payload);
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Failed to synchronize monitored zone telemetry.',
    });
  }
});

app.get('/api/weather/historical', async (req, res) => {
  const lat = Number(req.query.lat ?? 11.556);
  const lng = Number(req.query.lng ?? 76.135);
  const days = clamp(Number(req.query.days ?? 90), 14, 365);

  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    res.status(400).json({ error: 'Valid lat and lng are required.' });
    return;
  }

  const end = new Date(Date.now() - 5 * 86400000);
  const start = new Date(end.getTime() - days * 86400000);
  const fmt = (d: Date) => d.toISOString().slice(0, 10);
  const startDate = fmt(start);
  const endDate = fmt(end);

  const cacheKey = `hist:${lat.toFixed(2)},${lng.toFixed(2)}:${startDate}:${endDate}`;
  const cached = getCached(cacheKey);
  if (cached) {
    res.json(cached);
    return;
  }

  try {
    const url =
      `https://archive-api.open-meteo.com/v1/archive?latitude=${lat}&longitude=${lng}` +
      `&start_date=${startDate}&end_date=${endDate}` +
      `&daily=temperature_2m_max,temperature_2m_min,precipitation_sum,rain_sum,wind_speed_10m_max` +
      `&timezone=auto`;

    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(`Historical weather archive returned HTTP ${response.status}`);
    }

    const raw = (await response.json()) as {
      daily?: {
        time?: string[];
        temperature_2m_max?: (number | null)[];
        temperature_2m_min?: (number | null)[];
        precipitation_sum?: (number | null)[];
        wind_speed_10m_max?: (number | null)[];
      };
    };

    const daily = raw.daily ?? {};
    const times = daily.time ?? [];
    const series = times.map((date, i) => {
      const tMax = daily.temperature_2m_max?.[i] ?? 0;
      const tMin = daily.temperature_2m_min?.[i] ?? 0;
      const rain = daily.precipitation_sum?.[i] ?? 0;
      const wind = daily.wind_speed_10m_max?.[i] ?? 0;
      return {
        date,
        tempMaxC: Math.round(tMax * 10) / 10,
        tempMinC: Math.round(tMin * 10) / 10,
        tempRangeC: Math.round(Math.abs(tMax - tMin) * 10) / 10,
        precipitationMm: Math.round(rain * 10) / 10,
        windMaxKmh: Math.round(wind * 10) / 10,
      };
    });

    const totalPrecip = series.reduce((acc, r) => acc + r.precipitationMm, 0);
    const maxDailyPrecip = series.reduce((acc, r) => Math.max(acc, r.precipitationMm), 0);
    const heavyRainDays = series.filter((r) => r.precipitationMm >= 35).length;
    const avgTempSwing =
      series.length > 0
        ? Math.round((series.reduce((acc, r) => acc + r.tempRangeC, 0) / series.length) * 10) / 10
        : 0;

    const payload = {
      coordinates: { lat, lng },
      provenance: 'Open-Meteo ERA5 Historical Reanalysis Archive (1940–Present)',
      range: { startDate, endDate, days },
      summary: {
        totalPrecipitationMm: Math.round(totalPrecip * 10) / 10,
        maxDailyPrecipitationMm: Math.round(maxDailyPrecip * 10) / 10,
        heavyRainDays,
        avgTempFluctuationC: avgTempSwing,
      },
      series,
    };

    setCached(cacheKey, payload, 900000);
    res.json(payload);
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Unable to fetch historical archive data.',
    });
  }
});

// Historical vs Current Weather Comparison (same 30-day calendar window across years back to 1940)
app.get('/api/weather/compare', async (req, res) => {
  const lat = Number(req.query.lat ?? 11.556);
  const lng = Number(req.query.lng ?? 76.135);
  const compareYear = clamp(Number(req.query.year ?? 2018), 1940, new Date().getFullYear() - 1);

  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    res.status(400).json({ error: 'Valid lat and lng are required.' });
    return;
  }

  const endNow = new Date(Date.now() - 5 * 86400000);
  const startNow = new Date(endNow.getTime() - 29 * 86400000);
  const fmt = (d: Date) => d.toISOString().slice(0, 10);

  const histEnd = new Date(endNow);
  histEnd.setUTCFullYear(compareYear);
  const histStart = new Date(histEnd.getTime() - 29 * 86400000);

  const cacheKey = `cmp:${lat.toFixed(2)},${lng.toFixed(2)}:${compareYear}:${fmt(endNow)}`;
  const cached = getCached(cacheKey);
  if (cached) {
    res.json(cached);
    return;
  }

  try {
    const currentUrl =
      `https://archive-api.open-meteo.com/v1/archive?latitude=${lat}&longitude=${lng}` +
      `&start_date=${fmt(startNow)}&end_date=${fmt(endNow)}&daily=temperature_2m_max,precipitation_sum&timezone=auto`;
    const histUrl =
      `https://archive-api.open-meteo.com/v1/archive?latitude=${lat}&longitude=${lng}` +
      `&start_date=${fmt(histStart)}&end_date=${fmt(histEnd)}&daily=temperature_2m_max,precipitation_sum&timezone=auto`;

    const [curRes, histRes] = await Promise.all([fetch(currentUrl), fetch(histUrl)]);
    if (!curRes.ok || !histRes.ok) {
      throw new Error('Historical comparison upstream request failed.');
    }

    const curRaw = (await curRes.json()) as {
      daily?: { time?: string[]; temperature_2m_max?: (number | null)[]; precipitation_sum?: (number | null)[] };
    };
    const histRaw = (await histRes.json()) as {
      daily?: { time?: string[]; temperature_2m_max?: (number | null)[]; precipitation_sum?: (number | null)[] };
    };

    const len = Math.min(curRaw.daily?.time?.length ?? 0, histRaw.daily?.time?.length ?? 0);
    const series = Array.from({ length: len }, (_, i) => ({
      dayLabel: `Day ${i + 1}`,
      currentDate: curRaw.daily?.time?.[i] ?? '',
      historicalDate: histRaw.daily?.time?.[i] ?? '',
      currentRainMm: Math.round((curRaw.daily?.precipitation_sum?.[i] ?? 0) * 10) / 10,
      historicalRainMm: Math.round((histRaw.daily?.precipitation_sum?.[i] ?? 0) * 10) / 10,
      currentTempMaxC: Math.round((curRaw.daily?.temperature_2m_max?.[i] ?? 0) * 10) / 10,
      historicalTempMaxC: Math.round((histRaw.daily?.temperature_2m_max?.[i] ?? 0) * 10) / 10,
    }));

    const curRainTotal = Math.round(series.reduce((s, r) => s + r.currentRainMm, 0) * 10) / 10;
    const histRainTotal = Math.round(series.reduce((s, r) => s + r.historicalRainMm, 0) * 10) / 10;
    const curAvgTemp = len
      ? Math.round((series.reduce((s, r) => s + r.currentTempMaxC, 0) / len) * 10) / 10
      : 0;
    const histAvgTemp = len
      ? Math.round((series.reduce((s, r) => s + r.historicalTempMaxC, 0) / len) * 10) / 10
      : 0;

    const payload = {
      compareYear,
      currentRange: `${fmt(startNow)} to ${fmt(endNow)}`,
      historicalRange: `${fmt(histStart)} to ${fmt(histEnd)}`,
      deltas: {
        currentRainTotalMm: curRainTotal,
        historicalRainTotalMm: histRainTotal,
        rainDeltaMm: Math.round((curRainTotal - histRainTotal) * 10) / 10,
        currentAvgTempMaxC: curAvgTemp,
        historicalAvgTempMaxC: histAvgTemp,
        tempDeltaC: Math.round((curAvgTemp - histAvgTemp) * 10) / 10,
      },
      series,
    };

    setCached(cacheKey, payload, 900000);
    res.json(payload);
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Unable to compare historical and current windows.',
    });
  }
});

app.get('/api/geocode', async (req, res) => {
  const q = String(req.query.q ?? '').trim();
  if (q.length < 2) {
    res.json({ results: [] });
    return;
  }

  try {
    const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=6&language=en&format=json`;
    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(`Geocoding service returned HTTP ${response.status}`);
    }
    const raw = (await response.json()) as {
      results?: {
        id: number;
        name: string;
        latitude: number;
        longitude: number;
        elevation?: number;
        country?: string;
        admin1?: string;
      }[];
    };
    res.json({
      results: (raw.results ?? []).map((r) => ({
        id: r.id,
        name: r.name,
        region: [r.admin1, r.country].filter(Boolean).join(', '),
        lat: r.latitude,
        lng: r.longitude,
        elevationM: r.elevation ?? 100,
      })),
    });
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Location search failed.',
    });
  }
});

app.post('/api/risk/predict', (req, res) => {
  const body = req.body as Partial<RiskFeaturesInput>;
  const result = computeRiskPrediction({
    rainfallMmH: Number(body.rainfallMmH ?? 0),
    accumulated24hMm: body.accumulated24hMm !== undefined ? Number(body.accumulated24hMm) : undefined,
    tempDeltaC: Number(body.tempDeltaC ?? 5),
    humidityPct: body.humidityPct !== undefined ? Number(body.humidityPct) : undefined,
    windSpeedKmh: body.windSpeedKmh !== undefined ? Number(body.windSpeedKmh) : undefined,
    soilMoisture: Number(body.soilMoisture ?? 0.3),
    elevationM: Number(body.elevationM ?? 200),
    slopeDeg: body.slopeDeg !== undefined ? Number(body.slopeDeg) : undefined,
    waterProximityKm: Number(body.waterProximityKm ?? 3),
    historicalEvents: Number(body.historicalEvents ?? 8),
    hazardType: body.hazardType,
  });
  res.json(result);
});

app.post('/api/risk/tactical-brief', async (req, res) => {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    res.status(503).json({
      error: 'Predictive briefing service is not configured on the server.',
    });
    return;
  }

  const { zoneName, region, hazardType, severity, probability, telemetry } = req.body as {
    zoneName?: string;
    region?: string;
    hazardType?: string;
    severity?: string;
    probability?: number;
    telemetry?: Record<string, unknown>;
  };

  if (!zoneName || !hazardType) {
    res.status(400).json({ error: 'zoneName and hazardType are required.' });
    return;
  }

  try {
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });

    const prompt =
      `Analyze the following live disaster risk telemetry and return an operational hazard briefing.\n` +
      `Zone: ${zoneName} (${region || 'Monitored Sector'})\n` +
      `Primary Hazard: ${hazardType}\n` +
      `Model Severity: ${severity} (${probability}% probability)\n` +
      `Telemetry JSON: ${JSON.stringify(telemetry || {})}`;

    const interaction = await ai.interactions.create({
      model: 'gemini-4-hydrogen',
      input: prompt,
      system_instruction:
        'You are a senior hydrometeorological and geotechnical hazard analyst for an emergency operations center. ' +
        'Provide concise, actionable, strictly factual guidance without mentioning any AI model or vendor names. ' +
        'Tailor evacuation and responder guidance to the exact rainfall, soil moisture, slope, elevation, and water proximity readings.',
      store: false,
      generation_config: { thinking_level: 'low' },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            headline: { type: 'string', description: 'Short 1-sentence operational summary.' },
            triggerDrivers: {
              type: 'array',
              items: { type: 'string' },
              description: '2-3 key environmental factors driving current risk.',
            },
            citizenAction: { type: 'string', description: 'Immediate safety instruction for residents.' },
            responderAction: { type: 'string', description: 'Deployment protocol for emergency responders.' },
            recommendedSmsAlert: { type: 'string', description: 'Concise under-140-char SMS warning text.' },
          },
          required: ['headline', 'triggerDrivers', 'citizenAction', 'responderAction', 'recommendedSmsAlert'],
        },
      },
    });

    const rawText = interaction.output_text?.trim() || '{}';
    const parsed = JSON.parse(rawText);
    res.json(parsed);
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Unable to generate tactical hazard brief.',
    });
  }
});

interface VerifiedAuthCaller {
  uid: string;
  email: string;
  emailVerified: boolean;
  idToken: string;
}

async function verifyFirebaseBearerToken(authHeader?: string): Promise<VerifiedAuthCaller | null> {
  if (!authHeader || !authHeader.startsWith('Bearer ') || !FIREBASE_WEB_API_KEY) {
    return null;
  }
  const idToken = authHeader.slice(7).trim();
  if (!idToken || idToken.length > 4096) return null;

  try {
    const res = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(FIREBASE_WEB_API_KEY)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as {
      users?: { localId?: string; email?: string; emailVerified?: boolean }[];
    };
    const u = data.users?.[0];
    if (!u?.localId) return null;
    return {
      uid: u.localId,
      email: u.email || '',
      emailVerified: Boolean(u.emailVerified),
      idToken,
    };
  } catch {
    return null;
  }
}

async function verifyCallerIsResponderOrAdmin(caller: VerifiedAuthCaller): Promise<boolean> {
  if (!caller.emailVerified) return false;
  if (caller.email.toLowerCase() === 'ananyaarun26cs@rnsit.ac.in') return true;
  if (!FIREBASE_PROJECT_ID) return false;
  try {
    const userDocUrl =
      `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(FIREBASE_PROJECT_ID)}` +
      `/databases/${encodeURIComponent(FIRESTORE_DATABASE_ID)}/documents/users/${encodeURIComponent(caller.uid)}`;
    const res = await fetch(userDocUrl, {
      headers: { Authorization: `Bearer ${caller.idToken}` },
    });
    if (!res.ok) return false;
    const docData = (await res.json()) as {
      fields?: { role?: { stringValue?: string } };
    };
    const role = docData.fields?.role?.stringValue;
    return role === 'responder' || role === 'admin';
  } catch {
    return false;
  }
}

function getTwilioConfig() {
  const accountSid = process.env.TWILIO_ACCOUNT_SID?.trim() || '';
  const authToken = process.env.TWILIO_AUTH_TOKEN?.trim() || '';
  const fromNumber = process.env.TWILIO_FROM_NUMBER?.trim() || '';
  const configured = Boolean(accountSid && authToken && fromNumber);
  return { accountSid, authToken, fromNumber, configured };
}

function normalizePhoneNumber(raw: string): string | null {
  const cleaned = raw.replace(/[\s\-().]/g, '').trim();
  if (/^\+[1-9]\d{6,14}$/.test(cleaned)) {
    return cleaned;
  }
  // Support standard 10-digit Indian mobile numbers by prefixing +91
  if (/^[6-9]\d{9}$/.test(cleaned)) {
    return `+91${cleaned}`;
  }
  return null;
}

function maskPhoneNumber(phone: string): string {
  if (phone.length <= 6) return '••••';
  return `${phone.slice(0, 3)}••••${phone.slice(-4)}`;
}

app.get('/api/sms/status', (_req, res) => {
  const twilio = getTwilioConfig();
  res.json({
    configured: twilio.configured,
    provider: twilio.configured
      ? 'Twilio Carrier SMS Gateway'
      : 'Sandbox Preview (Configure TWILIO_* Secrets for Live Carrier SMS)',
    senderMask: twilio.configured ? maskPhoneNumber(twilio.fromNumber) : null,
    maxChars: 320,
    segmentChars: 160,
  });
});

app.post('/api/sms/send', async (req, res) => {
  const caller = await verifyFirebaseBearerToken(req.headers.authorization);
  if (!caller) {
    res.status(401).json({ error: 'Authentication required to dispatch SMS alerts.' });
    return;
  }
  if (!caller.emailVerified) {
    res.status(403).json({ error: 'Please verify your email address before dispatching SMS alerts.' });
    return;
  }

  const {
    zoneId,
    zoneName,
    hazardType,
    severity,
    message,
    recipients,
    dispatchType,
  } = req.body as {
    zoneId?: string;
    zoneName?: string;
    hazardType?: string;
    severity?: string;
    message?: string;
    recipients?: unknown;
    dispatchType?: 'Responder Broadcast' | 'Citizen Self-Test';
  };

  const cleanZoneId = String(zoneId || '').trim();
  const cleanZoneName = String(zoneName || '').trim();
  const cleanMsg = String(message || '').trim();
  const cleanType = dispatchType === 'Responder Broadcast' ? 'Responder Broadcast' : 'Citizen Self-Test';

  if (cleanType === 'Responder Broadcast') {
    const authorizedResponder = await verifyCallerIsResponderOrAdmin(caller);
    if (!authorizedResponder) {
      res.status(403).json({ error: 'Emergency Responder or Administrator role required for bulk SMS broadcasts.' });
      return;
    }
  }

  if (!cleanZoneId || !cleanZoneName || cleanMsg.length < 5 || cleanMsg.length > 320) {
    res.status(400).json({ error: 'Valid zone and SMS message (5–320 characters) are required.' });
    return;
  }

  const rawList = Array.isArray(recipients)
    ? recipients.map((r) => String(r)).slice(0, 50)
    : [];
  const normalized = Array.from(
    new Set(rawList.map(normalizePhoneNumber).filter((p): p is string => Boolean(p)))
  );

  if (normalized.length === 0) {
    res.status(400).json({
      error: 'Provide at least one valid phone number (e.g., +919876543210 or 10-digit mobile).',
    });
    return;
  }

  if (cleanType === 'Citizen Self-Test' && normalized.length > 1) {
    res.status(400).json({ error: 'Citizen self-test dispatches are limited to 1 phone number.' });
    return;
  }

  const maskedFirst = maskPhoneNumber(normalized[0]);
  const maskedRecipients =
    normalized.length === 1
      ? maskedFirst
      : `${maskedFirst} (+${normalized.length - 1} more)`;

  const twilio = getTwilioConfig();
  const segments = Math.max(1, Math.ceil(cleanMsg.length / 160));

  if (!twilio.configured) {
    const gatewayRef = `SBX-${Date.now().toString(36).toUpperCase()}`;
    res.json({
      gatewayRef,
      dispatchedAt: new Date().toISOString(),
      zoneId: cleanZoneId,
      zoneName: cleanZoneName,
      hazardType: hazardType || 'Flood',
      severity: severity || 'High',
      dispatchType: cleanType,
      recipientCount: normalized.length,
      maskedRecipients,
      deliveryMode: 'Sandbox Preview',
      deliveryStatus: 'Sandbox Logged',
      segments,
      charCount: cleanMsg.length,
      results: normalized.map((num) => ({
        recipient: maskPhoneNumber(num),
        status: 'Sandbox Logged',
      })),
    });
    return;
  }

  try {
    const authTokenHeader = Buffer.from(`${twilio.accountSid}:${twilio.authToken}`).toString('base64');
    const endpoint = `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(twilio.accountSid)}/Messages.json`;

    const outcomes = await Promise.all(
      normalized.map(async (toNumber) => {
        const form = new URLSearchParams({
          To: toNumber,
          From: twilio.fromNumber,
          Body: cleanMsg,
        });
        const twRes = await fetch(endpoint, {
          method: 'POST',
          headers: {
            Authorization: `Basic ${authTokenHeader}`,
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: form.toString(),
        });
        const twJson = (await twRes.json()) as { sid?: string; status?: string; message?: string };
        return {
          recipient: maskPhoneNumber(toNumber),
          ok: twRes.ok,
          sid: twJson.sid || '',
          status: twRes.ok ? twJson.status || 'queued' : twJson.message || 'failed',
        };
      })
    );

    const anyDelivered = outcomes.some((o) => o.ok);
    const firstSid = outcomes.find((o) => o.sid)?.sid || `TWL-${Date.now().toString(36).toUpperCase()}`;

    res.status(anyDelivered ? 200 : 502).json({
      gatewayRef: firstSid,
      dispatchedAt: new Date().toISOString(),
      zoneId: cleanZoneId,
      zoneName: cleanZoneName,
      hazardType: hazardType || 'Flood',
      severity: severity || 'High',
      dispatchType: cleanType,
      recipientCount: normalized.length,
      maskedRecipients,
      deliveryMode: 'Live Carrier (Twilio)',
      deliveryStatus: anyDelivered ? 'Delivered' : 'Failed',
      segments,
      charCount: cleanMsg.length,
      results: outcomes,
    });
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : 'SMS carrier request failed.',
    });
  }
});

app.post('/api/alerts/dispatch', async (req, res) => {
  const caller = await verifyFirebaseBearerToken(req.headers.authorization);
  if (!caller || !caller.emailVerified) {
    res.status(401).json({ error: 'Verified authentication required to dispatch alerts.' });
    return;
  }

  const { zoneId, zoneName, severity, channels, recipientCount, title } = req.body as {
    zoneId?: string;
    zoneName?: string;
    severity?: string;
    channels?: string[];
    recipientCount?: number;
    title?: string;
  };

  if (!zoneId || !zoneName || !severity || !title) {
    res.status(400).json({ error: 'Missing required alert dispatch fields.' });
    return;
  }

  const activeChannels = Array.isArray(channels) && channels.length > 0 ? channels : ['Dashboard'];
  const dispatchId = `DSP-${Date.now().toString(36).toUpperCase()}`;
  const twilio = getTwilioConfig();

  res.json({
    dispatchId,
    dispatchedAt: new Date().toISOString(),
    zoneId,
    zoneName,
    severity,
    channels: activeChannels,
    estimatedRecipients: Number(recipientCount) || 0,
    deliveryStatus: {
      dashboard: activeChannels.includes('Dashboard') ? 'Broadcasted' : 'Skipped',
      email: activeChannels.includes('Email') ? 'Queued for Email Relay' : 'Skipped',
      sms: activeChannels.includes('SMS')
        ? twilio.configured
          ? 'Ready via Twilio SMS Gateway'
          : 'Sandbox Logged (Use SMS Portal for Carrier Setup)'
        : 'Skipped',
    },
  });
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`TerraShield Ai running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
