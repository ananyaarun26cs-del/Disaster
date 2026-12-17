import { useNavigate } from 'react-router-dom';
import { ArrowRight, RefreshCw } from 'lucide-react';
import { LeafletRiskMap } from '../components/LeafletRiskMap';
import { SeverityLabel } from '../components/SeverityLabel';
import { usePlatformData } from '../context/PlatformDataContext';
import { AI_PIPELINE_STAGES } from '../data/seedData';
import { SeverityLevel } from '../types/disaster';

export function OverviewPage() {
  const navigate = useNavigate();
  const {
    zones,
    shelters,
    alerts,
    liveWeatherByZoneId,
    loadingLiveWeather,
    weatherError,
    lastSyncedAt,
    refreshLiveWeather,
  } = usePlatformData();

  const sortedZones = [...zones].sort((a, b) => b.probability - a.probability);
  const topZone = sortedZones[0];

  const floodZones = zones.filter((z) => z.hazardType === 'Flood');
  const landslideZones = zones.filter((z) => z.hazardType === 'Landslide');
  const anomalyZones = zones.filter((z) => z.hazardType === 'Weather Anomaly');

  const peakProb = (arr: typeof zones) =>
    arr.length ? Math.max(...arr.map((z) => z.probability)) : 0;

  const avgTemp = zones.length
    ? (
        Object.values(liveWeatherByZoneId).reduce((s, z) => s + z.telemetry.temperatureC, 0) /
        Math.max(1, Object.values(liveWeatherByZoneId).length)
      ).toFixed(1)
    : '26.4';
  const avgHumidity = zones.length
    ? Math.round(
        zones.reduce((s, z) => s + (z.humidityPct ?? 78), 0) / Math.max(1, zones.length)
      )
    : 78;
  const maxRain = zones.length
    ? Math.max(...zones.map((z) => z.rainfallMmH)).toFixed(1)
    : '0.0';
  const maxWind = zones.length
    ? Math.max(...zones.map((z) => z.windSpeedKmh ?? 18)).toFixed(0)
    : '18';

  const overallSeverity: SeverityLevel =
    (topZone?.probability ?? 0) >= 75
      ? 'Critical'
      : (topZone?.probability ?? 0) >= 52
      ? 'High'
      : (topZone?.probability ?? 0) >= 30
      ? 'Medium'
      : 'Low';

  const activeAlerts = alerts.filter((a) => a.status === 'Active');
  const openShelterBeds = shelters.reduce(
    (sum, s) => sum + (s.status !== 'Full' ? Math.max(0, s.capacity - s.occupied) : 0),
    0
  );

  return (
    <div className="space-y-6">
      {/* Command Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <p className="text-xs font-semibold text-sky-400 tracking-wide">
            Predict. Prepare. Protect.
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white text-balance">
            TerraShield Ai Command Dashboard
          </h1>
          <p className="text-sm text-slate-300 max-w-2xl">
            Monitors live environmental conditions, predicts flood, landslide, and severe-weather risks, and delivers early warnings to residents and emergency responders.
          </p>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          {lastSyncedAt && (
            <span className="text-xs text-slate-400 font-mono tabular-nums whitespace-nowrap">
              Updated {new Date(lastSyncedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
            </span>
          )}
          <button
            type="button"
            onClick={() => refreshLiveWeather()}
            disabled={loadingLiveWeather}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-sky-100 bg-[#0b1f3d] border border-sky-700/60 rounded-lg hover:bg-[#122c54] transition-colors whitespace-nowrap disabled:opacity-60 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-sky-400 ${loadingLiveWeather ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>{loadingLiveWeather ? 'Syncing Feed...' : 'Refresh Live Data'}</span>
          </button>
        </div>
      </div>

      {weatherError && (
        <div className="p-4 bg-amber-950/50 border border-amber-700/60 rounded-xl text-sm text-amber-200">
          Live meteorological upstream note: {weatherError}. Displaying baseline station parameters until feed reconnects.
        </div>
      )}

      {/* Overall Risk + Live Weather Conditions Strip */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-4 bg-[#0b1930] border border-sky-800/50 rounded-xl p-5 flex flex-col justify-between gap-2 shadow-[inset_0_1px_0_rgba(56,189,248,0.08)]">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-sky-300/90">Current Overall Disaster Risk</span>
            <span className="text-[11px] font-medium text-slate-400">AI Estimate</span>
          </div>
          <div className="flex items-baseline justify-between gap-3">
            <p className="text-3xl font-bold font-mono tabular-nums text-white">
              {topZone ? `${topZone.probability.toFixed(1)}%` : '—'}
            </p>
            <SeverityLabel severity={overallSeverity} />
          </div>
          <p className="text-xs text-slate-400">
            Highest hotspot: {topZone?.name || 'Monitoring'} · {activeAlerts.length} active warnings · {openShelterBeds.toLocaleString()} shelter beds ready
          </p>
        </div>

        <div className="lg:col-span-8 bg-[#0b1930] border border-sky-800/50 rounded-xl p-5 flex flex-col justify-between gap-3 shadow-[inset_0_1px_0_rgba(56,189,248,0.08)]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-sky-300/90">
              Live Weather Conditions Across Monitored Basins
            </span>
            <button
              type="button"
              onClick={() => navigate('/weather')}
              className="text-xs font-semibold text-sky-400 hover:text-sky-300 cursor-pointer"
            >
              Open Weather Monitor &rarr;
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div className="p-3 bg-[#081326] border border-sky-900/50 rounded-lg">
              <p className="text-xs text-slate-400">Peak Rainfall</p>
              <p className="text-xl font-bold font-mono tabular-nums text-sky-300 mt-0.5">{maxRain} mm/h</p>
            </div>
            <div className="p-3 bg-[#081326] border border-sky-900/50 rounded-lg">
              <p className="text-xs text-slate-400">Mean Temp</p>
              <p className="text-xl font-bold font-mono tabular-nums text-white mt-0.5">{avgTemp} °C</p>
            </div>
            <div className="p-3 bg-[#081326] border border-sky-900/50 rounded-lg">
              <p className="text-xs text-slate-400">Mean Humidity</p>
              <p className="text-xl font-bold font-mono tabular-nums text-white mt-0.5">{avgHumidity}%</p>
            </div>
            <div className="p-3 bg-[#081326] border border-sky-900/50 rounded-lg">
              <p className="text-xs text-slate-400">Peak Wind</p>
              <p className="text-xl font-bold font-mono tabular-nums text-white mt-0.5">{maxWind} km/h</p>
            </div>
          </div>
        </div>
      </div>

      {/* 3-Column Command Cockpit: Left Indicators & Stations · Center GIS Map · Right Active Warnings */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
        {/* Left Column: Hazard Risk Indicators & Top Station Telemetry */}
        <div className="xl:col-span-3 flex flex-col gap-4">
          <div className="bg-[#0b1930] border border-sky-800/50 rounded-xl p-4 space-y-3 shadow-[inset_0_1px_0_rgba(56,189,248,0.08)]">
            <h2 className="text-sm font-semibold text-sky-300">Hazard Risk Indicators</h2>

            <div className="p-3 bg-[#081326] border border-sky-900/50 rounded-lg space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-100">Flood Risk</span>
                <span className="text-xs font-mono font-bold tabular-nums text-sky-300">
                  {peakProb(floodZones).toFixed(1)}% peak
                </span>
              </div>
              <p className="text-[11px] text-slate-400">
                Rainfall intensity, accumulation, river proximity, elevation
              </p>
              <p className="text-[11px] text-slate-300">
                {floodZones.filter((z) => z.severity === 'Critical' || z.severity === 'High').length} of {floodZones.length} basins at High / Very High risk
              </p>
            </div>

            <div className="p-3 bg-[#081326] border border-sky-900/50 rounded-lg space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-100">Landslide Risk</span>
                <span className="text-xs font-mono font-bold tabular-nums text-orange-400">
                  {peakProb(landslideZones).toFixed(1)}% peak
                </span>
              </div>
              <p className="text-[11px] text-slate-400">
                Soil moisture, slope gradient, elevation, terrain
              </p>
              <p className="text-[11px] text-slate-300">
                {landslideZones.filter((z) => z.severity === 'Critical' || z.severity === 'High').length} of {landslideZones.length} hill corridors elevated
              </p>
            </div>

            <div className="p-3 bg-[#081326] border border-sky-900/50 rounded-lg space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-100">Weather Anomaly</span>
                <span className="text-xs font-mono font-bold tabular-nums text-yellow-400">
                  {peakProb(anomalyZones).toFixed(1)}% peak
                </span>
              </div>
              <p className="text-[11px] text-slate-400">
                Temperature deviations, humidity, wind, storm shear
              </p>
              <p className="text-[11px] text-slate-300">
                Coastal &amp; urban corridors tracked 72h ahead
              </p>
            </div>
          </div>

          <div className="bg-[#0b1930] border border-sky-800/50 rounded-xl p-4 flex-1 space-y-3 shadow-[inset_0_1px_0_rgba(56,189,248,0.08)]">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-sky-300">Priority Watchlist</h2>
              <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                Top {Math.min(5, sortedZones.length)}
              </span>
            </div>
            <div className="divide-y divide-sky-900/40">
              {sortedZones.slice(0, 5).map((z) => (
                <button
                  key={z.id}
                  type="button"
                  onClick={() => navigate(`/risk-map?zone=${z.id}`)}
                  className="w-full py-2.5 first:pt-0 last:pb-0 text-left flex items-center justify-between gap-2 hover:bg-[#0f2344] px-1.5 rounded transition-colors cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-100 truncate">
                      {z.name.split('–')[0].trim()}
                    </div>
                    <div className="text-[11px] text-slate-400 truncate">
                      {z.hazardType} · {z.rainfallMmH.toFixed(1)} mm/h
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-xs font-mono font-bold tabular-nums text-white">
                      {z.probability.toFixed(1)}%
                    </div>
                    <SeverityLabel severity={z.severity} showIcon={false} />
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Center Dominant GIS Command Map */}
        <div className="xl:col-span-6 bg-[#0b1930] border border-sky-800/60 rounded-xl p-4 sm:p-5 flex flex-col justify-between gap-3 shadow-[inset_0_1px_0_rgba(56,189,248,0.1)]">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-white">4-Tier Geographical Risk Map</h2>
              <p className="text-xs text-slate-400">
                Red (Very High) · Orange (High) · Yellow (Moderate) · Green (Low)
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate('/risk-map')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-sky-200 bg-[#081326] border border-sky-700/60 rounded-lg hover:bg-[#10264a] whitespace-nowrap cursor-pointer"
            >
              <span>Full Risk Map</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>

          <LeafletRiskMap
            zones={zones}
            shelters={shelters}
            heightClass="h-[480px]"
            onSelectZone={(z) => navigate(`/risk-map?zone=${z.id}`)}
          />

          <div className="flex flex-wrap items-center gap-4 text-xs text-slate-300 pt-1">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-red-500 inline-block" aria-hidden="true" />
              Red: Very High (&ge;75%)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-orange-500 inline-block" aria-hidden="true" />
              Orange: High (52–74%)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-yellow-400 inline-block" aria-hidden="true" />
              Yellow: Moderate (30–51%)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 inline-block" aria-hidden="true" />
              Green: Low (&lt;30%)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-sky-400 inline-block" aria-hidden="true" />
              Safe Shelter
            </span>
          </div>
        </div>

        {/* Right Column: Active Early Warnings & Quick Actions */}
        <div className="xl:col-span-3 bg-[#0b1930] border border-sky-800/50 rounded-xl p-4 sm:p-5 flex flex-col justify-between gap-4 shadow-[inset_0_1px_0_rgba(56,189,248,0.08)]">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-sky-300">Active Warnings &amp; Updates</h2>
              <p className="text-[11px] text-slate-400">Automated early warnings &amp; dispatches</p>
            </div>
            <button
              type="button"
              onClick={() => navigate('/alerts')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-sky-400 hover:text-sky-300 whitespace-nowrap cursor-pointer"
            >
              <span>All Alerts</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>

          <div className="divide-y divide-sky-900/40 flex-1">
            {alerts.slice(0, 4).map((alert) => (
              <div key={alert.id} className="py-3 first:pt-0 last:pb-0 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <SeverityLabel severity={alert.severity} />
                  <span className="text-[11px] text-slate-400 whitespace-nowrap">
                    {alert.hazardType} · {alert.status}
                  </span>
                </div>
                <p className="text-xs font-semibold text-slate-100">{alert.title}</p>
                <p className="text-[11px] text-slate-300 line-clamp-2">{alert.recommendedAction}</p>
                <p className="text-[11px] text-slate-400">
                  {alert.zoneName} · {alert.channels.join(' / ')}
                </p>
              </div>
            ))}
          </div>

          <div className="pt-3 border-t border-sky-900/50 flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => navigate('/sms-portal')}
              className="text-xs font-semibold text-sky-400 hover:text-sky-300 cursor-pointer"
            >
              SMS Portal &rarr;
            </button>
            <button
              type="button"
              onClick={() => navigate('/evacuation')}
              className="text-xs font-semibold text-slate-200 hover:text-white cursor-pointer"
            >
              Shelters &rarr;
            </button>
            <button
              type="button"
              onClick={() => navigate('/historical')}
              className="text-xs font-semibold text-slate-200 hover:text-white cursor-pointer"
            >
              Historical &rarr;
            </button>
          </div>
        </div>
      </div>

      {/* High-Risk Locations Table */}
      <div className="bg-[#0b1930] border border-sky-800/50 rounded-xl overflow-hidden shadow-[inset_0_1px_0_rgba(56,189,248,0.08)]">
        <div className="px-5 py-4 border-b border-sky-900/50 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-white">High-Risk Locations &amp; Prediction Updates</h2>
            <p className="text-xs text-slate-400">
              Combines Open-Meteo live observations with Copernicus elevation/slope and AI ensemble risk estimates
            </p>
          </div>
          <span className="text-xs text-sky-300 font-mono tabular-nums">
            {sortedZones.length} monitored zones
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-sky-900/60 bg-[#081326] text-xs font-semibold text-sky-300">
                <th className="py-3 px-4">Location</th>
                <th className="py-3 px-4">Hazard</th>
                <th className="py-3 px-4">Severity</th>
                <th className="py-3 px-4 text-right">Rainfall</th>
                <th className="py-3 px-4 text-right">Soil</th>
                <th className="py-3 px-4 text-right">Slope / Elev</th>
                <th className="py-3 px-4 text-right">Water Dist.</th>
                <th className="py-3 px-4 text-right">AI Prob.</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-sky-900/40 text-sm">
              {sortedZones.map((zone) => (
                <tr
                  key={zone.id}
                  onClick={() => navigate(`/risk-map?zone=${zone.id}`)}
                  className="hover:bg-[#102344] transition-colors cursor-pointer"
                >
                  <td className="py-3 px-4">
                    <div className="font-medium text-slate-100">{zone.name}</div>
                    <div className="text-xs text-slate-400">{zone.region}</div>
                  </td>
                  <td className="py-3 px-4 text-slate-300 whitespace-nowrap">{zone.hazardType}</td>
                  <td className="py-3 px-4">
                    <SeverityLabel severity={zone.severity} />
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-sky-200 whitespace-nowrap">
                    {zone.rainfallMmH.toFixed(1)} mm/h
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-200 whitespace-nowrap">
                    {zone.soilMoisture.toFixed(2)} m³/m³
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-300 whitespace-nowrap">
                    {(zone.slopeDeg ?? 6).toFixed(1)}° · {zone.elevationM} m
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-300 whitespace-nowrap">
                    {zone.waterProximityKm} km
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-white whitespace-nowrap">
                    {zone.probability.toFixed(1)}%
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* 5-Stage AI Disaster Prediction Pipeline */}
      <div className="bg-[#0b1930] border border-sky-800/50 rounded-xl p-5 space-y-4 shadow-[inset_0_1px_0_rgba(56,189,248,0.08)]">
        <div>
          <h2 className="text-base font-semibold text-white">AI Disaster Prediction Pipeline</h2>
          <p className="text-xs text-slate-400">
            End-to-end processing architecture separating live observations, forecasts, terrain DEM, historical events, and AI estimates
          </p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {AI_PIPELINE_STAGES.map((stage) => (
            <div key={stage.step} className="p-3.5 bg-[#081326] border border-sky-900/50 rounded-lg space-y-1">
              <p className="text-xs font-bold text-sky-300">{stage.step}</p>
              <p className="text-xs text-slate-300 leading-relaxed">{stage.detail}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
