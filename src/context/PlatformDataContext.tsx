import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  collection,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  where,
} from 'firebase/firestore';
import { OperationType, db, handleFirestoreError } from '../firebase';
import {
  BASELINE_ALERTS,
  BASELINE_SHELTERS,
  BASELINE_ZONES,
  DEFAULT_THRESHOLDS,
} from '../data/seedData';
import {
  AlertSubscriptionRecord,
  EarlyWarningAlert,
  HazardZoneRecord,
  LiveZoneTelemetry,
  ShelterRecord,
  SmsDispatchRecord,
  ThresholdConfig,
} from '../types/disaster';
import { useAuth } from './AuthContext';

interface PlatformDataContextValue {
  zones: HazardZoneRecord[];
  liveWeatherByZoneId: Record<string, LiveZoneTelemetry>;
  shelters: ShelterRecord[];
  alerts: EarlyWarningAlert[];
  subscriptions: AlertSubscriptionRecord[];
  smsDispatches: SmsDispatchRecord[];
  thresholds: ThresholdConfig;
  loadingLiveWeather: boolean;
  weatherError: string | null;
  lastSyncedAt: string | null;
  refreshLiveWeather: () => Promise<void>;
  refreshFirestoreData: () => Promise<void>;
}

const PlatformDataContext = createContext<PlatformDataContextValue | null>(null);

export function usePlatformData(): PlatformDataContextValue {
  const ctx = useContext(PlatformDataContext);
  if (!ctx) throw new Error('usePlatformData must be used inside PlatformDataProvider');
  return ctx;
}

