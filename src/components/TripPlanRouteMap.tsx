import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Map as GoogleMap,
  AdvancedMarker,
  Pin,
  InfoWindow,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import { ExternalLink, Loader2, Navigation, Route as RouteIcon, Clock, Coffee } from 'lucide-react';
import { DestinationBase, PickupPoint, Registration, TripPlanRestStop } from '../types';
import { calculateDistanceKm, estimateEtaMinutes, formatDistanceLabel, getTicketPickupCoords } from '../lib/geo';
import { cn } from '../lib/utils';

export interface ComputedTripPlanMetrics {
  distanceMeters: number;
  durationMillis: number;
  distanceText: string;
  durationText: string;
  source: 'google_maps' | 'estimate';
}

interface TripPlanMarker {
  id: string;
  kind: 'pickup' | 'drop' | 'rest' | 'destination';
  title: string;
  subtitle?: string;
  lat: number;
  lng: number;
  orderLabel: string;
}

interface TripPlanRouteMapProps {
  registration: Registration;
  pickupPoints?: PickupPoint[];
  destinations?: DestinationBase[];
  restStops?: TripPlanRestStop[];
  onRouteComputed?: (metrics: ComputedTripPlanMetrics) => void;
  heightClassName?: string;
}

function formatDurationThai(totalMinutes: number): string {
  if (!Number.isFinite(totalMinutes) || totalMinutes <= 0) return '-';
  if (totalMinutes < 60) return `~${Math.round(totalMinutes)} นาที`;
  const hrs = Math.floor(totalMinutes / 60);
  const mins = Math.round(totalMinutes % 60);
  return mins > 0 ? `~${hrs} ชม. ${mins} นาที` : `~${hrs} ชม.`;
}

function isGmpQuotaErr(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err || '');
  return (
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('OVER_QUERY_LIMIT') ||
    msg.includes('429') ||
    msg.includes('Quota')
  );
}

interface RouteComputeLayerProps {
  origin: google.maps.LatLngLiteral | string | null;
  destination: google.maps.LatLngLiteral | string | null;
  waypoints: Array<google.maps.LatLngLiteral | string>;
  markers: TripPlanMarker[];
  onMetrics: (metrics: ComputedTripPlanMetrics | null, errMsg: string | null) => void;
  onLoadingChange: (loading: boolean) => void;
}

