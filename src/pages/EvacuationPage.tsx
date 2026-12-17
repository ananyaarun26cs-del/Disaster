import { useMemo, useState } from 'react';
import { PhoneCall, ShieldCheck } from 'lucide-react';
import { LeafletRiskMap } from '../components/LeafletRiskMap';
import { SeverityLabel } from '../components/SeverityLabel';
import { usePlatformData } from '../context/PlatformDataContext';
import { EMERGENCY_HELPLINES, EVACUATION_PROTOCOLS } from '../data/seedData';
import { HazardType } from '../types/disaster';

function distanceKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)) * 10) / 10;
}

export function EvacuationPage() {
  const { zones, shelters } = usePlatformData();
  const [selectedZoneId, setSelectedZoneId] = useState(zones[0]?.id || 'guwahati-brahmaputra');
  const [activeHazardTab, setActiveHazardTab] = useState<HazardType>('Flood');

  const selectedZone = zones.find((z) => z.id === selectedZoneId) || zones[0];

  const rankedShelters = useMemo(() => {
    if (!selectedZone) return shelters.map((s) => ({ ...s, distanceKm: 0 }));
    return shelters
      .map((s) => ({
        ...s,
        distanceKm: distanceKm(selectedZone.lat, selectedZone.lng, s.lat, s.lng),
      }))
      .sort((a, b) => a.distanceKm - b.distanceKm);
  }, [shelters, selectedZone]);

  const activeProtocol =
    EVACUATION_PROTOCOLS.find((p) => p.hazardType === activeHazardTab) || EVACUATION_PROTOCOLS[0];

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold tracking-tight text-white text-balance">
            Resource &amp; Evacuation Guide
          </h1>
          <p className="text-sm text-slate-300 max-w-3xl">
            Locate nearest high-ground relief shelters, verify bed and supply readiness, and follow threat-specific evacuation protocols.
          </p>
        </div>

        <label className="block space-y-1 shrink-0">
          <span className="text-xs font-medium text-sky-300 block">Evacuating From Zone</span>
          <select
            value={selectedZoneId}
            onChange={(e) => {
              const nextId = e.target.value;
              setSelectedZoneId(nextId);
              const nextZone = zones.find((z) => z.id === nextId);
              if (nextZone) setActiveHazardTab(nextZone.hazardType);
            }}
            className="px-3 py-2 text-sm bg-[#0b1930] border border-sky-800/60 rounded-lg font-medium text-slate-100"
          >
            {zones.map((z) => (
              <option key={z.id} value={z.id}>
                {z.name} ({z.severity})
              </option>
            ))}
          </select>
        </label>
      </div>

      {/* Nearest Safe Shelters + Map */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 bg-[#0b1930] border border-sky-800/50 rounded-xl overflow-hidden shadow-[inset_0_1px_0_rgba(56,189,248,0.08)]">
          <div className="px-5 py-4 border-b border-sky-900/50 flex items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-white">
                Designated Safe Shelter Points
              </h2>
              <p className="text-xs text-slate-400">
                Sorted by proximity to {selectedZone?.name}
              </p>
            </div>
            {selectedZone && <SeverityLabel severity={selectedZone.severity} />}
          </div>

          <div className="divide-y divide-sky-900/40">
            {rankedShelters.map((shelter) => {
              const available = Math.max(0, shelter.capacity - shelter.occupied);
              const occupancyPct = Math.round((shelter.occupied / shelter.capacity) * 100);
              const elevDelta = selectedZone ? shelter.elevationM - selectedZone.elevationM : 0;

              return (
                <div key={shelter.id} className="p-4 sm:px-5 space-y-2.5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-semibold text-white">{shelter.name}</h3>
                      <p className="text-xs text-slate-400">
                        {shelter.region} · {shelter.distanceKm} km away · Elev {shelter.elevationM} m
                        {elevDelta > 0 ? ` (+${elevDelta} m above zone)` : ''}
                      </p>
                    </div>
                    <div className="text-right text-xs">
                      <span
                        className={`font-semibold ${
                          shelter.status === 'Open'
                            ? 'text-emerald-400'
                            : shelter.status === 'Standby'
                            ? 'text-amber-400'
                            : 'text-red-400'
                        }`}
                      >
                        {shelter.status}
                      </span>
                      <span className="text-slate-400"> · Supplies: {shelter.suppliesStatus}</span>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <div className="flex justify-between text-xs text-slate-300 font-mono tabular-nums">
                      <span>{available} beds available</span>
                      <span>
                        {shelter.occupied} / {shelter.capacity} ({occupancyPct}%)
                      </span>
                    </div>
                    <div className="w-full h-1.5 bg-[#081326] rounded-full overflow-hidden border border-sky-900/40">
                      <div
                        className="h-full bg-sky-400 rounded-full"
                        style={{ width: `${Math.min(100, occupancyPct)}%` }}
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-5 space-y-5">
          <LeafletRiskMap
            zones={selectedZone ? [selectedZone] : zones}
            shelters={shelters}
            selectedZoneId={selectedZone?.id}
            heightClass="h-[360px]"
          />

          {/* Emergency Helplines */}
          <div className="bg-[#0b1930] border border-sky-800/50 rounded-xl p-5 space-y-3 shadow-[inset_0_1px_0_rgba(56,189,248,0.08)]">
            <div className="flex items-center gap-2">
              <PhoneCall className="w-4 h-4 text-sky-400" aria-hidden="true" />
              <h2 className="text-base font-semibold text-white">Emergency Dispatch Helplines</h2>
            </div>
            <div className="divide-y divide-sky-900/40 text-sm">
              {EMERGENCY_HELPLINES.map((line) => (
                <div key={line.code} className="py-2.5 flex items-center justify-between gap-3">
                  <div>
                    <div className="font-medium text-slate-100">{line.service}</div>
                    <div className="text-xs text-slate-400">{line.scope}</div>
                  </div>
                  <span className="font-mono font-bold text-base text-red-400 tabular-nums">
                    {line.code}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Threat-Severity Emergency Protocols */}
      <div className="bg-[#0b1930] border border-sky-800/50 rounded-xl p-5 space-y-5 shadow-[inset_0_1px_0_rgba(56,189,248,0.08)]">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-sky-900/50 pb-4">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-sky-400" aria-hidden="true" />
            <div>
              <h2 className="text-base font-semibold text-white">
                Actionable Emergency Response Protocols
              </h2>
              <p className="text-xs text-slate-400">
                Standard operating procedures for residents in high and critical risk areas
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 p-1 bg-[#081326] border border-sky-900/50 rounded-lg">
            {(['Flood', 'Landslide', 'Weather Anomaly'] as const).map((h) => (
              <button
                key={h}
                type="button"
                onClick={() => setActiveHazardTab(h)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  activeHazardTab === h
                    ? 'bg-sky-600 text-white'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {h}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-white">{activeProtocol.title}</h3>
            <SeverityLabel severity={activeProtocol.minSeverity} />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-2">
            <div className="p-4 bg-[#081326] border border-sky-900/50 rounded-lg space-y-2.5">
              <h4 className="text-xs font-semibold text-sky-300">01. Immediate Evacuation Steps</h4>
              <ol className="space-y-2 text-sm text-slate-300 list-decimal list-inside">
                {activeProtocol.immediateSteps.map((step, idx) => (
                  <li key={idx} className="leading-relaxed">
                    {step}
                  </li>
                ))}
              </ol>
            </div>

            <div className="p-4 bg-[#081326] border border-sky-900/50 rounded-lg space-y-2.5">
              <h4 className="text-xs font-semibold text-sky-300">02. 72-Hour Go-Bag Checklist</h4>
              <ul className="space-y-2 text-sm text-slate-300 list-disc list-inside">
                {activeProtocol.emergencyKit.map((item, idx) => (
                  <li key={idx} className="leading-relaxed">
                    {item}
                  </li>
                ))}
              </ul>
            </div>

            <div className="p-4 bg-[#081326] border border-red-900/50 rounded-lg space-y-2.5">
              <h4 className="text-xs font-semibold text-red-400">03. Critical Safety Prohibitions</h4>
              <ul className="space-y-2 text-sm text-slate-300 list-disc list-inside">
                {activeProtocol.doNotDo.map((rule, idx) => (
                  <li key={idx} className="leading-relaxed">
                    {rule}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
