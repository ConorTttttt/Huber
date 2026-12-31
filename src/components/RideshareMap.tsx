import { useEffect, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import { GeoPoint, interpolatePointOnRoute } from '../services/unytPricing';
import {
  LocationOption,
  PeerDriver,
  RegionalAlliance,
  TripPhase,
} from '../services/holochainAdapter';

interface RideshareMapProps {
  alliance: RegionalAlliance;
  darkMode: boolean;
  drivers: Pick<PeerDriver, 'id' | 'position' | 'heading'>[];
  pickupCoords: GeoPoint;
  pickupLabel: string;
  stops?: LocationOption[];
  dropoffCoords: GeoPoint | null;
  dropoffLabel?: string | null;
  routePolyline: GeoPoint[];
  routeDistanceKm?: number | null;
  routeDurationMin?: number | null;
  approachPolyline?: GeoPoint[];
  activeDriverPosition?: GeoPoint | null;
  activeDriverHeading?: number;
  selectedDriverId?: string | null;
  tripPhase?: TripPhase;
  adjustingPickup?: boolean;
  pinModeLabel?: string;
  pinPreviewLabel?: string;
  pinTargetCoords?: GeoPoint | null;
  bottomPadding?: number;
  recenterTrigger?: number;
  isVisible?: boolean;
  onPickupAdjusted?: (coords: GeoPoint) => void;
  onSelectDriver?: (driverId: string) => void;
}

const LIGHT_STYLE = 'https://basemaps.cartocdn.com/gl/positron-gl-style/style.json';
const DARK_STYLE = 'https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json';

const ROUTE_SOURCE_ID = 'huber-route-src';
const APPROACH_SOURCE_ID = 'huber-approach-src';
const TOP_PADDING = 90;

const DASH_STEPS: number[][] = [
  [0, 3.2, 1.4],
  [0.8, 3.2, 0.6],
  [1.4, 3.2, 0],
  [0.4, 1.6, 2.6],
];

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function collapseAttributionControl(container: HTMLDivElement | null): void {
  if (!container) return;
  const attrib = container.querySelector('.maplibregl-ctrl-attrib') as HTMLElement | null;
  if (!attrib) return;
  attrib.classList.remove('maplibregl-compact-show');
  attrib.removeAttribute('open');
}

/**
 * Slender, minimalist Uber/Bolt-grade top-down vehicle silhouette.
 * Matte pearl-white in light mode, sleek metallic silver in dark mode,
 * with soft dark windscreen glass and realistic ground drop-shadow.
 */
function buildVehicleElement(
  heading: number,
  highlighted: boolean,
  darkMode: boolean,
  onClick?: () => void
): HTMLDivElement {
  const outer = document.createElement('div');
  outer.style.width = '34px';
  outer.style.height = '34px';
  outer.style.display = 'flex';
  outer.style.alignItems = 'center';
  outer.style.justifyContent = 'center';
  outer.style.cursor = onClick ? 'pointer' : 'default';

  const rot = document.createElement('div');
  rot.className = 'huber-car-rot';
  rot.style.width = '30px';
  rot.style.height = '30px';
  rot.style.display = 'flex';
  rot.style.alignItems = 'center';
  rot.style.justifyContent = 'center';
  rot.style.transform = `rotate(${Math.round(heading)}deg)`;
  rot.style.transition = 'transform 0.45s ease-out';

  rot.innerHTML = createVehicleSvg(highlighted, darkMode);
  outer.appendChild(rot);

  if (onClick) {
    outer.addEventListener('click', (ev) => {
      ev.stopPropagation();
      onClick();
    });
  }
  return outer;
}

function createVehicleSvg(highlighted: boolean, darkMode: boolean): string {
  const bodyPrimary = highlighted
    ? '#FFFFFF'
    : darkMode
    ? '#D6DEE8'
    : '#FFFFFF';
  const bodyShade = highlighted
    ? '#ECFDF5'
    : darkMode
    ? '#94A3B8'
    : '#E2E8F0';
  const outline = highlighted
    ? '#059669'
    : darkMode
    ? '#475569'
    : '#94A3B8';
  const glass = darkMode ? '#0F172A' : '#1E293B';
  const shadow = darkMode
    ? 'drop-shadow(0 3px 5px rgba(0, 0, 0, 0.65))'
    : 'drop-shadow(0 3px 5px rgba(15, 23, 42, 0.30))';
  const ring = highlighted
    ? `<ellipse cx="15" cy="15" rx="9.5" ry="13.5" fill="none" stroke="#10B981" stroke-width="1.6" opacity="0.85"/>`
    : '';

  return `
    <svg width="30" height="30" viewBox="0 0 30 30" fill="none" xmlns="http://www.w3.org/2000/svg" style="filter:${shadow};overflow:visible;">
      ${ring}
      <rect x="7.6" y="10.4" width="2" height="1.2" rx="0.5" fill="${outline}"/>
      <rect x="20.4" y="10.4" width="2" height="1.2" rx="0.5" fill="${outline}"/>
      <rect x="9.3" y="3.2" width="11.4" height="23.6" rx="5.2" fill="${bodyPrimary}" stroke="${outline}" stroke-width="1.15"/>
      <rect x="10.6" y="11.4" width="8.8" height="8.4" rx="2.4" fill="${bodyShade}" opacity="0.7"/>
      <path d="M10.7 10.6C11.1 8.4 12.6 7.7 15 7.7C17.4 7.7 18.9 8.4 19.3 10.6L18.6 12.1H11.4L10.7 10.6Z" fill="${glass}"/>
      <path d="M11.6 19.4H18.4L19 21.3C18.5 22.3 17.1 22.8 15 22.8C12.9 22.8 11.5 22.3 11 21.3L11.6 19.4Z" fill="${glass}" opacity="0.88"/>
      <rect x="10.8" y="4.1" width="2.2" height="0.9" rx="0.45" fill="${highlighted ? '#34D399' : '#CBD5E1'}"/>
      <rect x="17" y="4.1" width="2.2" height="0.9" rx="0.45" fill="${highlighted ? '#34D399' : '#CBD5E1'}"/>
    </svg>
  `;
}

function buildPickupPinElement(label: string, darkMode: boolean): HTMLDivElement {
  const wrap = document.createElement('div');
  wrap.style.display = 'flex';
  wrap.style.flexDirection = 'column';
  wrap.style.alignItems = 'center';
  wrap.style.pointerEvents = 'none';
  wrap.style.userSelect = 'none';
  wrap.style.transform = 'translateY(-14px)';

  const pillBg = darkMode ? 'rgba(18, 22, 28, 0.92)' : 'rgba(255, 255, 255, 0.95)';
  const pillBorder = darkMode ? 'rgba(255, 255, 255, 0.14)' : 'rgba(15, 23, 42, 0.09)';
  const textColor = darkMode ? '#F8FAFC' : '#0F172A';
  const subColor = darkMode ? '#34D399' : '#059669';

  const shortLabel = label.length > 22 ? `${label.slice(0, 21)}…` : label;

  wrap.innerHTML = `
    <div style="margin-bottom:6px;padding:4px 10px;border-radius:9999px;background:${pillBg};border:1px solid ${pillBorder};backdrop-filter:blur(8px);box-shadow:0 4px 14px rgba(15,23,42,0.16);display:flex;align-items:center;gap:5px;white-space:nowrap;font-size:11px;font-weight:600;color:${textColor};">
      <span style="color:${subColor};font-weight:700;">Pickup</span>
      <span style="opacity:0.45;">·</span>
      <span>${escapeHtml(shortLabel)}</span>
    </div>
    <div style="position:relative;width:28px;height:28px;display:flex;align-items:center;justify-content:center;">
      <div class="huber-radar-ring" style="position:absolute;width:26px;height:26px;border-radius:9999px;background:rgba(16,185,129,0.38);"></div>
      <div style="position:absolute;width:22px;height:22px;border-radius:9999px;background:rgba(16,185,129,0.22);"></div>
      <div style="position:relative;width:13px;height:13px;border-radius:9999px;background:#059669;border:2.5px solid #FFFFFF;box-shadow:0 2px 8px rgba(5,150,105,0.55);"></div>
    </div>
  `;
  return wrap;
}

function buildStopPinElement(
  index: number,
  label: string,
  darkMode: boolean,
  compact: boolean
): HTMLDivElement {
  const wrap = document.createElement('div');
  wrap.style.display = 'flex';
  wrap.style.flexDirection = 'column';
  wrap.style.alignItems = 'center';
  wrap.style.pointerEvents = 'none';
  wrap.style.userSelect = 'none';
  wrap.style.transform = compact ? 'translateY(-4px)' : 'translateY(-10px)';

  const pillBg = darkMode ? 'rgba(18, 22, 28, 0.94)' : 'rgba(255, 255, 255, 0.96)';
  const pillBorder = darkMode ? 'rgba(52, 211, 153, 0.35)' : 'rgba(15, 23, 42, 0.14)';
  const textColor = darkMode ? '#F8FAFC' : '#0F172A';
  const badgeBg = darkMode ? '#10B981' : '#0F172A';
  const badgeText = darkMode ? '#04120E' : '#FFFFFF';
  const shortLabel = label.length > 18 ? `${label.slice(0, 17)}…` : label;

  wrap.innerHTML = `
    ${
      compact
        ? `<div style="margin-bottom:3px;padding:2px 6px;border-radius:9999px;background:${pillBg};border:1px solid ${pillBorder};box-shadow:0 3px 8px rgba(15,23,42,0.16);white-space:nowrap;font-size:9.5px;font-weight:700;color:#059669;">Stop ${
            index + 1
          }</div>`
        : `<div style="margin-bottom:4px;padding:3px 8px;border-radius:9999px;background:${pillBg};border:1px solid ${pillBorder};backdrop-filter:blur(8px);box-shadow:0 4px 12px rgba(15,23,42,0.16);display:flex;align-items:center;gap:4px;white-space:nowrap;font-size:10.5px;font-weight:600;color:${textColor};">
            <span style="color:#059669;font-weight:700;">Stop ${index + 1}</span>
            <span style="opacity:0.4;">·</span>
            <span>${escapeHtml(shortLabel)}</span>
          </div>`
    }
    <div style="width:22px;height:22px;border-radius:9999px;background:${badgeBg};color:${badgeText};border:2.5px solid #FFFFFF;box-shadow:0 3px 10px rgba(15,23,42,0.34);display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:800;font-variant-numeric:tabular-nums;">
      ${index + 1}
    </div>
  `;
  return wrap;
}

function buildDropoffPinElement(label: string | null | undefined, darkMode: boolean): HTMLDivElement {
  const wrap = document.createElement('div');
  wrap.style.display = 'flex';
  wrap.style.flexDirection = 'column';
  wrap.style.alignItems = 'center';
  wrap.style.pointerEvents = 'none';
  wrap.style.userSelect = 'none';
  wrap.style.transform = 'translateY(-10px)';

  const outerBg = darkMode ? '#FFFFFF' : '#0F172A';
  const innerBg = darkMode ? '#0F172A' : '#FFFFFF';
  const pillBg = darkMode ? 'rgba(18, 22, 28, 0.92)' : 'rgba(15, 23, 42, 0.92)';
  const shortLabel = label ? (label.length > 20 ? `${label.slice(0, 19)}…` : label) : '';

  wrap.innerHTML = `
    ${
      shortLabel
        ? `<div style="margin-bottom:5px;padding:3px 9px;border-radius:9999px;background:${pillBg};color:#FFFFFF;border:1px solid rgba(255,255,255,0.12);backdrop-filter:blur(8px);box-shadow:0 4px 12px rgba(15,23,42,0.22);white-space:nowrap;font-size:10.5px;font-weight:600;">${escapeHtml(
            shortLabel
          )}</div>`
        : ''
    }
    <div style="width:16px;height:16px;border-radius:9999px;background:${outerBg};border:2.5px solid ${innerBg};box-shadow:0 3px 8px rgba(15,23,42,0.38);display:flex;align-items:center;justify-content:center;">
      <div style="width:5px;height:5px;border-radius:9999px;background:${innerBg};"></div>
    </div>
  `;
  return wrap;
}

function buildEtaBadgeElement(
  durationMin: number,
  distanceKm: number,
  darkMode: boolean
): HTMLDivElement {
  const el = document.createElement('div');
  el.style.pointerEvents = 'none';
  el.style.userSelect = 'none';
  const bg = darkMode ? 'rgba(15, 20, 28, 0.88)' : 'rgba(255, 255, 255, 0.92)';
  const border = darkMode ? 'rgba(255, 255, 255, 0.16)' : 'rgba(15, 23, 42, 0.10)';
  const text = darkMode ? '#F8FAFC' : '#0F172A';
  const accent = darkMode ? '#34D399' : '#059669';

  el.innerHTML = `
    <div style="padding:5px 11px;border-radius:9999px;background:${bg};border:1px solid ${border};backdrop-filter:blur(10px);box-shadow:0 6px 18px rgba(15,23,42,0.18);display:flex;align-items:center;gap:6px;white-space:nowrap;font-size:11.5px;font-weight:700;font-variant-numeric:tabular-nums;color:${text};">
      <span style="width:7px;height:7px;border-radius:9999px;background:${accent};display:inline-block;"></span>
      <span>${durationMin} min</span>
      <span style="opacity:0.4;font-weight:500;">·</span>
      <span style="font-weight:600;opacity:0.85;">${distanceKm.toFixed(1)} km</span>
    </div>
  `;
  return el;
}

function applyVectorStyleRefinements(map: maplibregl.Map, darkMode: boolean): void {
  const style = map.getStyle();
  if (!style || !style.layers) return;

  const waterFill = darkMode ? '#0B1628' : '#D5E5F0';
  const waterwayLine = darkMode ? '#102038' : '#C2D9EA';
  const labelOpacity = darkMode ? 0.68 : 0.72;

  for (const layer of style.layers) {
    try {
      if (layer.id === 'water' && layer.type === 'fill') {
        map.setPaintProperty(layer.id, 'fill-color', waterFill);
      } else if (layer.id === 'water_shadow' && layer.type === 'fill') {
        map.setPaintProperty(layer.id, 'fill-opacity', darkMode ? 0.35 : 0.25);
      } else if (layer.id === 'waterway' && layer.type === 'line') {
        map.setPaintProperty(layer.id, 'line-color', waterwayLine);
      } else if (layer.type === 'symbol') {
        map.setPaintProperty(layer.id, 'text-opacity', labelOpacity);
      }
    } catch {
      // Ignore paint properties unsupported by specific Carto sub-layers
    }
  }
}

export function RideshareMap({
  alliance,
  darkMode,
  drivers,
  pickupCoords,
  pickupLabel,
  stops = [],
  dropoffCoords,
  dropoffLabel = null,
  routePolyline,
  routeDistanceKm = null,
  routeDurationMin = null,
  approachPolyline = [],
  activeDriverPosition = null,
  activeDriverHeading = 0,
  selectedDriverId = null,
  tripPhase = 'idle',
  adjustingPickup = false,
  pinModeLabel = 'Pickup',
  pinPreviewLabel,
  pinTargetCoords = null,
  bottomPadding = 356,
  recenterTrigger = 0,
  isVisible = true,
  onPickupAdjusted,
  onSelectDriver,
}: RideshareMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const styleReadyRef = useRef<boolean>(false);
  const mapLoadedRef = useRef<boolean>(false);
  const isDisposedRef = useRef<boolean>(false);
  const currentStyleDarkRef = useRef<boolean>(darkMode);
  const pendingStyleDarkRef = useRef<boolean | null>(null);

  const pickupMarkerRef = useRef<maplibregl.Marker | null>(null);
  const stopMarkersRef = useRef<maplibregl.Marker[]>([]);
  const dropoffMarkerRef = useRef<maplibregl.Marker | null>(null);
  const etaMarkerRef = useRef<maplibregl.Marker | null>(null);
  const driverMarkersRef = useRef<Map<string, maplibregl.Marker>>(new Map());
  const activeDriverMarkerRef = useRef<maplibregl.Marker | null>(null);

  const [isPanningPin, setIsPanningPin] = useState(false);

  const lastAllianceIdRef = useRef<string>(alliance.id);
  const lastPickupKeyRef = useRef<string>(`${pickupCoords.lat.toFixed(5)},${pickupCoords.lng.toFixed(5)}`);
  const prevAdjustingRef = useRef<boolean>(adjustingPickup);
  const prevTripPhaseRef = useRef<TripPhase>(tripPhase);
  const programmaticMoveRef = useRef<boolean>(false);

  const onPickupAdjustedRef = useRef(onPickupAdjusted);
  const onSelectDriverRef = useRef(onSelectDriver);
  const adjustingRef = useRef(adjustingPickup);
  const latestRouteRef = useRef<GeoPoint[]>(routePolyline);
  const latestApproachRef = useRef<GeoPoint[]>(approachPolyline);
  const latestDarkRef = useRef<boolean>(darkMode);
  const latestBottomPadRef = useRef<number>(bottomPadding);

  onPickupAdjustedRef.current = onPickupAdjusted;
  onSelectDriverRef.current = onSelectDriver;
  adjustingRef.current = adjustingPickup;
  latestRouteRef.current = routePolyline;
  latestApproachRef.current = approachPolyline;
  latestDarkRef.current = darkMode;
  latestBottomPadRef.current = bottomPadding;

  // Safely add or update a GeoJSON source without ever throwing on duplicate source/layer races
  const upsertGeoJsonSource = (
    map: maplibregl.Map,
    sourceId: string,
    sourceSpec: maplibregl.GeoJSONSourceSpecification,
    data: Parameters<maplibregl.GeoJSONSource['setData']>[0],
    hasFeatures: boolean,
    ensureLayers: () => void
  ) => {
    let existingSrc: maplibregl.GeoJSONSource | undefined;
    try {
      existingSrc = map.getSource(sourceId) as maplibregl.GeoJSONSource | undefined;
    } catch {
      return;
    }

    if (existingSrc) {
      try {
        existingSrc.setData(data);
        ensureLayers();
      } catch {
        // Ignore transient style teardown
      }
      return;
    }

    // Avoid eagerly registering empty GeoJSON sources before a route exists
    if (!hasFeatures) return;

    try {
      map.addSource(sourceId, sourceSpec);
    } catch (err) {
      // Defensive recovery if MapLibre's internal tileManagers already has this source
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('already exists')) {
        try {
          const retrySrc = map.getSource(sourceId) as maplibregl.GeoJSONSource | undefined;
          retrySrc?.setData(data);
        } catch {
          return;
        }
      } else {
        return;
      }
    }

    try {
      ensureLayers();
    } catch {
      // Ignore transient style swap
    }
  };

  // Helper to create/update route & approach GeoJSON layers on the active style
  const syncVectorRouteLayers = (map: maplibregl.Map) => {
    if (isDisposedRef.current || !styleReadyRef.current) return;
    try {
      if (!map.getStyle()) return;
    } catch {
      return;
    }

    const routePts = latestRouteRef.current;
    const approachPts = latestApproachRef.current;
    const isDark = latestDarkRef.current;

    const routeGeoJson = {
      type: 'FeatureCollection' as const,
      features:
        routePts.length > 1
          ? [
              {
                type: 'Feature' as const,
                properties: {},
                geometry: {
                  type: 'LineString' as const,
                  coordinates: routePts.map((p) => [p.lng, p.lat]),
                },
              },
            ]
          : [],
    };

    upsertGeoJsonSource(
      map,
      ROUTE_SOURCE_ID,
      {
        type: 'geojson',
        lineMetrics: true,
        data: routeGeoJson,
      },
      routeGeoJson,
      routePts.length > 1,
      () => {
        if (!map.getLayer('huber-route-glow')) {
          map.addLayer({
            id: 'huber-route-glow',
            type: 'line',
            source: ROUTE_SOURCE_ID,
            layout: { 'line-cap': 'round', 'line-join': 'round' },
            paint: {
              'line-color': '#10B981',
              'line-width': 14,
              'line-blur': 10,
              'line-opacity': isDark ? 0.36 : 0.24,
            },
          });
        }

        if (!map.getLayer('huber-route-casing')) {
          map.addLayer({
            id: 'huber-route-casing',
            type: 'line',
            source: ROUTE_SOURCE_ID,
            layout: { 'line-cap': 'round', 'line-join': 'round' },
            paint: {
              'line-color': isDark ? '#0B0E11' : '#FFFFFF',
              'line-width': 7.5,
              'line-opacity': 0.95,
            },
          });
        } else {
          map.setPaintProperty(
            'huber-route-casing',
            'line-color',
            isDark ? '#0B0E11' : '#FFFFFF'
          );
        }

        if (!map.getLayer('huber-route-core')) {
          map.addLayer({
            id: 'huber-route-core',
            type: 'line',
            source: ROUTE_SOURCE_ID,
            layout: { 'line-cap': 'round', 'line-join': 'round' },
            paint: {
              'line-width': 4.5,
              'line-gradient': [
                'interpolate',
                ['linear'],
                ['line-progress'],
                0,
                '#059669',
                0.55,
                '#10B981',
                1,
                '#14B8A6',
              ],
            },
          });
        }

        if (!map.getLayer('huber-route-pulse')) {
          map.addLayer({
            id: 'huber-route-pulse',
            type: 'line',
            source: ROUTE_SOURCE_ID,
            layout: { 'line-cap': 'round', 'line-join': 'round' },
            paint: {
              'line-color': '#ECFDF5',
              'line-width': 2.2,
              'line-opacity': 0.65,
              'line-dasharray': DASH_STEPS[0],
            },
          });
        }
      }
    );

    // Driver approach dashed line
    const approachGeoJson = {
      type: 'FeatureCollection' as const,
      features:
        approachPts.length > 1
          ? [
              {
                type: 'Feature' as const,
                properties: {},
                geometry: {
                  type: 'LineString' as const,
                  coordinates: approachPts.map((p) => [p.lng, p.lat]),
                },
              },
            ]
          : [],
    };

    upsertGeoJsonSource(
      map,
      APPROACH_SOURCE_ID,
      {
        type: 'geojson',
        data: approachGeoJson,
      },
      approachGeoJson,
      approachPts.length > 1,
      () => {
        if (!map.getLayer('huber-approach-line')) {
          map.addLayer({
            id: 'huber-approach-line',
            type: 'line',
            source: APPROACH_SOURCE_ID,
            layout: { 'line-cap': 'round', 'line-join': 'round' },
            paint: {
              'line-color': isDark ? '#94A3B8' : '#334155',
              'line-width': 3,
              'line-opacity': 0.78,
              'line-dasharray': [2, 2.5],
            },
          });
        } else {
          map.setPaintProperty(
            'huber-approach-line',
            'line-color',
            isDark ? '#94A3B8' : '#334155'
          );
        }
      }
    );
  };

  const applyPendingStyleIfNeeded = (map: maplibregl.Map) => {
    if (isDisposedRef.current || !mapLoadedRef.current || !styleReadyRef.current) return;
    const pending = pendingStyleDarkRef.current;
    if (pending === null || pending === currentStyleDarkRef.current) {
      pendingStyleDarkRef.current = null;
      return;
    }
    pendingStyleDarkRef.current = null;
    currentStyleDarkRef.current = pending;
    styleReadyRef.current = false;
    map.setStyle(pending ? DARK_STYLE : LIGHT_STYLE, { diff: false });
  };

  // Mount MapLibre GL map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    isDisposedRef.current = false;
    mapLoadedRef.current = false;
    styleReadyRef.current = false;
    pendingStyleDarkRef.current = null;

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: darkMode ? DARK_STYLE : LIGHT_STYLE,
      center: [pickupCoords.lng, pickupCoords.lat],
      zoom: 14.5,
      pitch: 25,
      bearing: 0,
      attributionControl: false,
      dragRotate: true,
      pitchWithRotate: true,
    });

    map.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-left');
    collapseAttributionControl(containerRef.current);

    map.setPadding({
      top: TOP_PADDING,
      right: 20,
      bottom: latestBottomPadRef.current,
      left: 20,
    });

    const handleStyleLoad = () => {
      if (isDisposedRef.current) return;
      styleReadyRef.current = true;
      applyVectorStyleRefinements(map, currentStyleDarkRef.current);
      syncVectorRouteLayers(map);
      collapseAttributionControl(containerRef.current);
      applyPendingStyleIfNeeded(map);
    };

    const handleMapLoad = () => {
      if (isDisposedRef.current) return;
      mapLoadedRef.current = true;
      collapseAttributionControl(containerRef.current);
      applyPendingStyleIfNeeded(map);
    };

    map.on('style.load', handleStyleLoad);
    map.on('load', handleMapLoad);
    // Without the basemap host, an empty background still lets the route and markers draw.
    map.on('error', (ev) => {
      const failed = (ev.error as { url?: string } | undefined)?.url;
      if (isDisposedRef.current || styleReadyRef.current || (failed !== LIGHT_STYLE && failed !== DARK_STYLE)) return;
      const background = currentStyleDarkRef.current ? '#0B0E11' : '#E8EDF2';
      map.setStyle({
        version: 8,
        sources: {},
        layers: [{ id: 'background', type: 'background', paint: { 'background-color': background } }],
      }, { diff: false });
    });

    // Centre-locked floating pin lift & snap on pan
    map.on('movestart', (ev) => {
      if (adjustingRef.current && ev.originalEvent && !programmaticMoveRef.current) {
        setIsPanningPin(true);
      }
    });

    map.on('moveend', (ev) => {
      if (programmaticMoveRef.current) {
        programmaticMoveRef.current = false;
        setIsPanningPin(false);
        return;
      }
      if (adjustingRef.current && ev.originalEvent) {
        setIsPanningPin(false);
        const center = map.getCenter();
        onPickupAdjustedRef.current?.({ lat: center.lat, lng: center.lng });
      } else {
        setIsPanningPin(false);
      }
    });

    mapRef.current = map;
    currentStyleDarkRef.current = darkMode;

    return () => {
      isDisposedRef.current = true;
      styleReadyRef.current = false;
      mapLoadedRef.current = false;
      pendingStyleDarkRef.current = null;
      for (const m of driverMarkersRef.current.values()) m.remove();
      driverMarkersRef.current.clear();
      pickupMarkerRef.current?.remove();
      pickupMarkerRef.current = null;
      for (const m of stopMarkersRef.current) m.remove();
      stopMarkersRef.current = [];
      dropoffMarkerRef.current?.remove();
      dropoffMarkerRef.current = null;
      etaMarkerRef.current?.remove();
      etaMarkerRef.current = null;
      activeDriverMarkerRef.current?.remove();
      activeDriverMarkerRef.current = null;
      try {
        map.remove();
      } catch {
        // Ignore teardown errors when WebGL/workers already disposed
      }
      mapRef.current = null;
    };
  }, []);

  // Resize map cleanly when returning to the Ride tab
  useEffect(() => {
    const map = mapRef.current;
    if (!map || isDisposedRef.current || !isVisible) return;
    const raf = requestAnimationFrame(() => {
      if (!isDisposedRef.current && mapRef.current) {
        mapRef.current.resize();
      }
    });
    return () => cancelAnimationFrame(raf);
  }, [isVisible]);

  // Swap Carto Vector GL styles cleanly when Light/Obsidian Dark toggles
  useEffect(() => {
    const map = mapRef.current;
    if (!map || isDisposedRef.current) return;
    if (currentStyleDarkRef.current === darkMode) {
      pendingStyleDarkRef.current = null;
      return;
    }
    // Queue swap until initial map load + active style settle to prevent worker teardown races
    if (!mapLoadedRef.current || !styleReadyRef.current) {
      pendingStyleDarkRef.current = darkMode;
      return;
    }
    currentStyleDarkRef.current = darkMode;
    styleReadyRef.current = false;
    map.setStyle(darkMode ? DARK_STYLE : LIGHT_STYLE, { diff: false });
  }, [darkMode]);

  const fitRouteCleanly = (
    map: maplibregl.Map,
    pts: GeoPoint[],
    padBottom: number,
    duration = 700
  ) => {
    const h = map.getContainer().clientHeight || 760;
    const w = map.getContainer().clientWidth || 380;
    const safeBottom = Math.min(padBottom + 28, Math.round(h * 0.68));
    const safeTop = Math.min(108, Math.round(h * 0.15));
    const safeSide = Math.min(54, Math.round(w * 0.15));

    // Reset persistent padding first so fitBounds never double-counts vertical padding
    map.setPadding({ top: 0, right: 0, bottom: 0, left: 0 });

    const bounds = new maplibregl.LngLatBounds();
    for (const p of pts) bounds.extend([p.lng, p.lat]);
    bounds.extend([pickupCoords.lng, pickupCoords.lat]);
    for (const s of stops) bounds.extend([s.coords.lng, s.coords.lat]);
    if (dropoffCoords) bounds.extend([dropoffCoords.lng, dropoffCoords.lat]);
    if (activeDriverPosition) {
      bounds.extend([activeDriverPosition.lng, activeDriverPosition.lat]);
    }
    programmaticMoveRef.current = true;
    map.fitBounds(bounds, {
      padding: { top: safeTop, right: safeSide, bottom: safeBottom, left: safeSide },
      pitch: 25,
      bearing: 0,
      maxZoom: 14.9,
      duration,
    });
  };

  // Apply dynamic bottom padding when sheet height changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (tripPhase === 'in_progress' && activeDriverPosition) return;
    if (routePolyline.length <= 1 || adjustingPickup) {
      programmaticMoveRef.current = true;
      map.easeTo({
        center: [pickupCoords.lng, pickupCoords.lat],
        padding: { top: TOP_PADDING, right: 20, bottom: bottomPadding, left: 20 },
        pitch: 25,
        bearing: 0,
        duration: 420,
      });
    } else {
      fitRouteCleanly(map, routePolyline, bottomPadding, 450);
    }
  }, [bottomPadding]);

  // Enter/exit centre-locked "Set pickup on map" mode
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (adjustingPickup && !prevAdjustingRef.current) {
      const target = pinTargetCoords ?? pickupCoords;
      programmaticMoveRef.current = true;
      map.easeTo({
        center: [target.lng, target.lat],
        zoom: Math.max(map.getZoom(), 15.1),
        pitch: 15,
        bearing: 0,
        padding: { top: TOP_PADDING, right: 20, bottom: bottomPadding, left: 20 },
        duration: 420,
      });
    } else if (!adjustingPickup && prevAdjustingRef.current) {
      setIsPanningPin(false);
      if (routePolyline.length > 1) {
        fitRouteCleanly(map, routePolyline, bottomPadding, 500);
      } else {
        programmaticMoveRef.current = true;
        map.easeTo({
          center: [pickupCoords.lng, pickupCoords.lat],
          zoom: 14.5,
          pitch: 25,
          bearing: 0,
          padding: { top: TOP_PADDING, right: 20, bottom: bottomPadding, left: 20 },
          duration: 420,
        });
      }
    }
    prevAdjustingRef.current = adjustingPickup;
  }, [adjustingPickup]);

  // Smoothly pan map when user selects a searched pickup (not via manual map drag)
  useEffect(() => {
    const map = mapRef.current;
    const key = `${pickupCoords.lat.toFixed(5)},${pickupCoords.lng.toFixed(5)}`;
    if (!map || key === lastPickupKeyRef.current) return;
    lastPickupKeyRef.current = key;

    if (adjustingPickup || routePolyline.length > 1) return;

    programmaticMoveRef.current = true;
    map.easeTo({
      center: [pickupCoords.lng, pickupCoords.lat],
      zoom: 14.8,
      pitch: 25,
      bearing: 0,
      padding: { top: TOP_PADDING, right: 20, bottom: bottomPadding, left: 20 },
      duration: 550,
    });
  }, [pickupCoords.lat, pickupCoords.lng, adjustingPickup, routePolyline.length]);

  // Fly cleanly to new UK city when Regional Alliance switches
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (lastAllianceIdRef.current !== alliance.id) {
      lastAllianceIdRef.current = alliance.id;
      programmaticMoveRef.current = true;
      map.flyTo({
        center: [pickupCoords.lng, pickupCoords.lat],
        zoom: 14.5,
        pitch: 25,
        bearing: 0,
        padding: { top: TOP_PADDING, right: 20, bottom: bottomPadding, left: 20 },
        duration: 900,
      });
    }
  }, [alliance.id, pickupCoords.lat, pickupCoords.lng]);

  // GPS Re-centre button trigger
  useEffect(() => {
    if (recenterTrigger === 0) return;
    const map = mapRef.current;
    if (!map) return;

    if (tripPhase === 'in_progress' && activeDriverPosition) {
      programmaticMoveRef.current = true;
      map.easeTo({
        center: [activeDriverPosition.lng, activeDriverPosition.lat],
        zoom: 15.6,
        pitch: 45,
        bearing: activeDriverHeading,
        padding: { top: TOP_PADDING, right: 20, bottom: bottomPadding, left: 20 },
        duration: 650,
      });
    } else if (routePolyline.length > 1 && !adjustingPickup) {
      fitRouteCleanly(map, routePolyline, bottomPadding, 650);
    } else {
      programmaticMoveRef.current = true;
      map.flyTo({
        center: [pickupCoords.lng, pickupCoords.lat],
        zoom: 14.7,
        pitch: adjustingPickup ? 15 : 25,
        bearing: 0,
        padding: { top: TOP_PADDING, right: 20, bottom: bottomPadding, left: 20 },
        duration: 650,
      });
    }
  }, [recenterTrigger]);

  // Sync route + approach GeoJSON layers and fitBounds when destination changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    syncVectorRouteLayers(map);

    if (routePolyline.length > 1 && !adjustingPickup && tripPhase !== 'in_progress') {
      fitRouteCleanly(map, routePolyline, bottomPadding, 750);
    }
  }, [routePolyline, approachPolyline]);

  // Smooth chase camera during "Trip in progress" (pitch: 45 following the moving car)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (tripPhase === 'in_progress' && activeDriverPosition) {
      programmaticMoveRef.current = true;
      map.easeTo({
        center: [activeDriverPosition.lng, activeDriverPosition.lat],
        zoom: 15.6,
        pitch: 45,
        bearing: Math.round(activeDriverHeading),
        padding: { top: TOP_PADDING, right: 20, bottom: bottomPadding, left: 20 },
        duration: prevTripPhaseRef.current !== 'in_progress' ? 950 : 850,
        essential: true,
      });
    } else if (prevTripPhaseRef.current === 'in_progress' && tripPhase !== 'in_progress') {
      if (routePolyline.length > 1) {
        fitRouteCleanly(map, routePolyline, bottomPadding, 650);
      } else {
        programmaticMoveRef.current = true;
        map.easeTo({
          center: [pickupCoords.lng, pickupCoords.lat],
          zoom: 14.5,
          pitch: 25,
          bearing: 0,
          padding: { top: TOP_PADDING, right: 20, bottom: bottomPadding, left: 20 },
          duration: 650,
        });
      }
    }
    prevTripPhaseRef.current = tripPhase;
  }, [
    tripPhase,
    activeDriverPosition?.lat,
    activeDriverPosition?.lng,
    activeDriverHeading,
  ]);

  // Gentle low-CPU dash pulse animation while a route is visible
  useEffect(() => {
    if (routePolyline.length <= 1) return;
    let stepIdx = 0;
    const timer = setInterval(() => {
      const map = mapRef.current;
      if (!map || !styleReadyRef.current || !map.getLayer('huber-route-pulse')) return;
      stepIdx = (stepIdx + 1) % DASH_STEPS.length;
      try {
        map.setPaintProperty('huber-route-pulse', 'line-dasharray', DASH_STEPS[stepIdx]);
      } catch {
        // Ignore transient style swap
      }
    }, 380);
    return () => clearInterval(timer);
  }, [routePolyline.length > 1]);

  // Pickup marker (hidden while centre-locked floating pin mode is active)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (pickupMarkerRef.current) {
      pickupMarkerRef.current.remove();
      pickupMarkerRef.current = null;
    }

    if (adjustingPickup) return;

    const el = buildPickupPinElement(pickupLabel, darkMode);
    pickupMarkerRef.current = new maplibregl.Marker({
      element: el,
      anchor: 'bottom',
    })
      .setLngLat([pickupCoords.lng, pickupCoords.lat])
      .addTo(map);
  }, [pickupCoords.lat, pickupCoords.lng, pickupLabel, adjustingPickup, darkMode]);

  // Numbered intermediate stop markers along the multi-leg route
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    for (const m of stopMarkersRef.current) {
      m.remove();
    }
    stopMarkersRef.current = [];

    if (adjustingPickup || stops.length === 0) return;

    const compact = tripPhase !== 'in_progress';
    stopMarkersRef.current = stops.map((stop, index) => {
      const el = buildStopPinElement(index, stop.name, darkMode, compact);
      return new maplibregl.Marker({
        element: el,
        anchor: 'bottom',
      })
        .setLngLat([stop.coords.lng, stop.coords.lat])
        .addTo(map);
    });
  }, [stops, adjustingPickup, darkMode, tripPhase]);

  // Dropoff circular anchor marker
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (dropoffMarkerRef.current) {
      dropoffMarkerRef.current.remove();
      dropoffMarkerRef.current = null;
    }

    if (!dropoffCoords || adjustingPickup) return;

    const el = buildDropoffPinElement(dropoffLabel, darkMode);
    dropoffMarkerRef.current = new maplibregl.Marker({
      element: el,
      anchor: 'bottom',
    })
      .setLngLat([dropoffCoords.lng, dropoffCoords.lat])
      .addTo(map);
  }, [dropoffCoords?.lat, dropoffCoords?.lng, dropoffLabel, adjustingPickup, darkMode]);

  // Floating glassmorphic ETA badge positioned along route midpoint
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (etaMarkerRef.current) {
      etaMarkerRef.current.remove();
      etaMarkerRef.current = null;
    }

    if (
      adjustingPickup ||
      tripPhase === 'in_progress' ||
      stops.length > 0 ||
      routePolyline.length <= 1 ||
      routeDistanceKm == null ||
      routeDurationMin == null
    ) {
      return;
    }

    const midpoint = interpolatePointOnRoute(routePolyline, 0.5);
    const el = buildEtaBadgeElement(routeDurationMin, routeDistanceKm, darkMode);
    etaMarkerRef.current = new maplibregl.Marker({
      element: el,
      anchor: 'bottom',
      offset: [0, -10],
    })
      .setLngLat([midpoint.lng, midpoint.lat])
      .addTo(map);
  }, [routePolyline, routeDistanceKm, routeDurationMin, stops.length, adjustingPickup, tripPhase, darkMode]);

  // Nearby vehicles following real road coordinates with smooth heading rotation
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const existing = driverMarkersRef.current;
    const validIds = new Set(activeDriverPosition ? [] : drivers.map((d) => d.id));

    for (const [id, marker] of existing.entries()) {
      if (!validIds.has(id)) {
        marker.remove();
        existing.delete(id);
      }
    }

    if (activeDriverPosition) return;

    for (const drv of drivers) {
      const isSelected = drv.id === selectedDriverId;
      const existingMarker = existing.get(drv.id);

      if (!existingMarker) {
        const el = buildVehicleElement(drv.heading, isSelected, darkMode, () =>
          onSelectDriverRef.current?.(drv.id)
        );
        const created = new maplibregl.Marker({
          element: el,
          anchor: 'center',
        })
          .setLngLat([drv.position.lng, drv.position.lat])
          .addTo(map);
        existing.set(drv.id, created);
      } else {
        existingMarker.setLngLat([drv.position.lng, drv.position.lat]);
        const rot = existingMarker.getElement().querySelector('.huber-car-rot') as HTMLElement | null;
        if (rot) {
          rot.style.transform = `rotate(${Math.round(drv.heading)}deg)`;
          rot.innerHTML = createVehicleSvg(isSelected, darkMode);
        }
      }
    }
  }, [drivers, selectedDriverId, activeDriverPosition, darkMode]);

  // Active assigned driver vehicle during live trip
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (!activeDriverPosition) {
      if (activeDriverMarkerRef.current) {
        activeDriverMarkerRef.current.remove();
        activeDriverMarkerRef.current = null;
      }
      return;
    }

    if (!activeDriverMarkerRef.current) {
      const el = buildVehicleElement(activeDriverHeading, true, darkMode);
      activeDriverMarkerRef.current = new maplibregl.Marker({
        element: el,
        anchor: 'center',
      })
        .setLngLat([activeDriverPosition.lng, activeDriverPosition.lat])
        .addTo(map);
    } else {
      activeDriverMarkerRef.current.setLngLat([
        activeDriverPosition.lng,
        activeDriverPosition.lat,
      ]);
      const rot = activeDriverMarkerRef.current
        .getElement()
        .querySelector('.huber-car-rot') as HTMLElement | null;
      if (rot) {
        rot.style.transform = `rotate(${Math.round(activeDriverHeading)}deg)`;
        rot.innerHTML = createVehicleSvg(true, darkMode);
      }
    }
  }, [activeDriverPosition?.lat, activeDriverPosition?.lng, activeDriverHeading, darkMode]);

  const activePinText = pinPreviewLabel ?? pickupLabel;
  const shortCenterLabel =
    activePinText.length > 24 ? `${activePinText.slice(0, 23)}…` : activePinText;

  return (
    <div className="relative h-full w-full">
      <div
        ref={containerRef}
        data-testid="rideshare-map"
        aria-label={`Interactive vector map of ${alliance.city}`}
        style={
          {
            '--map-attrib-bottom': `${Math.max(120, bottomPadding + 10)}px`,
          } as React.CSSProperties
        }
        className="h-full w-full"
      />

      {/* Uber/Bolt Centre-Locked Floating Emerald Pin during "Set on map" */}
      {adjustingPickup && (
        <div
          aria-hidden="true"
          data-testid="centre-locked-pickup-pin"
          style={{
            top: `calc(50% + ${(TOP_PADDING - bottomPadding) / 2}px)`,
            left: '50%',
          }}
          className="pointer-events-none absolute z-20 flex -translate-x-1/2 -translate-y-full flex-col items-center select-none"
        >
          {/* Floating street label pill */}
          <div
            className={`mb-2 flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-semibold whitespace-nowrap shadow-[0_6px_18px_rgba(15,23,42,0.18)] backdrop-blur-md transition-all duration-200 ${
              darkMode
                ? 'border-white/15 bg-[#12161C]/95 text-white'
                : 'border-slate-900/10 bg-white/95 text-slate-900'
            } ${isPanningPin ? '-translate-y-2.5 opacity-85' : 'translate-y-0 opacity-100'}`}
          >
            <span className="font-bold text-emerald-600 dark:text-emerald-400">
              {isPanningPin ? 'Moving pin' : pinModeLabel}
            </span>
            <span className="opacity-40">·</span>
            <span>{shortCenterLabel}</span>
          </div>

          {/* Pin head + slender stem that lifts on pan and snaps down on release */}
          <div
            className={`flex flex-col items-center transition-transform duration-200 ease-out ${
              isPanningPin ? '-translate-y-3 scale-105' : 'translate-y-0 scale-100'
            }`}
          >
            <div className="flex h-7 w-7 items-center justify-center rounded-full border-[3px] border-white bg-emerald-600 shadow-[0_6px_16px_rgba(5,150,105,0.45)]">
              <div className="h-2 w-2 rounded-full bg-white" />
            </div>
            <div className="-mt-0.5 h-3.5 w-[2.5px] rounded-b-full bg-emerald-700 shadow-sm" />
          </div>

          {/* Soft ground contact shadow anchored directly at the centre coordinate */}
          <div
            className={`-mt-0.5 h-2 rounded-full bg-slate-950/35 blur-[2px] transition-all duration-200 dark:bg-black/60 ${
              isPanningPin ? 'w-5 scale-125 opacity-35' : 'w-3.5 scale-100 opacity-70'
            }`}
          />
        </div>
      )}
    </div>
  );
}