function RouteComputeLayer({
  origin,
  destination,
  waypoints,
  markers,
  onMetrics,
  onLoadingChange,
}: RouteComputeLayerProps) {
  const map = useMap();
  const routesLib = useMapsLibrary('routes');
  const polylinesRef = useRef<google.maps.Polyline[]>([]);

  const waypointsKey = useMemo(
    () =>
      waypoints
        .map((w) => (typeof w === 'string' ? w : `${w.lat.toFixed(5)},${w.lng.toFixed(5)}`))
        .join('|'),
    [waypoints]
  );

  const originKey = useMemo(
    () => (origin ? (typeof origin === 'string' ? origin : `${origin.lat.toFixed(5)},${origin.lng.toFixed(5)}`) : ''),
    [origin]
  );

  const destKey = useMemo(
    () =>
      destination
        ? typeof destination === 'string'
          ? destination
          : `${destination.lat.toFixed(5)},${destination.lng.toFixed(5)}`
        : '',
    [destination]
  );

  useEffect(() => {
    if (!map) return;

    const fitAllMarkers = () => {
      if (markers.length === 0) return;
      if (markers.length === 1) {
        map.setCenter({ lat: markers[0].lat, lng: markers[0].lng });
        map.setZoom(13);
        return;
      }
      if (typeof google !== 'undefined' && google.maps?.LatLngBounds) {
        const bounds = new google.maps.LatLngBounds();
        markers.forEach((m) => bounds.extend({ lat: m.lat, lng: m.lng }));
        map.fitBounds(bounds, 48);
      }
    };

    polylinesRef.current.forEach((p) => p.setMap(null));
    polylinesRef.current = [];

    if (!routesLib || !(routesLib.Route as any)?.computeRoutes || !origin || !destination) {
      fitAllMarkers();
      return;
    }

    let cancelled = false;
    onLoadingChange(true);

    const runCompute = async () => {
      const attempt = async (withWaypoints: boolean) => {
        const request: any = {
          origin,
          destination,
          travelMode: 'DRIVING',
          fields: ['path', 'distanceMeters', 'durationMillis', 'viewport'],
        };
        if (withWaypoints && waypoints.length > 0) {
          request.intermediates = waypoints.slice(0, 12).map((w) => ({ location: w }));
        }
        return (routesLib.Route as any).computeRoutes(request);
      };

      try {
        let response: any;
        try {
          response = await attempt(true);
        } catch (firstErr) {
          if (waypoints.length > 0 && !isGmpQuotaErr(firstErr)) {
            response = await attempt(false);
          } else {
            throw firstErr;
          }
        }

        if (cancelled) return;
        const primaryRoute = response?.routes?.[0];
        if (!primaryRoute) {
          fitAllMarkers();
          onMetrics(null, null);
          return;
        }

        if (typeof primaryRoute.createPolylines === 'function') {
          const newPolylines: google.maps.Polyline[] = primaryRoute.createPolylines();
          newPolylines.forEach((pl) => {
            pl.setOptions({
              strokeColor: '#4f46e5',
              strokeOpacity: 0.9,
              strokeWeight: 5,
            });
            pl.setMap(map);
          });
          polylinesRef.current = newPolylines;
        }

        if (primaryRoute.viewport) {
          map.fitBounds(primaryRoute.viewport);
        } else {
          fitAllMarkers();
        }

        const distanceMeters = typeof primaryRoute.distanceMeters === 'number' ? primaryRoute.distanceMeters : 0;
        const durationMillis = typeof primaryRoute.durationMillis === 'number' ? primaryRoute.durationMillis : 0;
        const distanceText = distanceMeters > 0 ? formatDistanceLabel(distanceMeters / 1000) : '-';
        const durationText = durationMillis > 0 ? formatDurationThai(durationMillis / 60000) : '-';

        onMetrics(
          {
            distanceMeters,
            durationMillis,
            distanceText,
            durationText,
            source: 'google_maps',
          },
          null
        );
      } catch (err: any) {
        if (cancelled) return;
        if (isGmpQuotaErr(err)) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        console.warn('TripPlanRouteMap computeRoutes warning:', err);
        fitAllMarkers();

        // Fallback straight-line estimate when markers exist
        const coordMarkers = markers;
        if (coordMarkers.length >= 2) {
          let totalKm = 0;
          for (let i = 0; i < coordMarkers.length - 1; i++) {
            totalKm += calculateDistanceKm(
              coordMarkers[i].lat,
              coordMarkers[i].lng,
              coordMarkers[i + 1].lat,
              coordMarkers[i + 1].lng
            );
          }
          const estMin = estimateEtaMinutes(totalKm, 55);
          onMetrics(
            {
              distanceMeters: Math.round(totalKm * 1000),
              durationMillis: estMin * 60000,
              distanceText: formatDistanceLabel(totalKm),
              durationText: formatDurationThai(estMin),
              source: 'estimate',
            },
            null
          );
        } else {
          onMetrics(null, null);
        }
      } finally {
        if (!cancelled) onLoadingChange(false);
      }
    };

    void runCompute();

    return () => {
      cancelled = true;
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
    };
  }, [map, routesLib, originKey, destKey, waypointsKey, markers.length]);

  return null;
}

