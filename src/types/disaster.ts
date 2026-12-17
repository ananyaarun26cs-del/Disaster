export type HazardType = 'Flood' | 'Landslide' | 'Weather Anomaly';
export type SeverityLevel = 'Low' | 'Medium' | 'High' | 'Critical';
export type UserRole = 'general' | 'responder' | 'admin';

export interface UserProfile {
  uid: string;
  displayName: string;
  role: UserRole;
  requestedRole: 'none' | 'responder';
  organization: string;
  monitoredRegion: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface UserPrivateContact {
  email: string;
  phone: string;
  emailOptIn: boolean;
  smsOptIn: boolean;
  alertThreshold: 'Medium' | 'High' | 'Critical';
  updatedAt?: unknown;
}

export interface HazardZoneRecord {
  id: string;
  name: string;
  region: string;
  lat: number;
  lng: number;
  hazardType: HazardType;
  severity: SeverityLevel;
  probability: number;
  elevationM: number;
  slopeDeg?: number;
  waterProximityKm: number;
  rainfallMmH: number;
  accumulatedRainfall24h?: number;
  soilMoisture: number;
  tempDeltaC: number;
  humidityPct?: number;
  windSpeedKmh?: number;
  description: string;
  updatedBy?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface LiveZoneTelemetry {
  id: string;
  name: string;
  region: string;
  lat: number;
  lng: number;
  coordinates?: { lat: number; lng: number };
  historicalEvents: number;
  observedAt: string;
  provenance?: {
    weatherSource: string;
    terrainSource: string;
    predictionSource: string;
  };
  telemetry: {
    temperatureC: number;
    tempDeltaC: number;
    humidityPct: number;
    currentRainfallMmH: number;
    peak24hRainfallMmH: number;
    accumulated24hRainfallMm: number;
    accumulated72hRainfallMm: number;
    soilMoisture: number;
    soilMoistureDeep?: number;
    windSpeedKmh: number;
    pressureHpa: number;
    elevationM: number;
    slopeDeg: number;
    waterProximityKm: number;
  };
  dailyForecast: {
    date: string;
    tempMaxC: number;
    tempMinC: number;
    precipitationSumMm: number;
    precipProbabilityPct: number;
  }[];
  hourlyForecast: {
    time: string;
    tempC: number;
    rainfallMm: number;
    soilMoisture: number;
    windKmh: number;
    humidityPct?: number;
  }[];
  prediction: RiskPredictionResult;
}

export interface RiskPredictionResult {
  dominantHazard: HazardType;
  severity: SeverityLevel;
  ensembleProbability: number;
  provenanceTag?: 'AI-Generated Estimate';
  hazardBreakdown: {
    flood: number;
    landslide: number;
    weatherAnomaly: number;
  };
  models: {
    randomForest: number;
    xgboost: number;
    lstm: number;
  };
  featureWeights: {
    feature: string;
    value: number;
    unit: string;
    contribution: number;
  }[];
}

export interface ShelterRecord {
  id: string;
  name: string;
  region: string;
  lat: number;
  lng: number;
  capacity: number;
  occupied: number;
  elevationM: number;
  suppliesStatus: 'Full' | 'Adequate' | 'Low';
  status: 'Open' | 'Standby' | 'Full';
  updatedBy?: string;
}

export interface EarlyWarningAlert {
  id: string;
  zoneId: string;
  zoneName: string;
  hazardType: HazardType;
  severity: SeverityLevel;
  title: string;
  message: string;
  recommendedAction: string;
  channels: ('Email' | 'SMS' | 'Dashboard')[];
  recipientCount: number;
  status: 'Active' | 'Acknowledged' | 'Resolved';
  issuedBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AlertSubscriptionRecord {
  id: string;
  userId: string;
  zoneId: string;
  zoneName: string;
  minSeverity: 'Medium' | 'High' | 'Critical';
  emailEnabled: boolean;
  smsEnabled: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ThresholdConfig {
  rainfallHighMm: number;
  rainfallCriticalMm: number;
  soilMoistureHigh: number;
  soilMoistureCritical: number;
  tempAnomalyDeltaC: number;
  updatedBy?: string;
}

export interface HistoricalDisasterEvent {
  id: string;
  year: number;
  month: string;
  location: string;
  region: string;
  hazardType: HazardType;
  severity: SeverityLevel;
  peakRainfallMm24h: number;
  soilMoistureIndex: number;
  elevationM: number;
  slopeDeg: number;
  waterProximityKm: number;
  affectedPopulation: string;
  impactSummary: string;
}

export interface SmsDispatchRecord {
  id: string;
  zoneId: string;
  zoneName: string;
  hazardType: HazardType;
  severity: SeverityLevel;
  message: string;
  recipientCount: number;
  maskedRecipients: string;
  deliveryMode: 'Live Carrier (Twilio)' | 'Sandbox Preview';
  deliveryStatus: 'Delivered' | 'Queued' | 'Sandbox Logged' | 'Failed';
  dispatchType: 'Responder Broadcast' | 'Citizen Self-Test';
  gatewayRef: string;
  sentBy: string;
  createdAt?: unknown;
}
