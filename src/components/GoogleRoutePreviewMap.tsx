import React, { useEffect } from 'react';
import { Map as GoogleMap, AdvancedMarker, Pin, useMap } from '@vis.gl/react-google-maps';

interface RoutePoint {
  label: string;
  lat: number;
  lng: number;
}

interface GoogleRoutePreviewMapProps {
  pickup?: RoutePoint | null;
  destination?: RoutePoint | null;
  additionalDestinations?: RoutePoint[];
}

function BoundsFitter({ pickup, destination, additionalDestinations = [] }: GoogleRoutePreviewMapProps) {
  const map = useMap();

  useEffect(() => {
    if (!map) return;

    const allPoints: RoutePoint[] = [];
    if (pickup) allPoints.push(pickup);
    if (destination) allPoints.push(destination);
    additionalDestinations.forEach((p) => {
      if (p) allPoints.push(p);
    });

    if (allPoints.length > 1) {
      const bounds = new google.maps.LatLngBounds();
      allPoints.forEach((pt) => bounds.extend({ lat: pt.lat, lng: pt.lng }));
      map.fitBounds(bounds, 48);
    } else if (allPoints.length === 1) {
      map.panTo({ lat: allPoints[0].lat, lng: allPoints[0].lng });
      map.setZoom(15);
    }
  }, [map, pickup, destination, additionalDestinations]);

  return null;
}

export default function GoogleRoutePreviewMap({
  pickup,
  destination,
  additionalDestinations = [],
}: GoogleRoutePreviewMapProps) {
  if (!pickup && !destination && additionalDestinations.length === 0) return null;

  const initialCenter = pickup
    ? { lat: pickup.lat, lng: pickup.lng }
    : destination
    ? { lat: destination.lat, lng: destination.lng }
    : additionalDestinations[0]
    ? { lat: additionalDestinations[0].lat, lng: additionalDestinations[0].lng }
    : { lat: 7.0086, lng: 100.4747 };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between flex-wrap gap-2 text-[11px] font-bold text-slate-500">
        <span>แผนที่ตรวจสอบจุดรับ-ปลายทาง (Google Maps Preview)</span>
        <div className="flex items-center gap-3 flex-wrap">
          {pickup && (
            <span className="flex items-center gap-1 text-indigo-700">
              <span className="w-2.5 h-2.5 rounded-full bg-indigo-600 inline-block" /> จุดรับ
            </span>
          )}
          {destination && (
            <span className="flex items-center gap-1 text-red-700">
              <span className="w-2.5 h-2.5 rounded-full bg-red-600 inline-block" /> ปลายทางที่ 1
            </span>
          )}
          {additionalDestinations.length > 0 && (
            <span className="flex items-center gap-1 text-amber-700">
              <span className="w-2.5 h-2.5 rounded-full bg-amber-500 inline-block" /> จุดส่งเพิ่มเติม ({additionalDestinations.length})
            </span>
          )}
        </div>
      </div>

      <div className="w-full h-56 rounded-2xl overflow-hidden border border-slate-200 shadow-sm">
        <GoogleMap
          mapId="DEMO_MAP_ID"
          defaultCenter={initialCenter}
          defaultZoom={14}
          gestureHandling="greedy"
          disableDefaultUI={false}
          internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
          style={{ width: '100%', height: '100%' }}
        >
          <BoundsFitter
            pickup={pickup}
            destination={destination}
            additionalDestinations={additionalDestinations}
          />

          {pickup && (
            <AdvancedMarker position={{ lat: pickup.lat, lng: pickup.lng }} title={`จุดรับ: ${pickup.label}`}>
              <Pin background="#4f46e5" borderColor="#312e81" glyphColor="#ffffff" />
            </AdvancedMarker>
          )}

          {destination && (
            <AdvancedMarker
              position={{ lat: destination.lat, lng: destination.lng }}
              title={`ปลายทาง 1: ${destination.label}`}
            >
              <Pin background="#dc2626" borderColor="#7f1d1d" glyphColor="#ffffff" />
            </AdvancedMarker>
          )}

          {additionalDestinations.map((stop, idx) => (
            <AdvancedMarker
              key={`${stop.lat}-${stop.lng}-${idx}`}
              position={{ lat: stop.lat, lng: stop.lng }}
              title={`จุดส่งที่ ${idx + 2}: ${stop.label}`}
            >
              <Pin background="#f59e0b" borderColor="#92400e" glyphColor="#ffffff" />
            </AdvancedMarker>
          ))}
        </GoogleMap>
      </div>
    </div>
  );
}
