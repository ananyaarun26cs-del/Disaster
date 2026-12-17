import { useEffect, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { SlidersHorizontal } from 'lucide-react';
import { SeverityLabel } from '../components/SeverityLabel';
import { usePlatformData } from '../context/PlatformDataContext';
import {
  DISASTER_FREQUENCY_BY_LOCATION,
  HISTORICAL_DISASTERS,
  MODEL_BENCHMARKS,
} from '../data/seedData';
import { HazardType, RiskPredictionResult } from '../types/disaster';

interface HistoricalResponse {
  provenance?: string;
  range: { startDate: string; endDate: string; days: number };
  summary: {
    totalPrecipitationMm: number;
    maxDailyPrecipitationMm: number;
    heavyRainDays: number;
    avgTempFluctuationC: number;
  };
  series: {
    date: string;
    tempMaxC: number;
    tempMinC: number;
    tempRangeC: number;
    precipitationMm: number;
    windMaxKmh: number;
  }[];
}

interface ComparisonResponse {
  compareYear: number;
  currentRange: string;
  historicalRange: string;
  deltas: {
    currentRainTotalMm: number;
    historicalRainTotalMm: number;
    rainDeltaMm: number;
    currentAvgTempMaxC: number;
    historicalAvgTempMaxC: number;
    tempDeltaC: number;
  };
  series: {
    dayLabel: string;
    currentRainMm: number;
    historicalRainMm: number;
    currentTempMaxC: number;
    historicalTempMaxC: number;
  }[];
}

const DARK_TOOLTIP_STYLE = {
  fontSize: '12px',
  borderRadius: '8px',
  backgroundColor: '#07142b',
  border: '1px solid #0284c7',
  color: '#f8fafc',
};

export function AnalyticsPage() {
  const { zones } = usePlatformData();
  const [selectedZoneId, setSelectedZoneId] = useState(zones[0]?.id || 'wayanad-meppadi');
  const [daysWindow, setDaysWindow] = useState<30 | 90 | 180>(90);
  const [histData, setHistData] = useState<HistoricalResponse | null>(null);
  const [histLoading, setHistLoading] = useState(false);
  const [histError, setHistError] = useState<string | null>(null);

  const [compareYear, setCompareYear] = useState<number>(2018);
  const [compareData, setCompareData] = useState<ComparisonResponse | null>(null);
  const [compareLoading, setCompareLoading] = useState(false);

  const [eventFilter, setEventFilter] = useState<'All' | HazardType>('All');

  const [simRain, setSimRain] = useState(32);
  const [simAccum, setSimAccum] = useState(145);
  const [simSoil, setSimSoil] = useState(0.42);
  const [simSlope, setSimSlope] = useState(24);
  const [simTempDelta, setSimTempDelta] = useState(8.5);
  const [simHumidity, setSimHumidity] = useState(86);
  const [simWind, setSimWind] = useState(28);
  const [simElevation, setSimElevation] = useState(920);
  const [simWaterKm, setSimWaterKm] = useState(1.2);
  const [simHazard, setSimHazard] = useState<HazardType>('Landslide');
  const [simResult, setSimResult] = useState<RiskPredictionResult | null>(null);

  const selectedZone = zones.find((z) => z.id === selectedZoneId) || zones[0];

  useEffect(() => {
    if (!selectedZone) return;
    let active = true;
    setHistLoading(true);
    setHistError(null);

    fetch(
      `/api/weather/historical?lat=${selectedZone.lat}&lng=${selectedZone.lng}&days=${daysWindow}`
    )
      .then(async (res) => {
        const body = await res.json();
        if (!res.ok) throw new Error(body.error || 'Failed to load historical data');
        return body as HistoricalResponse;
      })
      .then((data) => {
        if (active) setHistData(data);
      })
      .catch((err) => {
        if (active) setHistError(err instanceof Error ? err.message : 'Unable to load archive');
      })
      .finally(() => {
        if (active) setHistLoading(false);
      });

    return () => {
      active = false;
    };
  }, [selectedZone?.id, selectedZone?.lat, selectedZone?.lng, daysWindow]);

  useEffect(() => {
    if (!selectedZone) return;
    let active = true;
    setCompareLoading(true);
    fetch(
      `/api/weather/compare?lat=${selectedZone.lat}&lng=${selectedZone.lng}&year=${compareYear}`
    )
      .then((r) => r.json())
      .then((d: ComparisonResponse) => {
        if (active && d.series) setCompareData(d);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setCompareLoading(false);
      });
    return () => {
      active = false;
    };
  }, [selectedZone?.id, selectedZone?.lat, selectedZone?.lng, compareYear]);

  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/risk/predict', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        rainfallMmH: simRain,
        accumulated24hMm: simAccum,
        soilMoisture: simSoil,
        slopeDeg: simSlope,
        tempDeltaC: simTempDelta,
        humidityPct: simHumidity,
        windSpeedKmh: simWind,
        elevationM: simElevation,
        waterProximityKm: simWaterKm,
        hazardType: simHazard,
      }),
    })
      .then((r) => r.json())
      .then((d: RiskPredictionResult) => setSimResult(d))
      .catch(() => {});
    return () => controller.abort();
  }, [
    simRain,
    simAccum,
    simSoil,
    simSlope,
    simTempDelta,
    simHumidity,
    simWind,
    simElevation,
    simWaterKm,
    simHazard,
  ]);

  const filteredEvents =
    eventFilter === 'All'
      ? HISTORICAL_DISASTERS
      : HISTORICAL_DISASTERS.filter((ev) => ev.hazardType === eventFilter);

  return (
    <div className="space-y-8">
      <div className="space-y-1">
        <h1 className="text-2xl font-bold tracking-tight text-white text-balance">
          Historical Disaster Data &amp; Reanalysis Archive
        </h1>
        <p className="text-sm text-slate-300 max-w-3xl">
          Separates multi-decade ERA5 weather records (1940–present) from verified disaster-event training records to benchmark Random Forest, XGBoost, and LSTM models.
        </p>
      </div>

      {/* Section 1: Historical vs Current Weather Comparison */}
      <div className="bg-[#0b1930] border border-sky-800/50 rounded-xl p-5 space-y-5 shadow-[inset_0_1px_0_rgba(56,189,248,0.08)]">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-sky-900/50 pb-4">
          <div>
            <h2 className="text-base font-semibold text-white">
              Historical vs. Current Weather Comparison (30-Day Window)
            </h2>
            <p className="text-xs text-slate-400">
              {compareData
                ? `Current (${compareData.currentRange}) vs. Baseline (${compareData.historicalRange}) · ERA5 Reanalysis`
                : 'Comparing seasonal precipitation & temperature anomalies...'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <select
              value={selectedZoneId}
              onChange={(e) => setSelectedZoneId(e.target.value)}
              aria-label="Select zone for historical comparison"
              className="px-3 py-1.5 text-xs font-medium bg-[#081326] border border-sky-800/60 rounded-lg text-slate-100"
            >
              {zones.map((z) => (
                <option key={z.id} value={z.id}>
                  {z.name}
                </option>
              ))}
            </select>

            <select
              value={compareYear}
              onChange={(e) => setCompareYear(Number(e.target.value))}
              aria-label="Select comparison baseline year"
              className="px-3 py-1.5 text-xs font-medium bg-[#081326] border border-sky-800/60 rounded-lg text-slate-100"
            >
              <option value={2024}>Compare vs. 2024</option>
              <option value={2023}>Compare vs. 2023</option>
              <option value={2022}>Compare vs. 2022</option>
              <option value={2018}>Compare vs. 2018</option>
              <option value={2015}>Compare vs. 2015</option>
              <option value={2005}>Compare vs. 2005</option>
              <option value={1990}>Compare vs. 1990</option>
              <option value={1960}>Compare vs. 1960</option>
            </select>
          </div>
        </div>

        {compareData && (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-3.5 bg-[#081326] border border-sky-900/50 rounded-lg">
              <p className="text-xs text-slate-400">Current 30d Rainfall</p>
              <p className="text-xl font-bold font-mono tabular-nums text-white">
                {compareData.deltas.currentRainTotalMm} mm
              </p>
            </div>
            <div className="p-3.5 bg-[#081326] border border-sky-900/50 rounded-lg">
              <p className="text-xs text-slate-400">{compareYear} 30d Rainfall</p>
              <p className="text-xl font-bold font-mono tabular-nums text-white">
                {compareData.deltas.historicalRainTotalMm} mm
              </p>
            </div>
            <div className="p-3.5 bg-[#081326] border border-sky-900/50 rounded-lg">
              <p className="text-xs text-slate-400">Rainfall Anomaly Δ</p>
              <p
                className={`text-xl font-bold font-mono tabular-nums ${
                  compareData.deltas.rainDeltaMm >= 0 ? 'text-sky-300' : 'text-amber-300'
                }`}
              >
                {compareData.deltas.rainDeltaMm >= 0 ? '+' : ''}
                {compareData.deltas.rainDeltaMm} mm
              </p>
            </div>
            <div className="p-3.5 bg-[#081326] border border-sky-900/50 rounded-lg">
              <p className="text-xs text-slate-400">Mean Max Temp Δ</p>
              <p
                className={`text-xl font-bold font-mono tabular-nums ${
                  compareData.deltas.tempDeltaC >= 0 ? 'text-red-400' : 'text-sky-300'
                }`}
              >
                {compareData.deltas.tempDeltaC >= 0 ? '+' : ''}
                {compareData.deltas.tempDeltaC} °C
              </p>
            </div>
          </div>
        )}

        <div className="h-64 w-full">
          {compareLoading ? (
            <div className="h-full bg-[#081326] border border-sky-900/50 rounded-lg flex items-center justify-center text-xs text-slate-400">
              Loading ERA5 baseline comparison...
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={compareData?.series || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e3a5f" />
                <XAxis dataKey="dayLabel" tick={{ fontSize: 10, fill: '#94a3b8' }} stroke="#1e3a5f" minTickGap={16} />
                <YAxis tick={{ fontSize: 10, fill: '#94a3b8' }} stroke="#1e3a5f" width={35} />
                <Tooltip contentStyle={DARK_TOOLTIP_STYLE} />
                <Legend wrapperStyle={{ fontSize: '12px', color: '#cbd5e1' }} />
                <Line
                  type="monotone"
                  dataKey="currentRainMm"
                  name="Current Rain (mm)"
                  stroke="#38bdf8"
                  strokeWidth={2}
                  dot={false}
                />
                <Line
                  type="monotone"
                  dataKey="historicalRainMm"
                  name={`${compareYear} Rain (mm)`}
                  stroke="#94a3b8"
                  strokeDasharray="4 4"
                  strokeWidth={1.8}
                  dot={false}
                />
              </LineChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>

      {/* Section 2: Multi-Month Historical Weather Archive */}
      <div className="bg-[#0b1930] border border-sky-800/50 rounded-xl p-5 space-y-5 shadow-[inset_0_1px_0_rgba(56,189,248,0.08)]">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-sky-900/50 pb-4">
          <div>
            <h2 className="text-base font-semibold text-white">
              Past Rainfall Patterns &amp; Temperature Variations
            </h2>
            <p className="text-xs text-slate-400">
              {histData
                ? `${histData.range.startDate} to ${histData.range.endDate} · ${histData.provenance || 'Historical Weather Records'}`
                : 'Loading historical weather archive...'}
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 bg-[#081326] border border-sky-900/50 rounded-lg">
            {([30, 90, 180] as const).map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setDaysWindow(d)}
                className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                  daysWindow === d
                    ? 'bg-sky-600 text-white'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {d}D
              </button>
            ))}
          </div>
        </div>

        {histError && (
          <div className="p-3 bg-red-950/60 border border-red-700/60 rounded-lg text-xs text-red-200">
            {histError}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="space-y-2">
            <p className="text-xs font-semibold text-sky-300">Daily Precipitation Pattern (mm)</p>
            <div className="h-56 w-full">
              {histLoading ? (
                <div className="h-full bg-[#081326] border border-sky-900/50 rounded-lg flex items-center justify-center text-xs text-slate-400">
                  Loading precipitation series...
                </div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={histData?.series || []}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e3a5f" />
                    <XAxis dataKey="date" tick={{ fontSize: 10, fill: '#94a3b8' }} stroke="#1e3a5f" minTickGap={24} />
                    <YAxis tick={{ fontSize: 10, fill: '#94a3b8' }} stroke="#1e3a5f" width={35} />
                    <Tooltip contentStyle={DARK_TOOLTIP_STYLE} />
                    <Area
                      type="monotone"
                      dataKey="precipitationMm"
                      name="Rainfall (mm)"
                      stroke="#38bdf8"
                      fill="#0ea5e933"
                      strokeWidth={1.8}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-xs font-semibold text-sky-300">
              Temperature Extremes &amp; Diurnal Variations (°C)
            </p>
            <div className="h-56 w-full">
              {histLoading ? (
                <div className="h-full bg-[#081326] border border-sky-900/50 rounded-lg flex items-center justify-center text-xs text-slate-400">
                  Loading temperature series...
                </div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={histData?.series || []}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e3a5f" />
                    <XAxis dataKey="date" tick={{ fontSize: 10, fill: '#94a3b8' }} stroke="#1e3a5f" minTickGap={24} />
                    <YAxis tick={{ fontSize: 10, fill: '#94a3b8' }} stroke="#1e3a5f" width={35} />
                    <Tooltip contentStyle={DARK_TOOLTIP_STYLE} />
                    <Line
                      type="monotone"
                      dataKey="tempMaxC"
                      name="Max °C"
                      stroke="#f87171"
                      dot={false}
                      strokeWidth={1.5}
                    />
                    <Line
                      type="monotone"
                      dataKey="tempRangeC"
                      name="Diurnal ΔT °C"
                      stroke="#fbbf24"
                      dot={false}
                      strokeWidth={1.5}
                    />
                  </LineChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Section 3: Separate Historical Disaster-Event Dataset & Location Frequency */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 bg-[#0b1930] border border-sky-800/50 rounded-xl p-5 space-y-4">
          <div>
            <h2 className="text-base font-semibold text-white">
              Disaster Frequency by Location
            </h2>
            <p className="text-xs text-slate-400">
              Verified historical flood, landslide, and extreme-weather event counts (separate from weather archive)
            </p>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={DISASTER_FREQUENCY_BY_LOCATION}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e3a5f" />
                <XAxis dataKey="location" tick={{ fontSize: 10, fill: '#94a3b8' }} stroke="#1e3a5f" />
                <YAxis tick={{ fontSize: 10, fill: '#94a3b8' }} stroke="#1e3a5f" width={28} />
                <Tooltip contentStyle={DARK_TOOLTIP_STYLE} />
                <Legend wrapperStyle={{ fontSize: '11px', color: '#cbd5e1' }} />
                <Bar dataKey="floods" name="Floods" fill="#38bdf8" radius={[2, 2, 0, 0]} />
                <Bar dataKey="landslides" name="Landslides" fill="#fb923c" radius={[2, 2, 0, 0]} />
                <Bar dataKey="anomalies" name="Anomalies" fill="#facc15" radius={[2, 2, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-7 bg-[#0b1930] border border-sky-800/50 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-sky-900/50 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-white">
                Historical Disaster-Event Training Dataset
              </h2>
              <p className="text-xs text-slate-400">
                Separate flood, landslide &amp; severe-weather event records used to train and validate prediction models
              </p>
            </div>

            <div className="flex items-center gap-1 p-1 bg-[#081326] border border-sky-900/50 rounded-lg">
              {(['All', 'Flood', 'Landslide', 'Weather Anomaly'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setEventFilter(tab)}
                  className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                    eventFilter === tab
                      ? 'bg-sky-600 text-white'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {tab === 'All' ? 'All' : tab}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-sky-900/60 bg-[#081326] text-sky-300 font-semibold">
                  <th className="py-2.5 px-4">Event &amp; Impact</th>
                  <th className="py-2.5 px-4">Hazard</th>
                  <th className="py-2.5 px-4 text-right">24h Rain</th>
                  <th className="py-2.5 px-4 text-right">Soil / Slope</th>
                  <th className="py-2.5 px-4 text-right">Affected</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-sky-900/40">
                {filteredEvents.map((ev) => (
                  <tr key={ev.id} className="hover:bg-[#102344]">
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-100">
                        {ev.month} {ev.year} · {ev.location}
                      </div>
                      <div className="text-slate-400 mt-0.5">{ev.impactSummary}</div>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <SeverityLabel severity={ev.severity} showIcon={false} />
                      <div className="text-slate-400">{ev.hazardType}</div>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-sky-200 whitespace-nowrap">
                      {ev.peakRainfallMm24h} mm
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-300 whitespace-nowrap">
                      {ev.soilMoistureIndex} · {ev.slopeDeg}°
                    </td>
                    <td className="py-3 px-4 text-right text-slate-300 whitespace-nowrap">
                      {ev.affectedPopulation}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Section 4: AI Prediction Engine Simulator & Model Evaluation */}
      <div className="bg-[#0b1930] border border-sky-800/50 rounded-xl p-5 space-y-5 shadow-[inset_0_1px_0_rgba(56,189,248,0.08)]">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-sky-900/50 pb-4">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="w-4 h-4 text-sky-400" aria-hidden="true" />
            <div>
              <h2 className="text-base font-semibold text-white">
                AI Prediction Engine Simulator (Hazard-Specific Factors)
              </h2>
              <p className="text-xs text-slate-400">
                Tests Random Forest, XGBoost, and LSTM outputs using Flood, Landslide, and Weather Anomaly factors
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1 p-1 bg-[#081326] border border-sky-900/50 rounded-lg">
            {(['Flood', 'Landslide', 'Weather Anomaly'] as const).map((h) => (
              <button
                key={h}
                type="button"
                onClick={() => setSimHazard(h)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  simHazard === h
                    ? 'bg-sky-600 text-white'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {h}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="block space-y-1">
              <div className="flex justify-between text-xs">
                <span className="font-medium text-slate-300">Rainfall Intensity</span>
                <span className="font-mono font-semibold tabular-nums text-sky-300">{simRain} mm/h</span>
              </div>
              <input type="range" min={0} max={80} step={1} value={simRain} onChange={(e) => setSimRain(Number(e.target.value))} className="w-full accent-sky-400" />
            </label>

            <label className="block space-y-1">
              <div className="flex justify-between text-xs">
                <span className="font-medium text-slate-300">Accumulated Rain (24h)</span>
                <span className="font-mono font-semibold tabular-nums text-sky-300">{simAccum} mm</span>
              </div>
              <input type="range" min={0} max={350} step={5} value={simAccum} onChange={(e) => setSimAccum(Number(e.target.value))} className="w-full accent-sky-400" />
            </label>

            <label className="block space-y-1">
              <div className="flex justify-between text-xs">
                <span className="font-medium text-slate-300">Soil Moisture</span>
                <span className="font-mono font-semibold tabular-nums text-sky-300">{simSoil.toFixed(2)} m³/m³</span>
              </div>
              <input type="range" min={0.1} max={0.6} step={0.01} value={simSoil} onChange={(e) => setSimSoil(Number(e.target.value))} className="w-full accent-sky-400" />
            </label>

            <label className="block space-y-1">
              <div className="flex justify-between text-xs">
                <span className="font-medium text-slate-300">Terrain Slope</span>
                <span className="font-mono font-semibold tabular-nums text-sky-300">{simSlope}°</span>
              </div>
              <input type="range" min={0} max={50} step={1} value={simSlope} onChange={(e) => setSimSlope(Number(e.target.value))} className="w-full accent-sky-400" />
            </label>

            <label className="block space-y-1">
              <div className="flex justify-between text-xs">
                <span className="font-medium text-slate-300">Elevation</span>
                <span className="font-mono font-semibold tabular-nums text-sky-300">{simElevation} m</span>
              </div>
              <input type="range" min={5} max={2500} step={25} value={simElevation} onChange={(e) => setSimElevation(Number(e.target.value))} className="w-full accent-sky-400" />
            </label>

            <label className="block space-y-1">
              <div className="flex justify-between text-xs">
                <span className="font-medium text-slate-300">River / Water Proximity</span>
                <span className="font-mono font-semibold tabular-nums text-sky-300">{simWaterKm.toFixed(1)} km</span>
              </div>
              <input type="range" min={0.2} max={25} step={0.2} value={simWaterKm} onChange={(e) => setSimWaterKm(Number(e.target.value))} className="w-full accent-sky-400" />
            </label>

            <label className="block space-y-1">
              <div className="flex justify-between text-xs">
                <span className="font-medium text-slate-300">Temperature Deviation (ΔT)</span>
                <span className="font-mono font-semibold tabular-nums text-sky-300">{simTempDelta.toFixed(1)} °C</span>
              </div>
              <input type="range" min={1} max={20} step={0.5} value={simTempDelta} onChange={(e) => setSimTempDelta(Number(e.target.value))} className="w-full accent-sky-400" />
            </label>

            <label className="block space-y-1">
              <div className="flex justify-between text-xs">
                <span className="font-medium text-slate-300">Humidity / Wind Speed</span>
                <span className="font-mono font-semibold tabular-nums text-sky-300">{simHumidity}% · {simWind} km/h</span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input type="range" min={20} max={100} step={1} value={simHumidity} onChange={(e) => setSimHumidity(Number(e.target.value))} className="w-full accent-sky-400" />
                <input type="range" min={5} max={110} step={1} value={simWind} onChange={(e) => setSimWind(Number(e.target.value))} className="w-full accent-sky-400" />
              </div>
            </label>
          </div>

          <div className="lg:col-span-5 bg-[#081326] border border-sky-900/60 rounded-xl p-4 space-y-4">
            {simResult && (
              <>
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-xs text-slate-400">AI-Generated Risk Estimate</p>
                    <p className="text-2xl font-bold font-mono tabular-nums text-white">
                      {simResult.ensembleProbability.toFixed(1)}%
                    </p>
                  </div>
                  <SeverityLabel severity={simResult.severity} />
                </div>

                <div className="grid grid-cols-3 gap-2 text-xs pt-2 border-t border-sky-900/50">
                  <div>
                    <span className="text-slate-400 block">Random Forest</span>
                    <span className="font-mono font-semibold text-white tabular-nums">
                      {simResult.models.randomForest}%
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400 block">XGBoost</span>
                    <span className="font-mono font-semibold text-white tabular-nums">
                      {simResult.models.xgboost}%
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400 block">LSTM</span>
                    <span className="font-mono font-semibold text-white tabular-nums">
                      {simResult.models.lstm}%
                    </span>
                  </div>
                </div>

                <div className="space-y-1.5 pt-2 border-t border-sky-900/50">
                  <p className="text-xs font-semibold text-sky-300">Validation Accuracy Benchmarks</p>
                  {MODEL_BENCHMARKS.map((m) => (
                    <div key={m.model} className="flex items-center justify-between text-xs">
                      <span className="text-slate-300">{m.model}</span>
                      <span className="font-mono tabular-nums text-white">
                        {m.accuracyPct}% · RMSE {m.rmse}
                      </span>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
