import { Driver, DriverLocation, PickupPoint, Registration } from '../types';

export function calculateDistanceKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

export function estimateEtaMinutes(distanceKm: number, avgSpeedKmh = 30): number {
  if (!Number.isFinite(distanceKm) || distanceKm < 0) return 1;
  if (distanceKm < 0.25) return 1;
  return Math.max(1, Math.round((distanceKm / avgSpeedKmh) * 60));
}

export function formatDistanceLabel(distanceKm: number): string {
  if (!Number.isFinite(distanceKm)) return '';
  if (distanceKm < 1) {
    return `${Math.max(50, Math.round(distanceKm * 1000))} ม.`;
  }
  return `${distanceKm.toFixed(1)} กม.`;
}

export function formatLocationTime(lastUpdate: any): string | null {
  if (!lastUpdate) return null;
  try {
    let d: Date | null = null;
    if (typeof lastUpdate?.toDate === 'function') {
      d = lastUpdate.toDate();
    } else if (lastUpdate instanceof Date) {
      d = lastUpdate;
    } else if (typeof lastUpdate === 'number') {
      d = new Date(lastUpdate);
    } else if (typeof lastUpdate?.seconds === 'number') {
      d = new Date(lastUpdate.seconds * 1000);
    }
    if (!d || isNaN(d.getTime())) return null;
    return d.toLocaleTimeString('th-TH', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return null;
  }
}

export function findDriverLocationForTicket(
  ticket: Registration,
  driverLocations: DriverLocation[],
  drivers: Driver[] = []
): DriverLocation | undefined {
  const withCoords = driverLocations.filter(
    (l) => typeof l.lat === 'number' && typeof l.lng === 'number'
  );
  if (withCoords.length === 0) return undefined;

  // Prefer online/on_trip entries when multiple entries exist
  const sorted = [...withCoords].sort((a, b) => {
    const scoreA = a.status === 'on_trip' ? 2 : a.status === 'online' ? 1 : 0;
    const scoreB = b.status === 'on_trip' ? 2 : b.status === 'online' ? 1 : 0;
    return scoreB - scoreA;
  });

  const ticketDriverId = ticket.driverId?.trim();
  const ticketDriverName = ticket.driverName?.trim().toLowerCase();
  const ticketDriverPhone = ticket.driverPhone?.trim();

  // 1. Direct ID / record ID match
  if (ticketDriverId) {
    const direct = sorted.find(
      (l) =>
        l.driverId === ticketDriverId ||
        l.driverRecordId === ticketDriverId ||
        (l.driverEmail && l.driverEmail.toLowerCase() === ticketDriverId.toLowerCase())
    );
    if (direct) return direct;
  }

  // 2. Cross-reference drivers collection (since ticket.driverId is often drivers/{docId}, whereas driverLocations doc is auth.uid)
  const matchedDriver = drivers.find(
    (d) =>
      (ticketDriverId && d.id === ticketDriverId) ||
      (ticketDriverName && d.name?.trim().toLowerCase() === ticketDriverName) ||
      (ticketDriverPhone && d.phone?.trim() === ticketDriverPhone)
  );

  if (matchedDriver) {
    const matchedEmail = matchedDriver.email?.trim().toLowerCase();
    const matchedName = matchedDriver.name?.trim().toLowerCase();
    const byDriverMeta = sorted.find(
      (l) =>
        (matchedDriver.id && l.driverRecordId === matchedDriver.id) ||
        (matchedEmail &&
          (l.driverEmail?.toLowerCase() === matchedEmail ||
            l.driverId?.toLowerCase() === matchedEmail)) ||
        (matchedName && l.driverName?.trim().toLowerCase() === matchedName)
    );
    if (byDriverMeta) return byDriverMeta;
  }

  // 3. Fallback by driverName on ticket
  if (ticketDriverName) {
    const byName = sorted.find(
      (l) => l.driverName?.trim().toLowerCase() === ticketDriverName
    );
    if (byName) return byName;
  }

  return undefined;
}

export function getTicketPickupCoords(
  ticket: Registration,
  pickupPoints: PickupPoint[]
): { lat: number; lng: number } | null {
  if (
    typeof ticket.location?.latitude === 'number' &&
    typeof ticket.location?.longitude === 'number'
  ) {
    return { lat: ticket.location.latitude, lng: ticket.location.longitude };
  }
  const point = pickupPoints.find((p) => p.name === ticket.pickupPoint);
  if (point && typeof point.lat === 'number' && typeof point.lng === 'number') {
    return { lat: point.lat, lng: point.lng };
  }
  return null;
}

export function playArrivalAlertChime(): void {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx =
      window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const freqs = [587.33, 783.99, 1046.5]; // D5 -> G5 -> C6 pleasant arrival chime
    freqs.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.14);
      gain.gain.setValueAtTime(0.001, now + idx * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.18, now + idx * 0.14 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.14 + 0.28);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.14);
      osc.stop(now + idx * 0.14 + 0.3);
    });
    setTimeout(() => {
      ctx.close().catch(() => {});
    }, 1200);
  } catch {
    // Ignore audio context autoplay restrictions
  }
}
