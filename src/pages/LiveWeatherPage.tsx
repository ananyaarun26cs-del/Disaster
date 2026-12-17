import { useEffect, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { RefreshCw, Search } from 'lucide-react';
import { usePlatformData } from '../context/PlatformDataContext';
import { LiveZoneTelemetry } from '../types/disaster';

interface SourceStatus {
  id: string;
  name: string;
  category: string;
  status: string;
  coverage: string;
}

interface GeocodeCandidate {
  id: number;
  name: string;
  region: string;
  lat: number;
  lng: number;
}

const DARK_TOOLTIP_STYLE = {
  fontSize: '12px',
  borderRadius: '8px',
  backgroundColor: '#07142b',
  border: '1px solid #0284c7',
  color: '#f8fafc',
};

export function LiveWeatherPage() {
  const { zones, liveWeatherByZoneId, loadingLiveWeather, refreshLiveWeather } = usePlatformData();
  const [selectedZoneId, setSelectedZoneId] = useState(zones[0]?.id || 'wayanad-meppadi');
  const [customCity, setCustomCity] = useState<{ name: string; region: string; live: LiveZoneTelemetry } | null>(null);
  const [searchInput, setSearchInput] = useState('');
  const [candidates, setCandidates] = useState<GeocodeCandidate[]>([]);
  const [searching, setSearching] = useState(false);
  const [sources, setSources] = useState<SourceStatus[]>([]);

  useEffect(() => {
    fetch('/api/sources/status')
      .then((r) => r.json())
      .then((d: { sources?: SourceStatus[] }) => setSources(d.sources || []))
      .catch(() => {});
  }, []);

  const selectedZone = zones.find((z) => z.id === selectedZoneId) || zones[0];
  const activeLive = customCity
    ? customCity.live
    : selectedZone
    ? liveWeatherByZoneId[selectedZone.id]
    : undefined;

  const handleCitySearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (searchInput.trim().length < 2) return;
    setSearching(true);
    try {
      const res = await fetch(`/api/geocode?q=${encodeURIComponent(searchInput.trim())}`);
      const data = (await res.json()) as { results?: GeocodeCandidate[] };
      setCandidates(data.results || []);
    } catch {
      setCandidates([]);
    } finally {
      setSearching(false);
    }
  };

  const selectCity = async (c: GeocodeCandidate) => {
    setCandidates([]);
    setSearching(true);
    try {
      const res = await fetch(`/api/weather/live?lat=${c.lat}&lng=${c.lng}`);
      const live = (await res.json()) as LiveZoneTelemetry;
      setCustomCity({ name: c.name, region: c.region, live });
    } finally {
      setSearching(false);
    }
  };

  const hourlySeries = (activeLive?.hourlyForecast || []).slice(0, 48).map((h) => ({
    label: h.time.slice(5, 16).replace('T', ' '),
    rainfallMm: h.rainfallMm,
    tempC: h.tempC,
    windKmh: h.windKmh,
    soilPct: Math.round(h.soilMoisture * 1000) / 10,
  }));

  return (
    <div className="space-y-8">
      {/* Header & Station Selector */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold tracking-tight text-white text-balance">
            Live Weather &amp; Soil Moisture Monitoring
          </h1>
          <p className="text-sm text-slate-300 max-w-2xl">
            Real-time meteorological observations, 72-hour precipitation forecasts, and subsurface soil saturation across Indian hazard stations.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <select
            value={selectedZoneId}
            onChange={(e) => {
              setSelectedZoneId(e.target.value);
              setCustomCity(null);
            }}
            aria-label="Select monitored weather station"
            className="px-3 py-2 text-xs font-medium bg-[#0b1930] border border-sky-800/60 rounded-lg text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
          >
            {zones.map((z) => (
              <option key={z.id} value={z.id}>
                {z.name}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => refreshLiveWeather()}
            disabled={loadingLiveWeather}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-sky-100 bg-[#0b1f3d] border border-sky-700/60 rounded-lg hover:bg-[#122c54] cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-sky-400 ${loadingLiveWeather ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>Sync Live</span>
          </button>
        </div>
      </div>

      {/* City Search Bar */}
      <div className="relative max-w-md">
        <form onSubmit={handleCitySearch} className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-sky-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Check live weather for any city (e.g. Kochi, Shimla)..."
              className="w-full pl-9 pr-3 py-2 text-sm text-slate-100 placeholder:text-slate-400 bg-[#0b1930] border border-sky-800/60 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
          </div>
          <button
            type="submit"
            disabled={searching}
            className="px-4 py-2 text-xs font-semibold text-white bg-sky-600 rounded-lg hover:bg-sky-500 cursor-pointer"
          >
            {searching ? 'Loading...' : 'Inspect'}
          </button>
        </form>

        {candidates.length > 0 && (
          <div className="absolute left-0 right-0 mt-1 bg-[#0b1930] border border-sky-700/70 rounded-lg shadow-xl z-20 divide-y divide-sky-900/50">
            {candidates.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => selectCity(c)}
                className="w-full text-left px-3.5 py-2 hover:bg-[#12274a] flex items-center justify-between text-sm cursor-pointer"
              >
                <span className="font-medium text-slate-100">{c.name}</span>
                <span className="text-xs text-slate-400">{c.region}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Live Observation Metrics Grid */}
      {activeLive ? (
        <>
          <div className="bg-[#0b1930] border border-sky-800/50 rounded-xl p-5 space-y-4 shadow-[inset_0_1px_0_rgba(56,189,248,0.08)]">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-sky-900/50 pb-3">
              <div>
                <h2 className="text-base font-bold text-white">
                  {customCity ? `${customCity.name} (${customCity.region})` : selectedZone?.name}
                </h2>
                <p className="text-xs text-slate-400">
                  Live Observation · Observed at {activeLive.observedAt} · {activeLive.provenance?.weatherSource}
                </p>
              </div>
              <span className="text-xs font-mono text-sky-300 tabular-nums">
                Elev {activeLive.telemetry.elevationM} m · Slope {activeLive.telemetry.slopeDeg}°
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
              <div className="p-3 bg-[#081326] border border-sky-900/50 rounded-lg">
                <p className="text-xs text-slate-400">Rainfall Intensity</p>
                <p className="text-lg font-bold font-mono tabular-nums text-sky-300">
                  {activeLive.telemetry.currentRainfallMmH} mm/h
                </p>
                <p className="text-[11px] text-slate-400">Peak 24h: {activeLive.telemetry.peak24hRainfallMmH} mm/h</p>
              </div>
              <div className="p-3 bg-[#081326] border border-sky-900/50 rounded-lg">
                <p className="text-xs text-slate-400">24h / 72h Rain</p>
                <p className="text-lg font-bold font-mono tabular-nums text-white">
                  {activeLive.telemetry.accumulated24hRainfallMm} mm
                </p>
                <p className="text-[11px] text-slate-400">72h: {activeLive.telemetry.accumulated72hRainfallMm} mm</p>
              </div>
              <div className="p-3 bg-[#081326] border border-sky-900/50 rounded-lg">
                <p className="text-xs text-slate-400">Temp &amp; Fluctuation</p>
                <p className="text-lg font-bold font-mono tabular-nums text-white">
                  {activeLive.telemetry.temperatureC} °C
                </p>
                <p className="text-[11px] text-slate-400">24h ΔT: {activeLive.telemetry.tempDeltaC} °C</p>
              </div>
              <div className="p-3 bg-[#081326] border border-sky-900/50 rounded-lg">
                <p className="text-xs text-slate-400">Humidity</p>
                <p className="text-lg font-bold font-mono tabular-nums text-white">
                  {activeLive.telemetry.humidityPct}%
                </p>
                <p className="text-[11px] text-slate-400">Pressure: {activeLive.telemetry.pressureHpa} hPa</p>
              </div>
              <div className="p-3 bg-[#081326] border border-sky-900/50 rounded-lg">
                <p className="text-xs text-slate-400">Wind Speed</p>
                <p className="text-lg font-bold font-mono tabular-nums text-white">
                  {activeLive.telemetry.windSpeedKmh} km/h
                </p>
                <p className="text-[11px] text-slate-400">10m anemometer</p>
              </div>
              <div className="p-3 bg-[#081326] border border-sky-900/50 rounded-lg">
                <p className="text-xs text-slate-400">Soil Moisture</p>
                <p className="text-lg font-bold font-mono tabular-nums text-amber-300">
                  {activeLive.telemetry.soilMoisture} m³/m³
                </p>
                <p className="text-[11px] text-slate-400">
                  Deep: {activeLive.telemetry.soilMoistureDeep ?? activeLive.telemetry.soilMoisture}
                </p>
              </div>
            </div>
          </div>

          {/* 48-Hour Forecast Charts */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-[#0b1930] border border-sky-800/50 rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-white">48-Hour Rainfall Intensity Trend (mm/h)</h3>
                <span className="text-xs text-slate-400">Weather Forecast</span>
              </div>
              <div className="h-60 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={hourlySeries}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e3a5f" />
                    <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#94a3b8' }} stroke="#1e3a5f" minTickGap={28} />
                    <YAxis tick={{ fontSize: 10, fill: '#94a3b8' }} stroke="#1e3a5f" width={32} />
                    <Tooltip contentStyle={DARK_TOOLTIP_STYLE} />
                    <Bar dataKey="rainfallMm" name="Rainfall (mm)" fill="#38bdf8" radius={[2, 2, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="bg-[#0b1930] border border-sky-800/50 rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-white">48-Hour Temperature (°C) &amp; Wind (km/h)</h3>
                <span className="text-xs text-slate-400">Weather Forecast</span>
              </div>
              <div className="h-60 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={hourlySeries}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e3a5f" />
                    <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#94a3b8' }} stroke="#1e3a5f" minTickGap={28} />
                    <YAxis tick={{ fontSize: 10, fill: '#94a3b8' }} stroke="#1e3a5f" width={32} />
                    <Tooltip contentStyle={DARK_TOOLTIP_STYLE} />
                    <Line type="monotone" dataKey="tempC" name="Temp °C" stroke="#f87171" dot={false} strokeWidth={1.8} />
                    <Line type="monotone" dataKey="windKmh" name="Wind km/h" stroke="#38bdf8" dot={false} strokeWidth={1.5} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Soil Moisture Trend + 3-Day Forecast Summary */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-6 bg-[#0b1930] border border-sky-800/50 rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-white">Topsoil Moisture Saturation (%)</h3>
                <span className="text-xs text-slate-400">Soil Hydrology Feed</span>
              </div>
              <div className="h-48 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={hourlySeries}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e3a5f" />
                    <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#94a3b8' }} stroke="#1e3a5f" minTickGap={28} />
                    <YAxis tick={{ fontSize: 10, fill: '#94a3b8' }} stroke="#1e3a5f" width={32} />
                    <Tooltip contentStyle={DARK_TOOLTIP_STYLE} />
                    <Area type="monotone" dataKey="soilPct" name="Moisture %" stroke="#fbbf24" fill="#fbbf2433" />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="lg:col-span-6 bg-[#0b1930] border border-sky-800/50 rounded-xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-sky-900/50 flex items-center justify-between">
                <h3 className="text-sm font-semibold text-white">3-Day Daily Forecast</h3>
                <span className="text-xs text-slate-400">Forecast Summary</span>
              </div>
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-sky-900/60 bg-[#081326] text-sky-300 font-semibold">
                    <th className="py-2.5 px-4">Date</th>
                    <th className="py-2.5 px-4 text-right">Min / Max °C</th>
                    <th className="py-2.5 px-4 text-right">Rain Sum</th>
                    <th className="py-2.5 px-4 text-right">Precip Prob.</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-sky-900/40 font-mono tabular-nums">
                  {activeLive.dailyForecast.map((d) => (
                    <tr key={d.date}>
                      <td className="py-3 px-4 font-sans font-medium text-slate-100">{d.date}</td>
                      <td className="py-3 px-4 text-right text-slate-300">
                        {d.tempMinC}° / {d.tempMaxC}°
                      </td>
                      <td className="py-3 px-4 text-right text-sky-200 font-semibold">
                        {d.precipitationSumMm} mm
                      </td>
                      <td className="py-3 px-4 text-right text-slate-300">
                        {d.precipProbabilityPct}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      ) : (
        <div className="p-8 bg-[#0b1930] border border-sky-800/50 rounded-xl text-center text-sm text-slate-300">
          Synchronizing live weather observations...
        </div>
      )}

      {/* Data Provenance & Integration Registry */}
      {sources.length > 0 && (
        <div className="bg-[#0b1930] border border-sky-800/50 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-sky-900/50">
            <h2 className="text-base font-semibold text-white">
              Data Sources &amp; Provenance Registry
            </h2>
            <p className="text-xs text-slate-400">
              Distinguishes live meteorological observations, forecast streams, terrain DEM, and satellite reference integrations
            </p>
          </div>
          <div className="divide-y divide-sky-900/40">
            {sources.map((src) => (
              <div key={src.id} className="px-5 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div>
                  <span className="font-semibold text-slate-100">{src.name}</span>
                  <span className="text-slate-400"> · {src.category}</span>
                  <p className="text-slate-300 mt-0.5">{src.coverage}</p>
                </div>
                <span className="font-mono font-semibold text-sky-300 whitespace-nowrap">
                  {src.status}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
