import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { HazardZoneRecord, ShelterRecord } from '../types/disaster';
import { getSeverityMapColor } from './SeverityLabel';

interface LeafletRiskMapProps {
  zones: HazardZoneRecord[];
  shelters: ShelterRecord[];
  selectedZoneId?: string | null;
  customPoint?: {
    name: string;
    lat: number;
    lng: number;
    severity: 'Low' | 'Medium' | 'High' | 'Critical';
    probability: number;
  } | null;
  showZones?: boolean;
  showShelters?: boolean;
  heightClass?: string;
  onSelectZone?: (zone: HazardZoneRecord) => void;
  onSelectShelter?: (shelter: ShelterRecord) => void;
}

function resolveHeightPx(heightClass: string): number {
  const match = heightClass.match(/h-\[(\d+)px\]/);
  if (match) return Number(match[1]);
  return 440;
}

// High-detail India & Regional Basin Vector Polygons (renders offline/online with glowing borders like the command map)
const INDIA_MAINLAND_POLYGON: [number, number][] = [
  [8.08, 77.55], [8.35, 77.05], [9.1, 76.48], [9.93, 76.24], [11.25, 75.77],
  [12.48, 74.98], [13.35, 74.7], [14.8, 74.12], [15.85, 73.65], [17.5, 73.18],
  [19.07, 72.82], [20.4, 72.83], [21.6, 72.5], [21.0, 71.5], [20.75, 70.4],
  [22.25, 68.96], [23.2, 68.6], [23.85, 68.18], [24.3, 69.5], [24.75, 71.05],
  [26.2, 70.35], [27.9, 70.45], [29.4, 72.8], [30.9, 74.55], [32.4, 74.7],
  [33.8, 73.9], [34.8, 74.4], [35.5, 76.2], [35.4, 77.9], [34.2, 78.9],
  [32.4, 78.6], [31.2, 79.1], [30.2, 80.3], [29.0, 80.2], [27.9, 81.9],
  [27.4, 83.8], [26.8, 86.2], [26.5, 88.1], [27.1, 88.8], [27.8, 89.0],
  [27.0, 89.8], [26.8, 91.6], [27.7, 92.2], [28.3, 94.1], [29.1, 95.8],
  [28.1, 97.2], [26.8, 95.4], [25.6, 94.8], [24.2, 94.4], [22.9, 93.2],
  [22.0, 92.8], [23.4, 92.2], [24.0, 91.2], [25.1, 92.4], [25.2, 89.8],
  [24.3, 88.8], [22.4, 89.0], [21.65, 88.15], [21.4, 87.0], [20.4, 86.9],
  [19.3, 85.0], [18.1, 83.7], [16.9, 82.3], [15.8, 80.9], [14.6, 80.15],
  [13.08, 80.28], [11.9, 79.84], [10.4, 79.88], [9.28, 79.31], [8.7, 78.15],
  [8.08, 77.55],
];

// Regional sub-basin boundaries inside India for crisp administrative/topographic sectors
const REGIONAL_SECTORS: [number, number][][] = [
  // Western Ghats & Southern Peninsula
  [[15.85, 73.65], [15.5, 76.2], [13.2, 77.6], [11.8, 78.5], [10.4, 79.88]],
  [[13.2, 77.6], [11.5, 76.1], [9.93, 76.24]],
  // Deccan & Central Basin
  [[20.4, 72.83], [21.2, 76.5], [20.8, 80.2], [18.1, 83.7]],
  [[21.2, 76.5], [24.0, 77.8], [25.4, 81.8], [22.4, 85.8], [20.4, 86.9]],
  // Himalayan & Indo-Gangetic Belt
  [[30.9, 74.55], [29.8, 77.6], [28.6, 80.1], [26.8, 84.0], [25.4, 87.6], [22.4, 89.0]],
  // Northeast & Brahmaputra Valley
  [[26.8, 88.1], [26.1, 90.2], [26.4, 92.5], [27.3, 95.2]],
];

const MAJOR_RIVERS: [number, number][][] = [
  // Ganga
  [[30.9, 78.9], [29.9, 78.1], [27.2, 79.8], [25.4, 81.8], [25.6, 85.1], [24.8, 87.9]],
  // Brahmaputra
  [[28.2, 95.4], [27.4, 94.6], [26.7, 92.8], [26.18, 91.74], [26.0, 89.9]],
  // Godavari & Krishna
  [[19.9, 73.7], [19.1, 77.3], [17.7, 81.1], [16.8, 82.2]],
  [[17.9, 73.7], [16.6, 76.8], [16.2, 80.6]],
];