export function PlatformDataProvider({ children }: { children: React.ReactNode }) {
  const { authReady, user, isResponder } = useAuth();
  const [firestoreZones, setFirestoreZones] = useState<HazardZoneRecord[]>([]);
  const [firestoreShelters, setFirestoreShelters] = useState<ShelterRecord[]>([]);
  const [firestoreAlerts, setFirestoreAlerts] = useState<EarlyWarningAlert[]>([]);
  const [subscriptions, setSubscriptions] = useState<AlertSubscriptionRecord[]>([]);
  const [smsDispatches, setSmsDispatches] = useState<SmsDispatchRecord[]>([]);
  const [thresholds, setThresholds] = useState<ThresholdConfig>(DEFAULT_THRESHOLDS);
  const [liveWeatherByZoneId, setLiveWeatherByZoneId] = useState<Record<string, LiveZoneTelemetry>>({});
  const [loadingLiveWeather, setLoadingLiveWeather] = useState(true);
  const [weatherError, setWeatherError] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);

  const refreshLiveWeather = useCallback(async () => {
    setLoadingLiveWeather(true);
    setWeatherError(null);
    try {
      const res = await fetch('/api/weather/batch-zones');
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || `HTTP ${res.status}`);
      }
      const data = (await res.json()) as {
        fetchedAt: string;
        zones: LiveZoneTelemetry[];
      };
      const map: Record<string, LiveZoneTelemetry> = {};
      for (const z of data.zones) {
        map[z.id] = z;
      }
      setLiveWeatherByZoneId(map);
      setLastSyncedAt(data.fetchedAt);
    } catch (err) {
      setWeatherError(err instanceof Error ? err.message : 'Unable to fetch live weather feed.');
    } finally {
      setLoadingLiveWeather(false);
    }
  }, []);

  const refreshFirestoreData = useCallback(async () => {
    try {
      const [zonesSnap, sheltersSnap, alertsSnap, thresholdsSnap] = await Promise.all([
        getDocs(query(collection(db, 'hazardZones'), limit(50))),
        getDocs(query(collection(db, 'shelters'), limit(50))),
        getDocs(query(collection(db, 'alerts'), orderBy('createdAt', 'desc'), limit(40))),
        getDocs(query(collection(db, 'thresholds'), limit(5))),
      ]);

      setFirestoreZones(
        zonesSnap.docs.map((d) => ({ ...(d.data() as HazardZoneRecord), id: d.id }))
      );
      setFirestoreShelters(
        sheltersSnap.docs.map((d) => ({ ...(d.data() as ShelterRecord), id: d.id }))
      );
      setFirestoreAlerts(
        alertsSnap.docs.map((d) => ({ ...(d.data() as EarlyWarningAlert), id: d.id }))
      );

      if (!thresholdsSnap.empty) {
        setThresholds(thresholdsSnap.docs[0].data() as ThresholdConfig);
      }
    } catch (err) {
      console.warn('Public Firestore collection read note:', err);
    }

    if (authReady && user) {
      try {
        const subSnap = await getDocs(
          query(
            collection(db, 'alertSubscriptions'),
            where('userId', '==', user.uid),
            limit(30)
          )
        );
        setSubscriptions(
          subSnap.docs.map((d) => ({ ...(d.data() as AlertSubscriptionRecord), id: d.id }))
        );
      } catch (err) {
        handleFirestoreError(err, OperationType.LIST, 'alertSubscriptions');
      }

      try {
        const smsQuery = isResponder
          ? query(collection(db, 'smsDispatches'), orderBy('createdAt', 'desc'), limit(25))
          : query(collection(db, 'smsDispatches'), where('sentBy', '==', user.uid), limit(25));
        const smsSnap = await getDocs(smsQuery);
        const rows = smsSnap.docs.map((d) => ({
          ...(d.data() as SmsDispatchRecord),
          id: d.id,
        }));
        rows.sort((a, b) => {
          const getMs = (val: unknown) => {
            if (val && typeof val === 'object' && 'toMillis' in val && typeof (val as { toMillis: () => number }).toMillis === 'function') {
              return (val as { toMillis: () => number }).toMillis();
            }
            return 0;
          };
          return getMs(b.createdAt) - getMs(a.createdAt);
        });
        setSmsDispatches(rows);
      } catch (err) {
        handleFirestoreError(err, OperationType.LIST, 'smsDispatches');
      }
    } else {
      setSubscriptions([]);
      setSmsDispatches([]);
    }
  }, [authReady, user, isResponder]);

  useEffect(() => {
    refreshLiveWeather();
  }, [refreshLiveWeather]);

  useEffect(() => {
    if (authReady) {
      refreshFirestoreData();
    }
  }, [authReady, refreshFirestoreData]);

  const zones = useMemo<HazardZoneRecord[]>(() => {
    const merged = new Map<string, HazardZoneRecord>();
    for (const base of BASELINE_ZONES) {
      merged.set(base.id, base);
    }
    for (const dbZone of firestoreZones) {
      merged.set(dbZone.id, dbZone);
    }
    // Overlay live Open-Meteo telemetry and dynamic threshold severity when available
    return Array.from(merged.values()).map((z) => {
      const live = liveWeatherByZoneId[z.id];
      if (!live) return z;

      const rain = live.telemetry.peak24hRainfallMmH;
      const soil = live.telemetry.soilMoisture;
      let dynamicSeverity = live.prediction.severity;
      if (rain >= thresholds.rainfallCriticalMm || soil >= thresholds.soilMoistureCritical) {
        dynamicSeverity = 'Critical';
      } else if (
        (rain >= thresholds.rainfallHighMm || soil >= thresholds.soilMoistureHigh) &&
        dynamicSeverity === 'Low'
      ) {
        dynamicSeverity = 'High';
      }

      return {
        ...z,
        elevationM: live.telemetry.elevationM || z.elevationM,
        slopeDeg: live.telemetry.slopeDeg ?? z.slopeDeg,
        waterProximityKm: live.telemetry.waterProximityKm || z.waterProximityKm,
        rainfallMmH: rain,
        accumulatedRainfall24h: live.telemetry.accumulated24hRainfallMm,
        soilMoisture: soil,
        tempDeltaC: live.telemetry.tempDeltaC,
        humidityPct: live.telemetry.humidityPct,
        windSpeedKmh: live.telemetry.windSpeedKmh,
        probability: live.prediction.ensembleProbability,
        severity: firestoreZones.some((fz) => fz.id === z.id) ? z.severity : dynamicSeverity,
      };
    });
  }, [firestoreZones, liveWeatherByZoneId, thresholds]);

  const shelters = useMemo<ShelterRecord[]>(() => {
    const merged = new Map<string, ShelterRecord>();
    for (const s of BASELINE_SHELTERS) merged.set(s.id, s);
    for (const s of firestoreShelters) merged.set(s.id, s);
    return Array.from(merged.values());
  }, [firestoreShelters]);

  const alerts = useMemo<EarlyWarningAlert[]>(() => {
    if (firestoreAlerts.length > 0) {
      return [...firestoreAlerts, ...BASELINE_ALERTS.filter((ba) => !firestoreAlerts.some((fa) => fa.id === ba.id))];
    }
    return BASELINE_ALERTS;
  }, [firestoreAlerts]);

  return (
    <PlatformDataContext.Provider
      value={{
        zones,
        liveWeatherByZoneId,
        shelters,
        alerts,
        subscriptions,
        smsDispatches,
        thresholds,
        loadingLiveWeather,
        weatherError,
        lastSyncedAt,
        refreshLiveWeather,
        refreshFirestoreData,
      }}
    >
      {children}
    </PlatformDataContext.Provider>
  );
}