export default function TripPlanRouteMap({
  registration,
  pickupPoints = [],
  destinations = [],
  restStops = [],
  onRouteComputed,
  heightClassName = 'h-64 sm:h-72',
}: TripPlanRouteMapProps) {
  const [selectedMarker, setSelectedMarker] = useState<TripPlanMarker | null>(null);
  const [metrics, setMetrics] = useState<ComputedTripPlanMetrics | null>(null);
  const [isComputing, setIsComputing] = useState(false);

  const pickupCoords = useMemo(
    () => getTicketPickupCoords(registration, pickupPoints),
    [registration, pickupPoints]
  );

  const destCoords = useMemo(() => {
    if (
      typeof registration.destinationLocation?.latitude === 'number' &&
      typeof registration.destinationLocation?.longitude === 'number'
    ) {
      return {
        lat: registration.destinationLocation.latitude,
        lng: registration.destinationLocation.longitude,
      };
    }
    const base = destinations.find((d) => d.name === registration.destination);
    if (base && typeof base.lat === 'number' && typeof base.lng === 'number') {
      return { lat: base.lat, lng: base.lng };
    }
    return null;
  }, [registration, destinations]);

  const markers = useMemo<TripPlanMarker[]>(() => {
    const list: TripPlanMarker[] = [];
    if (pickupCoords) {
      list.push({
        id: 'pickup',
        kind: 'pickup',
        title: registration.pickupPoint || 'จุดรับผู้โดยสาร',
        subtitle: registration.pickupAddress,
        lat: pickupCoords.lat,
        lng: pickupCoords.lng,
        orderLabel: 'รับ',
      });
    }

    (registration.additionalDropPoints || []).forEach((dp, idx) => {
      if (typeof dp.lat === 'number' && typeof dp.lng === 'number') {
        list.push({
          id: `drop-${idx}`,
          kind: 'drop',
          title: dp.name,
          subtitle: dp.address,
          lat: dp.lat,
          lng: dp.lng,
          orderLabel: `ส่ง ${idx + 2}`,
        });
      }
    });

    restStops.forEach((rs, idx) => {
      if (typeof rs.lat === 'number' && typeof rs.lng === 'number') {
        list.push({
          id: `rest-${idx}`,
          kind: 'rest',
          title: rs.name,
          subtitle: [
            rs.durationMinutes ? `พัก ~${rs.durationMinutes} นาที` : null,
            rs.note || rs.address,
          ]
            .filter(Boolean)
            .join(' • '),
          lat: rs.lat,
          lng: rs.lng,
          orderLabel: `พัก ${idx + 1}`,
        });
      }
    });

    if (destCoords) {
      list.push({
        id: 'destination',
        kind: 'destination',
        title: registration.destination || 'ปลายทาง',
        subtitle: registration.destinationAddress,
        lat: destCoords.lat,
        lng: destCoords.lng,
        orderLabel: 'ถึง',
      });
    }

    return list;
  }, [pickupCoords, destCoords, registration, restStops]);

  const originInput = useMemo<google.maps.LatLngLiteral | string | null>(() => {
    if (pickupCoords) return pickupCoords;
    const label = registration.pickupAddress?.trim() || registration.pickupPoint?.trim();
    return label && label !== 'Pending Admin Assignment' ? `${label}, Thailand` : null;
  }, [pickupCoords, registration.pickupAddress, registration.pickupPoint]);

  const destinationInput = useMemo<google.maps.LatLngLiteral | string | null>(() => {
    if (destCoords) return destCoords;
    const label = registration.destinationAddress?.trim() || registration.destination?.trim();
    return label ? `${label}, Thailand` : null;
  }, [destCoords, registration.destinationAddress, registration.destination]);

  const waypointInputs = useMemo<Array<google.maps.LatLngLiteral | string>>(() => {
    const pts: Array<google.maps.LatLngLiteral | string> = [];
    (registration.additionalDropPoints || []).forEach((dp) => {
      if (typeof dp.lat === 'number' && typeof dp.lng === 'number') {
        pts.push({ lat: dp.lat, lng: dp.lng });
      } else if (dp.address || dp.name) {
        pts.push(`${dp.address || dp.name}, Thailand`);
      }
    });
    restStops.forEach((rs) => {
      if (typeof rs.lat === 'number' && typeof rs.lng === 'number') {
        pts.push({ lat: rs.lat, lng: rs.lng });
      }
    });
    return pts;
  }, [registration.additionalDropPoints, restStops]);

  const defaultCenter = useMemo<google.maps.LatLngLiteral>(() => {
    if (pickupCoords) return pickupCoords;
    if (destCoords) return destCoords;
    return { lat: 7.0086, lng: 100.4747 };
  }, [pickupCoords, destCoords]);

  const externalDirectionsUrl = useMemo(() => {
    const originStr = pickupCoords
      ? `${pickupCoords.lat},${pickupCoords.lng}`
      : registration.pickupAddress || registration.pickupPoint || '';
    const destStr = destCoords
      ? `${destCoords.lat},${destCoords.lng}`
      : registration.destinationAddress || registration.destination || '';
    const waypointStrs = [
      ...(registration.additionalDropPoints || []).map((dp) =>
        typeof dp.lat === 'number' && typeof dp.lng === 'number' ? `${dp.lat},${dp.lng}` : dp.address || dp.name
      ),
      ...restStops.map((rs) =>
        typeof rs.lat === 'number' && typeof rs.lng === 'number' ? `${rs.lat},${rs.lng}` : rs.address || rs.name
      ),
    ]
      .filter(Boolean)
      .slice(0, 9);

    const params = new URLSearchParams({ api: '1' });
    if (originStr && originStr !== 'Pending Admin Assignment') params.set('origin', originStr);
    if (destStr) params.set('destination', destStr);
    if (waypointStrs.length > 0) params.set('waypoints', waypointStrs.join('|'));
    params.set('travelmode', 'driving');
    return `https://www.google.com/maps/dir/?${params.toString()}`;
  }, [pickupCoords, destCoords, registration, restStops]);

  return (
    <div className="space-y-2.5">
      <div className={cn('relative w-full rounded-2xl overflow-hidden border border-slate-200 bg-slate-100 shadow-sm', heightClassName)}>
        <GoogleMap
          mapId="DEMO_MAP_ID"
          internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
          defaultCenter={defaultCenter}
          defaultZoom={11}
          gestureHandling="greedy"
          disableDefaultUI={false}
          streetViewControl={false}
          mapTypeControl={false}
          className="w-full h-full"
        >
          <RouteComputeLayer
            origin={originInput}
            destination={destinationInput}
            waypoints={waypointInputs}
            markers={markers}
            onLoadingChange={setIsComputing}
            onMetrics={(m) => {
              setMetrics(m);
              if (m && onRouteComputed) onRouteComputed(m);
            }}
          />

          {markers.map((marker) => {
            const pinStyle =
              marker.kind === 'pickup'
                ? { background: '#10b981', borderColor: '#047857', glyphColor: '#ffffff' }
                : marker.kind === 'destination'
                ? { background: '#e11d48', borderColor: '#9f1239', glyphColor: '#ffffff' }
                : marker.kind === 'rest'
                ? { background: '#f59e0b', borderColor: '#b45309', glyphColor: '#ffffff' }
                : { background: '#4f46e5', borderColor: '#3730a3', glyphColor: '#ffffff' };

            return (
              <AdvancedMarker
                key={marker.id}
                position={{ lat: marker.lat, lng: marker.lng }}
                title={marker.title}
                onClick={() => setSelectedMarker(marker)}
              >
                <Pin
                  background={pinStyle.background}
                  borderColor={pinStyle.borderColor}
                  glyphColor={pinStyle.glyphColor}
                  scale={marker.kind === 'rest' ? 1.0 : 1.15}
                >
                  <span className="text-[9px] font-black">{marker.orderLabel}</span>
                </Pin>
              </AdvancedMarker>
            );
          })}

          {selectedMarker && (
            <InfoWindow
              position={{ lat: selectedMarker.lat, lng: selectedMarker.lng }}
              onCloseClick={() => setSelectedMarker(null)}
            >
              <div className="p-1 max-w-[200px] text-left">
                <p className="text-xs font-black text-slate-900">{selectedMarker.title}</p>
                {selectedMarker.subtitle && (
                  <p className="text-[11px] text-slate-600 mt-0.5">{selectedMarker.subtitle}</p>
                )}
              </div>
            </InfoWindow>
          )}
        </GoogleMap>

        {/* Floating Route Telemetry Strip */}
        <div className="absolute top-2.5 left-2.5 right-2.5 flex flex-wrap items-center justify-between gap-2 pointer-events-none">
          <div className="pointer-events-auto bg-white/95 backdrop-blur px-3 py-1.5 rounded-xl shadow-md border border-slate-200 flex items-center gap-2 text-xs">
            {isComputing ? (
              <>
                <Loader2 className="w-3.5 h-3.5 text-indigo-600 animate-spin" />
                <span className="font-bold text-slate-700">กำลังคำนวณเส้นทาง Google Maps...</span>
              </>
            ) : metrics ? (
              <>
                <RouteIcon className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                <span className="font-black text-slate-900">{metrics.distanceText}</span>
                <span className="text-slate-300">•</span>
                <Clock className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <span className="font-black text-emerald-700">{metrics.durationText}</span>
              </>
            ) : (
              <>
                <Navigation className="w-3.5 h-3.5 text-indigo-600" />
                <span className="font-bold text-slate-700">
                  {registration.pickupPoint} → {registration.destination}
                </span>
              </>
            )}
          </div>

          <a
            href={externalDirectionsUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="pointer-events-auto px-3 py-1.5 rounded-xl bg-slate-900/90 hover:bg-slate-900 text-white text-[11px] font-black flex items-center gap-1.5 shadow-md transition-all"
          >
            <ExternalLink className="w-3.5 h-3.5" /> เปิดเส้นทางใน Google Maps
          </a>
        </div>
      </div>

      {/* Legend */}
      <div className="flex flex-wrap items-center gap-3 text-[11px] font-bold text-slate-600 px-1">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" /> จุดรับ (Pickup)
        </span>
        {(registration.additionalDropPoints?.length || 0) > 0 && (
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-indigo-600" /> จุดส่งเพิ่มเติม
          </span>
        )}
        {restStops.length > 0 && (
          <span className="inline-flex items-center gap-1.5">
            <Coffee className="w-3 h-3 text-amber-600" /> จุดแวะพัก ({restStops.length})
          </span>
        )}
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-rose-600" /> ปลายทาง (Destination)
        </span>
      </div>
    </div>
  );
}