function createHazardMarkerIcon(
  color: string,
  hazardType: string,
  isSelected: boolean
): L.DivIcon {
  const symbol =
    hazardType === 'Flood'
      ? '≈'
      : hazardType === 'Landslide'
      ? '▲'
      : '⚡';
  const size = isSelected ? 34 : 28;
  return L.divIcon({
    className: '',
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    html: `
      <div style="
        width:${size}px;
        height:${size}px;
        border-radius:9999px;
        background:radial-gradient(circle, rgba(15,23,42,0.92) 45%, ${color}55 100%);
        border:2px solid ${color};
        box-shadow:0 0 12px ${color}aa, inset 0 0 6px ${color}66;
        display:flex;
        align-items:center;
        justify-content:center;
        color:${color};
        font-size:${isSelected ? 14 : 12}px;
        font-weight:700;
        cursor:pointer;
      ">${symbol}</div>
    `,
  });
}

function createShelterIcon(): L.DivIcon {
  return L.divIcon({
    className: '',
    iconSize: [22, 22],
    iconAnchor: [11, 11],
    html: `
      <div style="
        width:22px;
        height:22px;
        border-radius:9999px;
        background:#082f49;
        border:2px solid #38bdf8;
        box-shadow:0 0 8px rgba(56,189,248,0.65);
        display:flex;
        align-items:center;
        justify-content:center;
        color:#7dd3fc;
        font-size:11px;
        font-weight:700;
        cursor:pointer;
      ">H</div>
    `,
  });
}

