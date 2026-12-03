import { Driver, DriverAvailabilitySlot, Registration } from '../types';

export function sanitizeFirestoreId(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '');
}

export function buildDriverAvailabilitySlotId(driverKey: string, dateStr: string): string {
  const safeKey = sanitizeFirestoreId(driverKey || 'driver').slice(0, 96) || 'driver';
  const safeDate = (dateStr || '').trim().slice(0, 10);
  return `${safeKey}__${safeDate}`.slice(0, 128);
}

export function getRegDateKey(travelDate?: string | null): string {
  if (!travelDate) return '';
  const trimmed = String(travelDate).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) {
    return trimmed.slice(0, 10);
  }
  const parsed = new Date(trimmed);
  if (!Number.isNaN(parsed.getTime())) {
    const yyyy = parsed.getFullYear();
    const mm = String(parsed.getMonth() + 1).padStart(2, '0');
    const dd = String(parsed.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  }
  return '';
}

export function toLocalDateKey(date: Date): string {
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function addDaysToDateKey(dateKey: string, offsetDays: number): string {
  const parts = dateKey.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) {
    const fallback = new Date();
    fallback.setDate(fallback.getDate() + offsetDays);
    return toLocalDateKey(fallback);
  }
  const d = new Date(parts[0], parts[1] - 1, parts[2]);
  d.setDate(d.getDate() + offsetDays);
  return toLocalDateKey(d);
}

export function doesSlotMatchDriver(
  slot: DriverAvailabilitySlot,
  driver: { id?: string; email?: string | null; name?: string | null },
  matchedProfileUid?: string | null
): boolean {
  const driverId = driver.id?.trim() || '';
  const driverEmail = driver.email?.trim().toLowerCase() || '';
  const slotDriverId = slot.driverId?.trim() || '';
  const slotUid = slot.driverUid?.trim() || '';
  const slotEmail = slot.driverEmail?.trim().toLowerCase() || '';

  if (driverId && (slotDriverId === driverId || slotUid === driverId)) return true;
  if (matchedProfileUid && (slotUid === matchedProfileUid || slotDriverId === matchedProfileUid)) return true;
  if (driverEmail && (slotEmail === driverEmail || slotDriverId.toLowerCase() === driverEmail)) return true;
  if (driverId && slotEmail && driverId.toLowerCase() === slotEmail) return true;
  return false;
}

export function pickLatestSlot(slots: DriverAvailabilitySlot[]): DriverAvailabilitySlot | null {
  if (slots.length === 0) return null;
  if (slots.length === 1) return slots[0];
  return [...slots].sort((a, b) => {
    const aMs = a.updatedAt?.toMillis ? a.updatedAt.toMillis() : 0;
    const bMs = b.updatedAt?.toMillis ? b.updatedAt.toMillis() : 0;
    return bMs - aMs;
  })[0];
}

export function doesRegMatchDriver(
  reg: Registration,
  driver: Driver,
  matchedProfileUid?: string | null
): boolean {
  if (
    reg.status === 'cancelled' ||
    reg.status === 'rejected' ||
    reg.status === 'driver_rejected'
  ) {
    return false;
  }

  const driverId = driver.id?.trim() || '';
  const driverEmail = driver.email?.trim().toLowerCase() || '';
  const regDriverId = reg.driverId?.trim() || '';

  if (regDriverId) {
    if (driverId && regDriverId === driverId) return true;
    if (driverEmail && regDriverId.toLowerCase() === driverEmail) return true;
    if (matchedProfileUid && regDriverId === matchedProfileUid) return true;
  }

  if (
    reg.driverName &&
    driver.name &&
    reg.driverName.trim().toLowerCase() === driver.name.trim().toLowerCase() &&
    (!regDriverId || regDriverId === driverId)
  ) {
    return true;
  }

  return false;
}

export function getDriverAvailabilityForDate(
  driver: Driver,
  dateKey: string,
  slots: DriverAvailabilitySlot[],
  matchedProfileUid?: string | null
): DriverAvailabilitySlot | null {
  if (!dateKey) return null;
  const matching = slots.filter(
    (s) => s.date === dateKey && doesSlotMatchDriver(s, driver, matchedProfileUid)
  );
  return pickLatestSlot(matching);
}
