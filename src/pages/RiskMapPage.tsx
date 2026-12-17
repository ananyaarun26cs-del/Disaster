import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { FileText, Loader2, MapPin, Search } from 'lucide-react';
import { LeafletRiskMap } from '../components/LeafletRiskMap';
import { SeverityLabel } from '../components/SeverityLabel';
import { usePlatformData } from '../context/PlatformDataContext';
import { HazardType, LiveZoneTelemetry } from '../types/disaster';

interface GeocodeCandidate {
  id: number;
  name: string;
  region: string;
  lat: number;
  lng: number;
  elevationM: number;
}

interface TacticalBrief {
  headline: string;
  triggerDrivers: string[];
  citizenAction: string;
  responderAction: string;
  recommendedSmsAlert: string;
}

export function RiskMapPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { zones, shelters, liveWeatherByZoneId } = usePlatformData();

  const [hazardFilter, setHazardFilter] = useState<'All' | HazardType>('All');
  const [showZones, setShowZones] = useState(true);
  const [showShelters, setShowShelters] = useState(true);
  const [selectedZoneId, setSelectedZoneId] = useState<string>(
    searchParams.get('zone') || zones[0]?.id || 'guwahati-brahmaputra'
  );

  const [queryText, setQueryText] = useState('');
  const [searching, setSearching] = useState(false);
  const [candidates, setCandidates] = useState<GeocodeCandidate[]>([]);
  const [customInspection, setCustomInspection] = useState<{
    name: string;
    region: string;
    lat: number;
    lng: number;
    live: LiveZoneTelemetry;
  } | null>(null);

  const [briefLoading, setBriefLoading] = useState(false);
  const [briefError, setBriefError] = useState<string | null>(null);
  const [tacticalBrief, setTacticalBrief] = useState<TacticalBrief | null>(null);

  useEffect(() => {
    const paramZone = searchParams.get('zone');
    if (paramZone && zones.some((z) => z.id === paramZone)) {
      setSelectedZoneId(paramZone);
      setCustomInspection(null);
    }
  }, [searchParams, zones]);

  const filteredZones = useMemo(() => {
    if (hazardFilter === 'All') return zones;
    return zones.filter((z) => z.hazardType === hazardFilter);
  }, [zones, hazardFilter]);

  const selectedZone = useMemo(
    () => zones.find((z) => z.id === selectedZoneId) || zones[0],
    [zones, selectedZoneId]
  );

  const activeLive = customInspection
    ? customInspection.live
    : selectedZone
    ? liveWeatherByZoneId[selectedZone.id]
    : undefined;

  const handleGeocodeSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (queryText.trim().length < 2) return;
    setSearching(true);
    setCandidates([]);
    try {
      const res = await fetch(`/api/geocode?q=${encodeURIComponent(queryText.trim())}`);
      const data = (await res.json()) as { results?: GeocodeCandidate[] };
      setCandidates(data.results || []);
    } catch {
      setCandidates([]);
    } finally {
      setSearching(false);
    }
  };

  const inspectCandidate = async (c: GeocodeCandidate) => {
    setCandidates([]);
    setSearching(true);
    setTacticalBrief(null);
    setBriefError(null);
    try {
      const res = await fetch(`/api/weather/live?lat=${c.lat}&lng=${c.lng}`);
      const liveData = (await res.json()) as LiveZoneTelemetry;
      setCustomInspection({
        name: c.name,
        region: c.region,
        lat: c.lat,
        lng: c.lng,
        live: liveData,
      });
    } catch (err) {
      setBriefError(err instanceof Error ? err.message : 'Unable to fetch location telemetry.');
    } finally {
      setSearching(false);
    }
  };

  const handleGenerateBrief = async () => {
    const targetName = customInspection ? customInspection.name : selectedZone?.name;
    const targetRegion = customInspection ? customInspection.region : selectedZone?.region;
    const hazardType = activeLive?.prediction.dominantHazard || selectedZone?.hazardType || 'Flood';
    const severity = activeLive?.prediction.severity || selectedZone?.severity || 'Medium';
    const probability = activeLive?.prediction.ensembleProbability ?? selectedZone?.probability ?? 40;
    const telemetry = activeLive?.telemetry || {
      rainfallMmH: selectedZone?.rainfallMmH,
      soilMoisture: selectedZone?.soilMoisture,
      elevationM: selectedZone?.elevationM,
      slopeDeg: selectedZone?.slopeDeg,
      waterProximityKm: selectedZone?.waterProximityKm,
      tempDeltaC: selectedZone?.tempDeltaC,
    };

    setBriefLoading(true);
    setBriefError(null);
    try {
      const res = await fetch('/api/risk/tactical-brief', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          zoneName: targetName,
          region: targetRegion,
          hazardType,
          severity,
          probability,
          telemetry,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Briefing request failed');
      setTacticalBrief(data as TacticalBrief);
    } catch (err) {
      setBriefError(err instanceof Error ? err.message : 'Unable to generate operational brief.');
    } finally {
      setBriefLoading(false);
    }
  };

  const hourlyChartData = (activeLive?.hourlyForecast || []).slice(0, 12).map((h) => ({
    hour: h.time.slice(11, 16),
    rainfall: h.rainfallMm,
    temp: h.tempC,
  }));

  const inspectedSeverity = activeLive?.prediction.severity || selectedZone?.severity || 'Low';
  const inspectedProb = activeLive?.prediction.ensembleProbability ?? selectedZone?.probability ?? 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold tracking-tight text-white text-balance">
            Risk Zone Mapping &amp; Location Evaluator
          </h1>
          <p className="text-sm text-slate-300">
            Red (Very High), Orange (High), Yellow (Moderate), and Green (Low) zones powered by live weather, slope DEM, and AI probability scoring.
          </p>
        </div>

        <div className="relative w-full lg:w-96">
          <form onSubmit={handleGeocodeSearch} className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-sky-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
              <input
                type="text"
                value={queryText}
                onChange={(e) => setQueryText(e.target.value)}
                placeholder="Search any city or district..."
                className="w-full pl-9 pr-3 py-2 text-sm text-slate-100 placeholder:text-slate-400 bg-[#0b1930] border border-sky-800/60 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>
            <button
              type="submit"
              disabled={searching}
              className="px-4 py-2 text-xs font-semibold text-white bg-sky-600 rounded-lg hover:bg-sky-500 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {searching ? 'Searching...' : 'Evaluate'}
            </button>
          </form>

          {candidates.length > 0 && (
            <div className="absolute left-0 right-0 mt-1 bg-[#0b1930] border border-sky-700/70 rounded-lg shadow-xl z-30 divide-y divide-sky-900/50">
              {candidates.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => inspectCandidate(c)}
                  className="w-full text-left px-3.5 py-2.5 hover:bg-[#12274a] flex items-center justify-between gap-2 text-sm cursor-pointer"
                >
                  <div>
                    <div className="font-medium text-slate-100">{c.name}</div>
                    <div className="text-xs text-slate-400">{c.region}</div>
                  </div>
                  <span className="text-xs font-mono text-sky-300 tabular-nums">
                    {c.lat.toFixed(2)}, {c.lng.toFixed(2)}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-4 bg-[#0b1930] border border-sky-800/50 rounded-xl px-4 py-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-[#081326] border border-sky-900/50 rounded-lg">
          {(['All', 'Flood', 'Landslide', 'Weather Anomaly'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setHazardFilter(tab)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                hazardFilter === tab
                  ? 'bg-sky-600 text-white'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              {tab === 'All' ? 'All Hazards' : tab}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-5 text-xs font-medium text-slate-200">
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={showZones}
              onChange={(e) => setShowZones(e.target.checked)}
              className="rounded border-sky-700 bg-[#081326] text-sky-500 focus:ring-sky-500"
            />
            <span>Risk Zones ({filteredZones.length})</span>
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={showShelters}
              onChange={(e) => setShowShelters(e.target.checked)}
              className="rounded border-sky-700 bg-[#081326] text-sky-500 focus:ring-sky-500"
            />
            <span>Emergency Shelters ({shelters.length})</span>
          </label>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 space-y-3">
          <LeafletRiskMap
            zones={filteredZones}
            shelters={shelters}
            selectedZoneId={customInspection ? null : selectedZoneId}
            customPoint={
              customInspection
                ? {
                    name: customInspection.name,
                    lat: customInspection.lat,
                    lng: customInspection.lng,
                    severity: customInspection.live.prediction.severity,
                    probability: customInspection.live.prediction.ensembleProbability,
                  }
                : null
            }
            showZones={showZones}
            showShelters={showShelters}
            heightClass="h-[560px]"
            onSelectZone={(z) => {
              setCustomInspection(null);
              setTacticalBrief(null);
              setSelectedZoneId(z.id);
              setSearchParams({ zone: z.id });
            }}
          />

          <div className="flex flex-wrap items-center gap-5 text-xs text-slate-300">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-red-500 inline-block" aria-hidden="true" />
              Red: Very High Risk
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-orange-500 inline-block" aria-hidden="true" />
              Orange: High Risk
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-yellow-400 inline-block" aria-hidden="true" />
              Yellow: Moderate Risk
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 inline-block" aria-hidden="true" />
              Green: Low Risk
            </span>
          </div>

          <div className="flex flex-wrap gap-2 pt-1">
            {filteredZones.map((z) => (
              <button
                key={z.id}
                type="button"
                onClick={() => {
                  setCustomInspection(null);
                  setTacticalBrief(null);
                  setSelectedZoneId(z.id);
                  setSearchParams({ zone: z.id });
                }}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap cursor-pointer ${
                  !customInspection && selectedZoneId === z.id
                    ? 'bg-sky-600 text-white border-sky-400'
                    : 'bg-[#0b1930] text-slate-200 border-sky-900/60 hover:bg-[#112548]'
                }`}
              >
                {z.name.split('–')[0].trim()} · {z.probability.toFixed(0)}%
              </button>
            ))}
          </div>
        </div>

        <div className="lg:col-span-5 bg-[#0b1930] border border-sky-800/50 rounded-xl p-5 space-y-5 shadow-[inset_0_1px_0_rgba(56,189,248,0.08)]">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-1.5 text-xs text-sky-300">
                <MapPin className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{customInspection ? customInspection.region : selectedZone?.region}</span>
              </div>
              <h2 className="text-lg font-bold text-white">
                {customInspection ? customInspection.name : selectedZone?.name}
              </h2>
            </div>
            <div className="text-right shrink-0">
              <SeverityLabel severity={inspectedSeverity} />
              <p className="text-xl font-bold font-mono tabular-nums text-white mt-0.5">
                {inspectedProb.toFixed(1)}%
              </p>
              <span className="text-[11px] text-slate-400">AI-Generated Estimate</span>
            </div>
          </div>

          {customInspection && (
            <button
              type="button"
              onClick={() => setCustomInspection(null)}
              className="text-xs font-semibold text-sky-400 hover:underline cursor-pointer"
            >
              &larr; Return to monitored station ({selectedZone?.name})
            </button>
          )}

          {/* Live Observations & Terrain Features */}
          <div className="space-y-2 pt-3 border-t border-sky-900/50">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-sky-300">Live Observations &amp; Terrain DEM</span>
              <span className="text-slate-400">Open-Meteo + Copernicus</span>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="p-3 bg-[#081326] border border-sky-900/50 rounded-lg">
                <p className="text-xs text-slate-400">Rainfall Intensity (24h Peak)</p>
                <p className="text-base font-semibold font-mono tabular-nums text-sky-200 mt-0.5">
                  {(activeLive?.telemetry.peak24hRainfallMmH ?? selectedZone?.rainfallMmH ?? 0).toFixed(1)} mm/h
                </p>
              </div>
              <div className="p-3 bg-[#081326] border border-sky-900/50 rounded-lg">
                <p className="text-xs text-slate-400">Soil Moisture (0–28 cm)</p>
                <p className="text-base font-semibold font-mono tabular-nums text-white mt-0.5">
                  {(activeLive?.telemetry.soilMoisture ?? selectedZone?.soilMoisture ?? 0).toFixed(3)} m³/m³
                </p>
              </div>
              <div className="p-3 bg-[#081326] border border-sky-900/50 rounded-lg">
                <p className="text-xs text-slate-400">Terrain Slope / Elevation</p>
                <p className="text-base font-semibold font-mono tabular-nums text-white mt-0.5">
                  {(activeLive?.telemetry.slopeDeg ?? selectedZone?.slopeDeg ?? 6).toFixed(1)}° ·{' '}
                  {activeLive?.telemetry.elevationM ?? selectedZone?.elevationM} m
                </p>
              </div>
              <div className="p-3 bg-[#081326] border border-sky-900/50 rounded-lg">
                <p className="text-xs text-slate-400">Temp ΔT / Water Proximity</p>
                <p className="text-base font-semibold font-mono tabular-nums text-white mt-0.5">
                  {(activeLive?.telemetry.tempDeltaC ?? selectedZone?.tempDeltaC ?? 0).toFixed(1)} °C ·{' '}
                  {activeLive?.telemetry.waterProximityKm ?? selectedZone?.waterProximityKm} km
                </p>
              </div>
            </div>
          </div>

          {activeLive && (
            <div className="space-y-2 pt-3 border-t border-sky-900/50">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-sky-300">
                  AI Prediction Engine ({activeLive.prediction.dominantHazard})
                </span>
                <span className="text-slate-400">RF · XGBoost · LSTM</span>
              </div>
              <div className="grid grid-cols-3 gap-2 text-xs">
                <div className="p-2.5 bg-[#081326] border border-sky-900/50 rounded-lg">
                  <div className="text-slate-400">Random Forest</div>
                  <div className="font-mono font-semibold text-white tabular-nums mt-0.5">
                    {activeLive.prediction.models.randomForest}%
                  </div>
                </div>
                <div className="p-2.5 bg-[#081326] border border-sky-900/50 rounded-lg">
                  <div className="text-slate-400">XGBoost</div>
                  <div className="font-mono font-semibold text-white tabular-nums mt-0.5">
                    {activeLive.prediction.models.xgboost}%
                  </div>
                </div>
                <div className="p-2.5 bg-[#081326] border border-sky-900/50 rounded-lg">
                  <div className="text-slate-400">LSTM</div>
                  <div className="font-mono font-semibold text-white tabular-nums mt-0.5">
                    {activeLive.prediction.models.lstm}%
                  </div>
                </div>
              </div>
            </div>
          )}

          {hourlyChartData.length > 0 && (
            <div className="space-y-2 pt-3 border-t border-sky-900/50">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-sky-300">12-Hour Precipitation Forecast (mm)</span>
                <span className="text-slate-400">Forecast Data</span>
              </div>
              <div className="h-36 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={hourlyChartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e3a5f" />
                    <XAxis dataKey="hour" tick={{ fontSize: 10, fill: '#94a3b8' }} stroke="#1e3a5f" />
                    <YAxis tick={{ fontSize: 10, fill: '#94a3b8' }} stroke="#1e3a5f" width={28} />
                    <Tooltip
                      contentStyle={{
                        fontSize: '12px',
                        borderRadius: '8px',
                        backgroundColor: '#07142b',
                        border: '1px solid #0284c7',
                        color: '#f8fafc',
                      }}
                    />
                    <Bar dataKey="rainfall" name="Rain (mm)" fill="#38bdf8" radius={[3, 3, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          <div className="pt-3 border-t border-sky-900/50 space-y-3">
            <button
              type="button"
              onClick={handleGenerateBrief}
              disabled={briefLoading}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-sky-600 rounded-lg hover:bg-sky-500 transition-colors disabled:opacity-60 cursor-pointer"
            >
              {briefLoading ? (
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              ) : (
                <FileText className="w-4 h-4" aria-hidden="true" />
              )}
              <span>{briefLoading ? 'Synthesizing Brief...' : 'Generate Tactical Risk Brief'}</span>
            </button>

            {briefError && <p className="text-xs text-red-400">{briefError}</p>}

            {tacticalBrief && (
              <div className="p-4 bg-[#081326] border border-sky-800/60 rounded-lg space-y-2.5 text-xs text-slate-300">
                <p className="font-semibold text-white text-sm">{tacticalBrief.headline}</p>
                <p>
                  <strong className="text-sky-300">Key Drivers:</strong>{' '}
                  {tacticalBrief.triggerDrivers.join(' · ')}
                </p>
                <p>
                  <strong className="text-sky-300">Citizen Action:</strong> {tacticalBrief.citizenAction}
                </p>
                <p>
                  <strong className="text-sky-300">Responder Action:</strong> {tacticalBrief.responderAction}
                </p>
                <p className="font-mono bg-[#061124] border border-sky-900/60 p-2 rounded text-[11px] text-sky-200">
                  SMS Draft: {tacticalBrief.recommendedSmsAlert}
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