export function LeafletRiskMap({
  zones,
  shelters,
  selectedZoneId,
  customPoint,
  showZones = true,
  showShelters = true,
  heightClass = 'h-[520px]',
  onSelectZone,
  onSelectShelter,
}: LeafletRiskMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const zoneLayerRef = useRef<L.LayerGroup | null>(null);
  const shelterLayerRef = useRef<L.LayerGroup | null>(null);
  const customLayerRef = useRef<L.LayerGroup | null>(null);
  const [mapMode, setMapMode] = useState<'vector' | 'satellite'>('vector');
  const heightPx = resolveHeightPx(heightClass);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const leafletEl = el as HTMLDivElement & { _leaflet_id?: number };
    if (leafletEl._leaflet_id) {
      leafletEl._leaflet_id = undefined;
    }

    const map = L.map(el, {
      center: [21.2, 79.5],
      zoom: 5,
      minZoom: 3,
      maxZoom: 18,
      zoomControl: true,
      scrollWheelZoom: true,
    });

    // Subtle dark CartoDB basemap underneath vector polygons
    const darkTiles = L.tileLayer(
      'https://{s}.basemaps.cartocdn.com/dark_nolabels/{z}/{x}/{y}{r}.png',
      {
        attribution: '&copy; OpenStreetMap &copy; CARTO',
        maxZoom: 18,
        opacity: 0.45,
      }
    );
    darkTiles.addTo(map);
    tileLayerRef.current = darkTiles;

    // Glowing dark-navy geographical polygon (renders cleanly offline & online)
    L.polygon(INDIA_MAINLAND_POLYGON, {
      color: '#38bdf8',
      weight: 1.8,
      opacity: 0.85,
      fillColor: '#0e2954',
      fillOpacity: 0.72,
    }).addTo(map);

    // Sub-basin administrative boundary lines
    REGIONAL_SECTORS.forEach((line) => {
      L.polyline(line, {
        color: '#38bdf8',
        weight: 1,
        opacity: 0.42,
      }).addTo(map);
    });

    // Major river corridors
    MAJOR_RIVERS.forEach((river) => {
      L.polyline(river, {
        color: '#0ea5e9',
        weight: 1.4,
        opacity: 0.5,
        dashArray: '3, 3',
      }).addTo(map);
    });

    zoneLayerRef.current = L.layerGroup().addTo(map);
    shelterLayerRef.current = L.layerGroup().addTo(map);
    customLayerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    const resizeObserver = new ResizeObserver(() => {
      map.invalidateSize({ animate: false });
    });
    resizeObserver.observe(el);

    const t1 = window.setTimeout(() => map.invalidateSize({ animate: false }), 60);
    const t2 = window.setTimeout(() => map.invalidateSize({ animate: false }), 300);

    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      resizeObserver.disconnect();
      map.remove();
      mapRef.current = null;
      tileLayerRef.current = null;
      zoneLayerRef.current = null;
      shelterLayerRef.current = null;
      customLayerRef.current = null;
    };
  }, []);

  // Switch tile visibility between Command Vector & Detailed Dark Map
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (tileLayerRef.current) {
      tileLayerRef.current.setOpacity(mapMode === 'satellite' ? 0.9 : 0.38);
    }
  }, [mapMode]);

  // Render Hazard Zones (Red, Orange, Yellow, Green) with glowing markers
  useEffect(() => {
    const layer = zoneLayerRef.current;
    if (!layer) return;
    layer.clearLayers();
    if (!showZones) return;

    zones.forEach((zone) => {
      const color = getSeverityMapColor(zone.severity);
      const isSelected = zone.id === selectedZoneId;
      const radiusMeters = 32000 + zone.probability * 750;

      const heatCircle = L.circle([zone.lat, zone.lng], {
        radius: radiusMeters,
        color,
        weight: isSelected ? 2 : 1,
        opacity: isSelected ? 0.9 : 0.55,
        fillColor: color,
        fillOpacity:
          zone.severity === 'Critical'
            ? 0.28
            : zone.severity === 'High'
            ? 0.22
            : zone.severity === 'Medium'
            ? 0.18
            : 0.14,
      });

      const iconMarker = L.marker([zone.lat, zone.lng], {
        icon: createHazardMarkerIcon(color, zone.hazardType, isSelected),
      });

      const tierText =
        zone.severity === 'Critical'
          ? 'Very High Risk (Red)'
          : zone.severity === 'High'
          ? 'High Risk (Orange)'
          : zone.severity === 'Medium'
          ? 'Moderate Risk (Yellow)'
          : 'Low Risk (Green)';

      const popupHtml = `
        <div style="min-width:215px;font-family:DM Sans,sans-serif;">
          <div style="font-weight:700;font-size:13px;color:#f8fafc;margin-bottom:2px;">${zone.name}</div>
          <div style="font-size:11px;color:#94a3b8;margin-bottom:6px;">${zone.region} · ${zone.hazardType}</div>
          <div style="font-size:12px;font-weight:600;margin-bottom:5px;color:${color};">
            ${tierText} · ${zone.probability}%
          </div>
          <div style="font-size:11px;color:#cbd5e1;line-height:1.5;">
            Rain: ${zone.rainfallMmH} mm/h · Soil: ${zone.soilMoisture} m³/m³<br/>
            Slope: ${(zone.slopeDeg ?? 6).toFixed(1)}° · Elev: ${zone.elevationM} m · Water: ${zone.waterProximityKm} km
          </div>
        </div>
      `;

      heatCircle.bindPopup(popupHtml);
      iconMarker.bindPopup(popupHtml);

      const handleClick = () => {
        if (onSelectZone) onSelectZone(zone);
      };
      heatCircle.on('click', handleClick);
      iconMarker.on('click', handleClick);

      heatCircle.addTo(layer);
      iconMarker.addTo(layer);
    });
  }, [zones, selectedZoneId, showZones, onSelectZone]);

  // Render Emergency Shelters
  useEffect(() => {
    const layer = shelterLayerRef.current;
    if (!layer) return;
    layer.clearLayers();
    if (!showShelters) return;

    const shelterIcon = createShelterIcon();
    shelters.forEach((shelter) => {
      const marker = L.marker([shelter.lat, shelter.lng], { icon: shelterIcon });

      const available = Math.max(0, shelter.capacity - shelter.occupied);
      marker.bindPopup(`
        <div style="min-width:195px;font-family:DM Sans,sans-serif;">
          <div style="font-weight:700;font-size:13px;color:#f8fafc;margin-bottom:2px;">${shelter.name}</div>
          <div style="font-size:11px;color:#38bdf8;font-weight:600;margin-bottom:4px;">Safe Shelter · ${shelter.status}</div>
          <div style="font-size:11px;color:#cbd5e1;line-height:1.45;">
            Available Beds: ${available} / ${shelter.capacity}<br/>
            Safe Elevation: ${shelter.elevationM} m · Supplies: ${shelter.suppliesStatus}
          </div>
        </div>
      `);

      marker.on('click', () => {
        if (onSelectShelter) onSelectShelter(shelter);
      });

      marker.addTo(layer);
    });
  }, [shelters, showShelters, onSelectShelter]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !selectedZoneId) return;
    const found = zones.find((z) => z.id === selectedZoneId);
    if (found) {
      map.flyTo([found.lat, found.lng], Math.max(map.getZoom(), 6), { duration: 0.5 });
    }
  }, [selectedZoneId, zones]);

  useEffect(() => {
    const layer = customLayerRef.current;
    const map = mapRef.current;
    if (!layer || !map) return;
    layer.clearLayers();
    if (!customPoint) return;

    const color = getSeverityMapColor(customPoint.severity);
    const ring = L.circle([customPoint.lat, customPoint.lng], {
      radius: 26000,
      color,
      weight: 2,
      dashArray: '5, 5',
      fillColor: color,
      fillOpacity: 0.25,
    });
    const pin = L.marker([customPoint.lat, customPoint.lng], {
      icon: createHazardMarkerIcon(color, 'Weather Anomaly', true),
    });
    pin
      .bindPopup(
        `<div style="font-family:DM Sans,sans-serif;color:#f8fafc;"><strong>${customPoint.name}</strong><br/>Live Assessment: ${customPoint.severity} (${customPoint.probability}%)</div>`
      )
      .openPopup();

    ring.addTo(layer);
    pin.addTo(layer);
    map.flyTo([customPoint.lat, customPoint.lng], 7, { duration: 0.5 });
  }, [customPoint]);

  return (
    <div
      className={`relative w-full rounded-xl overflow-hidden border border-sky-800/60 bg-[#07142b] ${heightClass}`}
      style={{ height: `${heightPx}px`, minHeight: `${heightPx}px` }}
    >
      <div
        ref={containerRef}
        className="w-full h-full"
        style={{ width: '100%', height: `${heightPx}px` }}
      />

      {/* Top-right Map View Toggle */}
      <div className="absolute top-3 right-3 z-[450] flex items-center gap-1 p-1 bg-[#07142b]/90 border border-sky-800/70 rounded-lg backdrop-blur">
        <button
          type="button"
          onClick={() => setMapMode('vector')}
          className={`px-2.5 py-1 text-[11px] font-semibold rounded transition-colors cursor-pointer ${
            mapMode === 'vector'
              ? 'bg-sky-600 text-white'
              : 'text-slate-300 hover:text-white'
          }`}
        >
          Command Vector
        </button>
        <button
          type="button"
          onClick={() => setMapMode('satellite')}
          className={`px-2.5 py-1 text-[11px] font-semibold rounded transition-colors cursor-pointer ${
            mapMode === 'satellite'
              ? 'bg-sky-600 text-white'
              : 'text-slate-300 hover:text-white'
          }`}
        >
          Detailed Dark
        </button>
      </div>

      {/* Bottom-left Compact Legend Overlay matching Command Center aesthetic */}
      <div className="absolute bottom-3 left-3 z-[450] bg-[#07142b]/90 border border-sky-800/70 rounded-lg px-3 py-2.5 backdrop-blur space-y-1.5 text-[11px] text-slate-200 pointer-events-none">
        <div className="font-semibold text-sky-300 text-[10px] tracking-wide">
          Risk Zones &amp; Stations
        </div>
        <div className="flex items-center gap-2">
          <span className="w-2.5 h-2.5 rounded-full bg-red-500 border border-red-300 inline-block" aria-hidden="true" />
          <span>Very High (Red)</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="w-2.5 h-2.5 rounded-full bg-orange-500 border border-orange-300 inline-block" aria-hidden="true" />
          <span>High (Orange)</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="w-2.5 h-2.5 rounded-full bg-yellow-400 border border-yellow-200 inline-block" aria-hidden="true" />
          <span>Moderate (Yellow)</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 border border-emerald-300 inline-block" aria-hidden="true" />
          <span>Low (Green)</span>
        </div>
        <div className="flex items-center gap-2 pt-0.5 border-t border-sky-900/70">
          <span className="w-2.5 h-2.5 rounded-full bg-sky-400 border border-white inline-block" aria-hidden="true" />
          <span>Safe Shelter (H)</span>
        </div>
      </div>
    </div>
  );
}
