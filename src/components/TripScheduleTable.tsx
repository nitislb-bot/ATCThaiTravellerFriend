import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Clock,
  Coffee,
  Flag,
  GripVertical,
  MapPin,
  Navigation,
  Plus,
  RefreshCw,
  Route as RouteIcon,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { format, addDays, parseISO } from 'date-fns';
import { th } from 'date-fns/locale';
import {
  Registration,
  TripPlanRestStop,
  TripScheduleDay,
  TripScheduleItem,
  TripScheduleItemType,
} from '../types';
import { cn } from '../lib/utils';
import { ComputedTripPlanMetrics } from './TripPlanRouteMap';

interface TripScheduleTableProps {
  registration: Registration;
  scheduleDays: TripScheduleDay[];
  onChange: (days: TripScheduleDay[]) => void;
  restStops: TripPlanRestStop[];
  computedMetrics?: ComputedTripPlanMetrics | null;
  editable: boolean;
}

const ITEM_TYPE_META: Record<
  TripScheduleItemType,
  { label: string; badgeClass: string }
> = {
  standby: {
    label: 'Standby ล่วงหน้า',
    badgeClass: 'bg-amber-100 text-amber-900 border-amber-300',
  },
  pickup: {
    label: 'จุดนัดรับ',
    badgeClass: 'bg-emerald-100 text-emerald-900 border-emerald-300',
  },
  rest_stop: {
    label: 'จุดแวะพัก',
    badgeClass: 'bg-orange-100 text-orange-900 border-orange-300',
  },
  waypoint: {
    label: 'จุดแวะรับ-ส่ง',
    badgeClass: 'bg-sky-100 text-sky-900 border-sky-300',
  },
  extra: {
    label: 'เวลา/กิจกรรมเพิ่ม',
    badgeClass: 'bg-purple-100 text-purple-900 border-purple-300',
  },
  destination: {
    label: 'ปลายทาง',
    badgeClass: 'bg-indigo-100 text-indigo-900 border-indigo-300',
  },
};

function makeItemId(prefix = 'row'): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export function extractHHMM(raw?: string | null, travelDate?: string | null): string {
  const fromPickup = raw?.match(/(\d{1,2})[:.](\d{2})/);
  if (fromPickup) {
    const hh = String(Math.min(23, Math.max(0, Number(fromPickup[1])))).padStart(2, '0');
    const mm = String(Math.min(59, Math.max(0, Number(fromPickup[2])))).padStart(2, '0');
    return `${hh}:${mm}`;
  }
  const fromTravel = travelDate?.match(/T(\d{1,2}):(\d{2})/);
  if (fromTravel) {
    const hh = String(Math.min(23, Math.max(0, Number(fromTravel[1])))).padStart(2, '0');
    const mm = String(Math.min(59, Math.max(0, Number(fromTravel[2])))).padStart(2, '0');
    return `${hh}:${mm}`;
  }
  return '08:00';
}

export function extractIsoDate(travelDate?: string | null): string | undefined {
  if (!travelDate) return undefined;
  const m = travelDate.match(/^(\d{4}-\d{2}-\d{2})/);
  return m ? m[1] : undefined;
}

export function hhmmToMinutes(hhmm: string): number {
  const m = hhmm.match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return 8 * 60;
  return Number(m[1]) * 60 + Number(m[2]);
}

export function minutesToHHMM(totalMinutes: number): string {
  const norm = ((Math.round(totalMinutes) % 1440) + 1440) % 1440;
  const hh = String(Math.floor(norm / 60)).padStart(2, '0');
  const mm = String(norm % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function formatMinutesThai(totalMinutes: number): string {
  const mins = Math.max(0, Math.round(totalMinutes));
  if (mins === 0) return '0 นาที';
  const hrs = Math.floor(mins / 60);
  const rem = mins % 60;
  if (hrs > 0 && rem > 0) return `${hrs} ชม. ${rem} นาที`;
  if (hrs > 0) return `${hrs} ชม.`;
  return `${rem} นาที`;
}

export function recalculateDayTimeline(day: TripScheduleDay): TripScheduleDay {
  const lead = Math.max(0, Math.min(180, Number(day.standbyLeadMinutes ?? 30)));
  if (!day.items || day.items.length === 0) return day;

  const updated = day.items.map((it) => ({ ...it }));
  const pickupIdx = updated.findIndex((it) => it.type === 'pickup');
  const standbyIdx = updated.findIndex((it) => it.type === 'standby');

  let anchorMinutes =
    pickupIdx >= 0
      ? hhmmToMinutes(updated[pickupIdx].time || '08:00')
      : standbyIdx >= 0
      ? hhmmToMinutes(updated[standbyIdx].time || '07:30') + lead
      : hhmmToMinutes(updated[0].time || '08:00');

  if (standbyIdx >= 0 && pickupIdx > standbyIdx) {
    updated[standbyIdx].time = minutesToHHMM(anchorMinutes - lead);
    updated[standbyIdx].stopDurationMinutes = lead;
  }

  let runningMinutes = anchorMinutes;
  const startFrom = pickupIdx >= 0 ? pickupIdx : 0;

  for (let i = startFrom; i < updated.length; i++) {
    const item = updated[i];
    if (i === startFrom) {
      item.time = minutesToHHMM(runningMinutes);
    } else {
      const prev = updated[i - 1];
      const prevStay =
        prev.type === 'standby'
          ? 0
          : Math.max(0, Number(prev.stopDurationMinutes || 0));
      const driveMins = Math.max(0, Number(item.travelMinutes || 0));
      runningMinutes = runningMinutes + prevStay + driveMins;
      item.time = minutesToHHMM(runningMinutes);
    }
  }

  return {
    ...day,
    standbyLeadMinutes: lead,
    items: updated,
  };
}

export function buildDefaultDayOne(
  registration: Registration,
  restStops: TripPlanRestStop[],
  computedMetrics?: ComputedTripPlanMetrics | null
): TripScheduleDay {
  const pickupHHMM = extractHHMM(registration.pickupTime, registration.travelDate);
  const standbyLead = 30;
  const standbyHHMM = minutesToHHMM(hhmmToMinutes(pickupHHMM) - standbyLead);
  const baseDate = extractIsoDate(registration.travelDate);

  const parsedTotalKm =
    computedMetrics?.distanceMeters && computedMetrics.distanceMeters > 0
      ? Math.round(computedMetrics.distanceMeters / 1000)
      : undefined;
  const parsedTotalDriveMins =
    computedMetrics?.durationMillis && computedMetrics.durationMillis > 0
      ? Math.max(5, Math.round(computedMetrics.durationMillis / 60000))
      : undefined;

  const items: TripScheduleItem[] = [
    {
      id: makeItemId('standby'),
      type: 'standby',
      time: standbyHHMM,
      title: `คนขับถึงจุดนัดพบ (Standby ก่อนเวลานัด ${standbyLead} นาที)`,
      location: registration.pickupPoint || 'จุดนัดพบผู้โดยสาร',
      distanceKm: 0,
      travelMinutes: 0,
      stopDurationMinutes: standbyLead,
      note: 'ตรวจความพร้อมรถ แอร์ น้ำดื่ม และแจ้งผู้โดยสาร',
    },
    {
      id: makeItemId('pickup'),
      type: 'pickup',
      time: pickupHHMM,
      title: 'รับผู้โดยสาร & ออกเดินทาง',
      location: registration.pickupPoint || 'จุดนัดรับผู้โดยสาร',
      distanceKm: 0,
      travelMinutes: 0,
      stopDurationMinutes: 0,
      note: registration.fullName ? `ผู้โดยสาร: ${registration.fullName}` : undefined,
    },
  ];

  // Distribute distance/drive duration across stops + destination if known
  const segmentCount = Math.max(1, (restStops?.length || 0) + 1);
  const avgSegKm =
    parsedTotalKm && segmentCount > 0 ? Math.max(1, Math.round(parsedTotalKm / segmentCount)) : undefined;
  const avgSegMins =
    parsedTotalDriveMins && segmentCount > 0
      ? Math.max(5, Math.round(parsedTotalDriveMins / segmentCount))
      : 45;

  (restStops || []).forEach((stop, idx) => {
    items.push({
      id: makeItemId(`rest${idx + 1}`),
      type: 'rest_stop',
      time: pickupHHMM,
      title: `จุดแวะพักที่ ${idx + 1}: ${stop.name}`,
      location: stop.address || stop.name,
      distanceKm: stop.distanceKm ?? avgSegKm ?? 40,
      travelMinutes: stop.travelMinutes ?? avgSegMins,
      stopDurationMinutes: stop.durationMinutes ?? 15,
      note: stop.note || 'พักรถ / ห้องน้ำ / เติมน้ำมัน',
    });
  });

  (registration.additionalDropPoints || []).forEach((dp, idx) => {
    items.push({
      id: makeItemId(`drop${idx + 1}`),
      type: 'waypoint',
      time: pickupHHMM,
      title: `จุดส่ง/แวะเพิ่มเติมที่ ${idx + 1}: ${dp.name}`,
      location: dp.address || dp.name,
      distanceKm: 15,
      travelMinutes: 20,
      stopDurationMinutes: 10,
      note: 'แวะส่งผู้โดยสาร / สัมภาระ',
    });
  });

  const usedKm = items.reduce((sum, it) => sum + (Number(it.distanceKm) || 0), 0);
  const remainingKm =
    parsedTotalKm !== undefined ? Math.max(1, parsedTotalKm - usedKm) : avgSegKm ?? 40;

  items.push({
    id: makeItemId('dest'),
    type: 'destination',
    time: pickupHHMM,
    title: `ถึงปลายทาง: ${registration.destination || 'จุดหมาย'}`,
    location: registration.destinationAddress || registration.destination || 'ปลายทาง',
    distanceKm: remainingKm,
    travelMinutes: avgSegMins,
    stopDurationMinutes: 0,
    note: 'ส่งผู้โดยสารถึงจุดหมายอย่างปลอดภัย',
  });

  return recalculateDayTimeline({
    dayNumber: 1,
    date: baseDate,
    title: `วันที่ 1: ${registration.pickupPoint || 'จุดรับ'} → ${registration.destination || 'ปลายทาง'}`,
    standbyLeadMinutes: standbyLead,
    items,
  });
}

function addDaysIso(isoDate: string | undefined, offset: number): string | undefined {
  if (!isoDate) return undefined;
  try {
    return format(addDays(parseISO(isoDate), offset), 'yyyy-MM-dd');
  } catch {
    return undefined;
  }
}

function formatDayDateLabel(isoDate?: string): string {
  if (!isoDate) return '';
  try {
    return format(parseISO(isoDate), 'EEE d MMM yyyy', { locale: th });
  } catch {
    return isoDate;
  }
}

export default function TripScheduleTable({
  registration,
  scheduleDays,
  onChange,
  restStops,
  computedMetrics,
  editable,
}: TripScheduleTableProps) {
  const [activeDayIndex, setActiveDayIndex] = useState(0);
  const [draggedIndex, setDraggedIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);

  // Keep activeDayIndex in bounds
  useEffect(() => {
    if (scheduleDays.length === 0) {
      setActiveDayIndex(0);
    } else if (activeDayIndex >= scheduleDays.length) {
      setActiveDayIndex(scheduleDays.length - 1);
    }
  }, [scheduleDays.length, activeDayIndex]);

  const currentDay = scheduleDays[activeDayIndex] || scheduleDays[0];

  const dayStats = useMemo(() => {
    if (!currentDay) {
      return { totalKm: 0, totalDriveMins: 0, totalStayMins: 0, standbyTime: '-', finishTime: '-' };
    }
    const totalKm = currentDay.items.reduce((s, it) => s + (Number(it.distanceKm) || 0), 0);
    const totalDriveMins = currentDay.items.reduce((s, it) => s + (Number(it.travelMinutes) || 0), 0);
    const totalStayMins = currentDay.items.reduce(
      (s, it) => s + (it.type === 'standby' ? 0 : Number(it.stopDurationMinutes) || 0),
      0
    );
    const standbyItem = currentDay.items.find((it) => it.type === 'standby');
    const lastItem = currentDay.items[currentDay.items.length - 1];
    return {
      totalKm,
      totalDriveMins,
      totalStayMins,
      standbyTime: standbyItem?.time || currentDay.items[0]?.time || '-',
      finishTime: lastItem?.time || '-',
    };
  }, [currentDay]);

  const grandStats = useMemo(() => {
    let km = 0;
    let drive = 0;
    let stay = 0;
    scheduleDays.forEach((d) => {
      d.items.forEach((it) => {
        km += Number(it.distanceKm) || 0;
        drive += Number(it.travelMinutes) || 0;
        if (it.type !== 'standby') stay += Number(it.stopDurationMinutes) || 0;
      });
    });
    return { km, drive, stay };
  }, [scheduleDays]);

  const updateCurrentDay = (updater: (day: TripScheduleDay) => TripScheduleDay) => {
    if (!currentDay) return;
    const next = scheduleDays.map((d, idx) => (idx === activeDayIndex ? updater(d) : d));
    onChange(next);
  };

  const handleUpdateItem = (
    itemIndex: number,
    patch: Partial<TripScheduleItem>,
    autoRecalc = false
  ) => {
    updateCurrentDay((day) => {
      const nextItems = day.items.map((it, idx) => (idx === itemIndex ? { ...it, ...patch } : it));
      const updated = { ...day, items: nextItems };
      return autoRecalc ? recalculateDayTimeline(updated) : updated;
    });
  };

  const handleChangeStandbyLead = (newLead: number) => {
    const clamped = Math.max(0, Math.min(180, Math.round(newLead || 0)));
    updateCurrentDay((day) => {
      const nextItems = day.items.map((it) =>
        it.type === 'standby'
          ? {
              ...it,
              title: `คนขับถึงจุดนัดพบ (Standby ก่อนเวลานัด ${clamped} นาที)`,
              stopDurationMinutes: clamped,
            }
          : it
      );
      return recalculateDayTimeline({ ...day, standbyLeadMinutes: clamped, items: nextItems });
    });
  };

  const handleRecalculateCurrentDay = () => {
    updateCurrentDay((day) => recalculateDayTimeline(day));
  };

  const handleAddRow = (type: 'rest_stop' | 'waypoint' | 'extra') => {
    updateCurrentDay((day) => {
      const existingRestCount = day.items.filter((i) => i.type === 'rest_stop').length;
      const existingWaypointCount = day.items.filter((i) => i.type === 'waypoint').length;
      const existingExtraCount = day.items.filter((i) => i.type === 'extra').length;
      const newItem: TripScheduleItem =
        type === 'rest_stop'
          ? {
              id: makeItemId('rest'),
              type: 'rest_stop',
              time: '09:30',
              title: `จุดแวะพักที่ ${existingRestCount + 1}`,
              location: 'ปั๊มน้ำมัน / จุดพักรถ',
              distanceKm: 45,
              travelMinutes: 40,
              stopDurationMinutes: 15,
              note: 'แวะพักรถ / ห้องน้ำ',
            }
          : type === 'waypoint'
          ? {
              id: makeItemId('waypoint'),
              type: 'waypoint',
              time: '10:30',
              title: `สถานที่ที่จะไป / จุดแวะที่ ${existingWaypointCount + 1}`,
              location: 'ระบุชื่อสถานที่ / จุดหมายย่อยที่จะไป',
              distanceKm: 30,
              travelMinutes: 35,
              stopDurationMinutes: 20,
              note: 'แวะรับ-ส่ง หรือเข้าชมสถานที่',
            }
          : {
              id: makeItemId('extra'),
              type: 'extra',
              time: '12:00',
              title: `เวลาเพิ่มเติม / กิจกรรมระหว่างทริป #${existingExtraCount + 1}`,
              location: 'ระบุสถานที่หรือจุดแวะ',
              distanceKm: 15,
              travelMinutes: 20,
              stopDurationMinutes: 30,
              note: 'เผื่อเวลาเพิ่มเติมระหว่างทริป',
            };

      const destIdx = day.items.findIndex((i) => i.type === 'destination');
      const nextItems = [...day.items];
      if (destIdx >= 0) {
        nextItems.splice(destIdx, 0, newItem);
      } else {
        nextItems.push(newItem);
      }
      return recalculateDayTimeline({ ...day, items: nextItems });
    });
  };

  const handleRemoveRow = (itemIndex: number) => {
    updateCurrentDay((day) => {
      if (day.items.length <= 1) return day;
      const nextItems = day.items.filter((_, idx) => idx !== itemIndex);
      return recalculateDayTimeline({ ...day, items: nextItems });
    });
  };

  const handleMoveRow = (itemIndex: number, direction: -1 | 1) => {
    updateCurrentDay((day) => {
      const targetIdx = itemIndex + direction;
      if (targetIdx < 0 || targetIdx >= day.items.length) return day;
      const nextItems = [...day.items];
      const [moved] = nextItems.splice(itemIndex, 1);
      nextItems.splice(targetIdx, 0, moved);
      return recalculateDayTimeline({ ...day, items: nextItems });
    });
  };

  const handleReorderRow = (fromIndex: number, toIndex: number) => {
    if (fromIndex === toIndex || fromIndex < 0 || toIndex < 0) return;
    updateCurrentDay((day) => {
      if (fromIndex >= day.items.length || toIndex >= day.items.length) return day;
      const nextItems = [...day.items];
      const [moved] = nextItems.splice(fromIndex, 1);
      nextItems.splice(toIndex, 0, moved);
      return recalculateDayTimeline({ ...day, items: nextItems });
    });
  };

  const handleSyncRestStopsToCurrentDay = () => {
    updateCurrentDay((day) => {
      const standbyItem = day.items.find((i) => i.type === 'standby');
      const pickupItem = day.items.find((i) => i.type === 'pickup');
      const destItem = day.items.find((i) => i.type === 'destination');
      const extraItems = day.items.filter((i) => i.type === 'extra' || i.type === 'waypoint');

      const stopRows: TripScheduleItem[] = restStops.map((stop, idx) => ({
        id: makeItemId(`rest${idx + 1}`),
        type: 'rest_stop',
        time: pickupItem?.time || '08:00',
        title: `จุดแวะพักที่ ${idx + 1}: ${stop.name}`,
        location: stop.address || stop.name,
        distanceKm: stop.distanceKm ?? 45,
        travelMinutes: stop.travelMinutes ?? 40,
        stopDurationMinutes: stop.durationMinutes ?? 15,
        note: stop.note || 'แวะพักระหว่างเดินทาง',
      }));

      const rebuilt: TripScheduleItem[] = [
        ...(standbyItem ? [standbyItem] : []),
        ...(pickupItem ? [pickupItem] : []),
        ...stopRows,
        ...extraItems,
        ...(destItem ? [destItem] : []),
      ];

      return recalculateDayTimeline({ ...day, items: rebuilt });
    });
  };

  const handleAddNextDay = () => {
    if (scheduleDays.length >= 14) return;
    const prevDay = scheduleDays[scheduleDays.length - 1];
    const nextDayNum = scheduleDays.length + 1;
    const nextDate = addDaysIso(prevDay?.date || extractIsoDate(registration.travelDate), 1);
    const lead = prevDay?.standbyLeadMinutes ?? 30;
    const pickupHHMM = '08:00';
    const standbyHHMM = minutesToHHMM(hhmmToMinutes(pickupHHMM) - lead);

    const newDay = recalculateDayTimeline({
      dayNumber: nextDayNum,
      date: nextDate,
      title: `วันที่ ${nextDayNum}: เดินทางต่อ / ภารกิจประจำวัน`,
      standbyLeadMinutes: lead,
      items: [
        {
          id: makeItemId(`d${nextDayNum}-standby`),
          type: 'standby',
          time: standbyHHMM,
          title: `คนขับถึงจุดนัดพบ (Standby ก่อนเวลานัด ${lead} นาที)`,
          location: prevDay?.items[prevDay.items.length - 1]?.location || 'โรงแรม / จุดนัดพบ',
          distanceKm: 0,
          travelMinutes: 0,
          stopDurationMinutes: lead,
          note: 'ตรวจเช็กความพร้อมรถก่อนเริ่มงานวันที่ ' + nextDayNum,
        },
        {
          id: makeItemId(`d${nextDayNum}-pickup`),
          type: 'pickup',
          time: pickupHHMM,
          title: 'รับผู้โดยสาร & ออกเดินทาง',
          location: prevDay?.items[prevDay.items.length - 1]?.location || 'จุดนัดรับ',
          distanceKm: 0,
          travelMinutes: 0,
          stopDurationMinutes: 0,
        },
        {
          id: makeItemId(`d${nextDayNum}-rest1`),
          type: 'rest_stop',
          time: '09:00',
          title: 'จุดแวะพักที่ 1',
          location: 'จุดพักรถ / ร้านอาหารระหว่างทาง',
          distanceKm: 60,
          travelMinutes: 55,
          stopDurationMinutes: 15,
          note: 'พักรถ / ห้องน้ำ',
        },
        {
          id: makeItemId(`d${nextDayNum}-dest`),
          type: 'destination',
          time: '11:00',
          title: `ถึงจุดหมายปลายทางวันที่ ${nextDayNum}`,
          location: registration.destination || 'ปลายทาง',
          distanceKm: 60,
          travelMinutes: 55,
          stopDurationMinutes: 0,
        },
      ],
    });

    const nextDays = [...scheduleDays, newDay];
    onChange(nextDays);
    setActiveDayIndex(nextDays.length - 1);
  };

  const handleDeleteCurrentDay = () => {
    if (scheduleDays.length <= 1) return;
    const nextDays = scheduleDays
      .filter((_, idx) => idx !== activeDayIndex)
      .map((d, idx) => ({ ...d, dayNumber: idx + 1 }));
    onChange(nextDays);
    setActiveDayIndex((prev) => Math.max(0, Math.min(prev, nextDays.length - 1)));
  };

  const handleResetDefaultDayOne = () => {
    const freshDayOne = buildDefaultDayOne(registration, restStops, computedMetrics);
    if (scheduleDays.length <= 1) {
      onChange([freshDayOne]);
      setActiveDayIndex(0);
    } else {
      const next = scheduleDays.map((d, i) => (i === 0 ? freshDayOne : d));
      onChange(next);
      setActiveDayIndex(0);
    }
  };

  if (!currentDay) return null;

  return (
    <div className="p-3.5 sm:p-4 bg-white rounded-2xl border border-indigo-200 shadow-xs space-y-3.5">
      {/* Header & Multi-Day Pagination Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-slate-100">
        <div className="space-y-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="w-7 h-7 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0">
              <Clock className="w-4 h-4" />
            </span>
            <h5 className="text-xs sm:text-sm font-black text-slate-900">
              ตารางงานและแผนเวลาเดินทางรายวัน (Trip Schedule Table)
            </h5>
            <span className="px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200 text-[10px] font-black tabular-nums">
              {scheduleDays.length} วัน · หน้า {activeDayIndex + 1}/{scheduleDays.length}
            </span>
          </div>
          <p className="text-[11px] text-slate-500 pl-9">
            แสดงเวลาสแตนด์บายคนขับล่วงหน้า, จุดนัดพบ, จุดแวะพักพร้อมระยะทางและเวลาเดินทาง (เลื่อนดูหน้าถัดไปได้กรณีเดินทางหลายวัน)
          </p>
        </div>

        {/* Multi-day Page Switcher */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            disabled={activeDayIndex === 0}
            onClick={() => setActiveDayIndex((i) => Math.max(0, i - 1))}
            className="px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 text-xs font-bold text-slate-700 inline-flex items-center gap-1 transition-all cursor-pointer"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">วันก่อนหน้า</span>
          </button>

          <div className="flex flex-wrap items-center gap-1">
            {scheduleDays.map((day, idx) => (
              <button
                key={`day-tab-${day.dayNumber}-${idx}`}
                type="button"
                onClick={() => setActiveDayIndex(idx)}
                className={cn(
                  'px-2.5 py-1.5 rounded-xl text-[11px] font-black transition-all cursor-pointer border',
                  idx === activeDayIndex
                    ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
                    : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-indigo-50 hover:text-indigo-700'
                )}
              >
                วันที่ {idx + 1}
              </button>
            ))}
          </div>

          <button
            type="button"
            disabled={activeDayIndex >= scheduleDays.length - 1}
            onClick={() => setActiveDayIndex((i) => Math.min(scheduleDays.length - 1, i + 1))}
            className="px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 text-xs font-bold text-slate-700 inline-flex items-center gap-1 transition-all cursor-pointer"
          >
            <span className="hidden sm:inline">วันถัดไป</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </button>

          {editable && scheduleDays.length < 14 && (
            <button
              type="button"
              onClick={handleAddNextDay}
              className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-black inline-flex items-center gap-1 shadow-xs transition-all cursor-pointer"
              title="เพิ่มหน้าตารางงานสำหรับวันถัดไป"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>+ เพิ่มวันถัดไป</span>
            </button>
          )}
        </div>
      </div>

      {/* Active Day Metadata & Standby Lead Bar */}
      <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex-1 grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
          <div className="sm:col-span-7">
            {editable ? (
              <div className="space-y-0.5">
                <label className="text-[10px] font-black text-slate-500 uppercase">
                  หัวข้อตารางงาน (วันที่ {activeDayIndex + 1})
                </label>
                <input
                  type="text"
                  value={currentDay.title}
                  onChange={(e) =>
                    updateCurrentDay((d) => ({ ...d, title: e.target.value }))
                  }
                  className="w-full px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-xs font-bold text-slate-900 outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            ) : (
              <div>
                <p className="text-[10px] font-black text-indigo-500 uppercase">
                  ตารางงานวันที่ {activeDayIndex + 1}
                </p>
                <p className="text-xs sm:text-sm font-black text-slate-900">{currentDay.title}</p>
              </div>
            )}
          </div>

          <div className="sm:col-span-5">
            {editable ? (
              <div className="space-y-0.5">
                <label className="text-[10px] font-black text-slate-500 uppercase flex items-center gap-1">
                  <Calendar className="w-3 h-3 text-indigo-600" /> วันที่เดินทาง
                </label>
                <input
                  type="date"
                  value={currentDay.date || ''}
                  onChange={(e) =>
                    updateCurrentDay((d) => ({ ...d, date: e.target.value }))
                  }
                  className="w-full px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-xs font-bold text-slate-900 outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            ) : (
              currentDay.date && (
                <div>
                  <p className="text-[10px] font-black text-slate-400 uppercase">วันที่</p>
                  <p className="text-xs font-bold text-slate-800">
                    {formatDayDateLabel(currentDay.date)}
                  </p>
                </div>
              )
            )}
          </div>
        </div>

        {/* Standby Before Appointment Selector */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="flex items-center gap-1.5 bg-amber-50 border border-amber-200 px-2.5 py-1.5 rounded-xl">
            <ShieldCheck className="w-3.5 h-3.5 text-amber-700 shrink-0" />
            <span className="text-[11px] font-bold text-amber-900">ถึงก่อนนัด:</span>
            {editable ? (
              <select
                value={currentDay.standbyLeadMinutes ?? 30}
                onChange={(e) => handleChangeStandbyLead(Number(e.target.value))}
                className="bg-white border border-amber-300 rounded-lg px-2 py-0.5 text-[11px] font-black text-amber-950 outline-none"
              >
                <option value={15}>15 นาที</option>
                <option value={30}>30 นาที (มาตรฐาน)</option>
                <option value={45}>45 นาที</option>
                <option value={60}>60 นาที</option>
              </select>
            ) : (
              <span className="text-[11px] font-black text-amber-950">
                {currentDay.standbyLeadMinutes ?? 30} นาที
              </span>
            )}
          </div>

          {editable && scheduleDays.length > 1 && (
            <button
              type="button"
              onClick={handleDeleteCurrentDay}
              className="px-2.5 py-1.5 rounded-xl border border-rose-200 bg-white hover:bg-rose-50 text-rose-600 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
              title="ลบหน้าตารางวันนี้"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>ลบวันนี้</span>
            </button>
          )}
        </div>
      </div>

      {/* Live Day Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
        <div className="p-2.5 rounded-xl bg-amber-50/70 border border-amber-200">
          <p className="text-[10px] font-bold text-amber-800 uppercase">ถึงจุดนัดพบ (Standby)</p>
          <p className="text-sm font-black text-amber-950 tabular-nums">{dayStats.standbyTime} น.</p>
        </div>
        <div className="p-2.5 rounded-xl bg-indigo-50/70 border border-indigo-200">
          <p className="text-[10px] font-bold text-indigo-700 uppercase">ระยะทางวันนี้</p>
          <p className="text-sm font-black text-indigo-950 tabular-nums">
            {dayStats.totalKm.toLocaleString()} กม.
          </p>
        </div>
        <div className="p-2.5 rounded-xl bg-sky-50/70 border border-sky-200">
          <p className="text-[10px] font-bold text-sky-700 uppercase">เวลาขับรถ + พัก/เพิ่ม</p>
          <p className="text-xs sm:text-sm font-black text-sky-950">
            {formatMinutesThai(dayStats.totalDriveMins)} + {formatMinutesThai(dayStats.totalStayMins)}
          </p>
        </div>
        <div className="p-2.5 rounded-xl bg-emerald-50/70 border border-emerald-200">
          <p className="text-[10px] font-bold text-emerald-800 uppercase">คาดว่าถึงจุดหมาย</p>
          <p className="text-sm font-black text-emerald-950 tabular-nums">{dayStats.finishTime} น.</p>
        </div>
      </div>

      {/* At-a-glance Route & Places Sequence Strip */}
      <div className="p-2.5 rounded-xl bg-indigo-50/40 border border-indigo-100 flex flex-wrap items-center gap-1.5 text-[11px]">
        <span className="font-black text-indigo-900 mr-1 inline-flex items-center gap-1">
          <RouteIcon className="w-3.5 h-3.5 text-indigo-600" /> ลำดับเส้นทางวันนี้:
        </span>
        {currentDay.items.map((item, idx) => (
          <React.Fragment key={`flow-${item.id || idx}`}>
            <span
              className={cn(
                'inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border font-bold max-w-[240px] truncate',
                item.type === 'standby'
                  ? 'bg-amber-50 border-amber-200 text-amber-900'
                  : item.type === 'pickup'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : item.type === 'destination'
                  ? 'bg-indigo-100 border-indigo-300 text-indigo-950'
                  : 'bg-white border-slate-200 text-slate-700'
              )}
              title={`${item.time} น. - ${item.location || item.title}`}
            >
              <span className="font-black">{idx + 1}.</span>
              <span className="tabular-nums">{item.time}</span>
              <span className="truncate">{item.location || item.title}</span>
            </span>
            {idx < currentDay.items.length - 1 && (
              <span className="text-slate-400 font-black">→</span>
            )}
          </React.Fragment>
        ))}
      </div>

      {/* Easy-to-read Schedule Table */}
      <div className="overflow-x-auto rounded-xl border border-slate-200">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-slate-900 text-white text-[11px] font-black uppercase tracking-wide">
              <th className="px-2.5 py-3 w-20 text-center">
                {editable ? 'ลำดับ / สลับ' : 'ลำดับ'}
              </th>
              <th className="px-2.5 py-3 w-24">เวลา (น.)</th>
              <th className="px-2.5 py-3 w-32">ประเภท</th>
              <th className="px-3 py-3 min-w-[290px]">รายละเอียดการเดินทาง &amp; สถานที่ที่จะไป</th>
              <th className="px-2 py-3 w-20 text-center">ระยะทาง (กม.)</th>
              <th className="px-2 py-3 w-20 text-center">ขับรถ (นาที)</th>
              <th className="px-2 py-3 w-20 text-center">พัก/เพิ่ม (นาที)</th>
              {editable && <th className="px-2 py-3 w-12 text-center">ลบ</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 text-xs bg-white">
            {currentDay.items.map((item, idx) => {
              const typeMeta = ITEM_TYPE_META[item.type] || ITEM_TYPE_META.extra;
              const isDragTarget = dragOverIndex === idx && draggedIndex !== null && draggedIndex !== idx;
              return (
                <tr
                  key={item.id || `row-${idx}`}
                  draggable={editable}
                  onDragStart={() => setDraggedIndex(idx)}
                  onDragOver={(e) => {
                    if (!editable) return;
                    e.preventDefault();
                    setDragOverIndex(idx);
                  }}
                  onDrop={(e) => {
                    if (!editable) return;
                    e.preventDefault();
                    if (draggedIndex !== null) {
                      handleReorderRow(draggedIndex, idx);
                    }
                    setDraggedIndex(null);
                    setDragOverIndex(null);
                  }}
                  onDragEnd={() => {
                    setDraggedIndex(null);
                    setDragOverIndex(null);
                  }}
                  className={cn(
                    'transition-colors',
                    item.type === 'standby'
                      ? 'bg-amber-50/45'
                      : item.type === 'pickup'
                      ? 'bg-emerald-50/35'
                      : item.type === 'destination'
                      ? 'bg-indigo-50/35'
                      : 'hover:bg-slate-50/80',
                    draggedIndex === idx && 'opacity-50',
                    isDragTarget && 'ring-2 ring-inset ring-indigo-500 bg-indigo-50/70'
                  )}
                >
                  {/* Column 1: Order Badge & Reorder Up/Down Controls */}
                  <td className="px-2 py-3 text-center align-top">
                    <div className="inline-flex flex-col items-center gap-1">
                      <div className="inline-flex items-center gap-1">
                        {editable && (
                          <span
                            className="text-slate-400 cursor-grab active:cursor-grabbing"
                            title="ลากเพื่อสลับลำดับแผน"
                          >
                            <GripVertical className="w-3.5 h-3.5" />
                          </span>
                        )}
                        <span
                          className={cn(
                            'w-6 h-6 rounded-full flex items-center justify-center font-black text-xs tabular-nums',
                            item.type === 'standby'
                              ? 'bg-amber-400 text-amber-950'
                              : item.type === 'pickup'
                              ? 'bg-emerald-600 text-white'
                              : item.type === 'destination'
                              ? 'bg-indigo-600 text-white'
                              : 'bg-slate-800 text-white'
                          )}
                        >
                          {idx + 1}
                        </span>
                      </div>
                      {editable && (
                        <div className="inline-flex items-center gap-1 pt-0.5">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => handleMoveRow(idx, -1)}
                            className="p-1 rounded-md border border-slate-200 bg-white hover:bg-indigo-50 hover:border-indigo-300 text-slate-700 hover:text-indigo-700 disabled:opacity-30 cursor-pointer transition-colors"
                            title="เลื่อนขึ้นลำดับก่อนหน้า"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === currentDay.items.length - 1}
                            onClick={() => handleMoveRow(idx, 1)}
                            className="p-1 rounded-md border border-slate-200 bg-white hover:bg-indigo-50 hover:border-indigo-300 text-slate-700 hover:text-indigo-700 disabled:opacity-30 cursor-pointer transition-colors"
                            title="เลื่อนลงลำดับถัดไป"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  </td>

                  {/* Time */}
                  <td className="px-2.5 py-3 align-top">
                    {editable ? (
                      <input
                        type="time"
                        value={item.time || '08:00'}
                        onChange={(e) =>
                          handleUpdateItem(
                            idx,
                            { time: e.target.value },
                            item.type === 'pickup'
                          )
                        }
                        className="w-full px-2 py-1.5 rounded-lg border border-slate-300 bg-white font-black text-slate-900 text-xs tabular-nums outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    ) : (
                      <span className="inline-flex items-center gap-1 font-black text-slate-900 text-sm tabular-nums whitespace-nowrap">
                        {item.time || '-'} น.
                      </span>
                    )}
                  </td>

                  {/* Type */}
                  <td className="px-2.5 py-3 align-top">
                    {editable ? (
                      <select
                        value={item.type}
                        onChange={(e) =>
                          handleUpdateItem(idx, {
                            type: e.target.value as TripScheduleItemType,
                          })
                        }
                        className={cn(
                          'w-full px-2 py-1.5 rounded-lg border text-[11px] font-black outline-none',
                          typeMeta.badgeClass
                        )}
                      >
                        <option value="standby">Standby ล่วงหน้า</option>
                        <option value="pickup">จุดนัดรับ</option>
                        <option value="rest_stop">จุดแวะพัก</option>
                        <option value="waypoint">สถานที่ที่จะไป</option>
                        <option value="extra">เวลา/กิจกรรมเพิ่ม</option>
                        <option value="destination">ปลายทาง</option>
                      </select>
                    ) : (
                      <span
                        className={cn(
                          'inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-black whitespace-nowrap',
                          typeMeta.badgeClass
                        )}
                      >
                        {item.type === 'rest_stop' && <Coffee className="w-3 h-3" />}
                        {item.type === 'pickup' && <MapPin className="w-3 h-3" />}
                        {item.type === 'destination' && <Flag className="w-3 h-3" />}
                        {item.type === 'standby' && <ShieldCheck className="w-3 h-3" />}
                        {item.type === 'extra' && <Sparkles className="w-3 h-3" />}
                        {item.type === 'waypoint' && <Navigation className="w-3 h-3" />}
                        {typeMeta.label}
                      </span>
                    )}
                  </td>

                  {/* Column 4: Clear Full-Width Title, Destination/Place & Details */}
                  <td className="px-3 py-3 align-top space-y-2">
                    {editable ? (
                      <>
                        <input
                          type="text"
                          value={item.title}
                          onChange={(e) =>
                            handleUpdateItem(idx, { title: e.target.value })
                          }
                          placeholder="หัวข้อแผนการเดินทาง / กิจกรรม..."
                          className="w-full px-3 py-1.5 rounded-lg border border-slate-300 bg-white font-black text-slate-900 text-xs sm:text-[13px] outline-none focus:ring-2 focus:ring-indigo-500"
                        />
                        <div className="space-y-1.5">
                          <input
                            type="text"
                            value={item.location || ''}
                            onChange={(e) =>
                              handleUpdateItem(idx, { location: e.target.value })
                            }
                            placeholder="📍 สถานที่ที่จะไป / จุดนัดพบ / ชื่อปั๊ม / พิกัด..."
                            className="w-full px-3 py-1.5 rounded-lg border border-indigo-200 bg-indigo-50/50 text-xs font-bold text-indigo-950 placeholder:text-slate-400 outline-none focus:ring-2 focus:ring-indigo-500"
                          />
                          <input
                            type="text"
                            value={item.note || ''}
                            onChange={(e) =>
                              handleUpdateItem(idx, { note: e.target.value })
                            }
                            placeholder="📝 รายละเอียดเพิ่มเติม / หมายเหตุระหว่างทาง..."
                            className="w-full px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-xs font-medium text-slate-700 placeholder:text-slate-400 outline-none focus:ring-2 focus:ring-indigo-400"
                          />
                        </div>
                      </>
                    ) : (
                      <div className="space-y-1">
                        <p className="font-black text-slate-900 text-xs sm:text-sm leading-snug">
                          {item.title}
                        </p>
                        {item.location && (
                          <div className="inline-flex items-start gap-1.5 px-2.5 py-1 rounded-lg bg-indigo-50/70 border border-indigo-100 text-xs font-bold text-indigo-950">
                            <MapPin className="w-3.5 h-3.5 text-indigo-600 shrink-0 mt-0.5" />
                            <span>{item.location}</span>
                          </div>
                        )}
                        {item.note && (
                          <p className="text-[11px] text-slate-600 font-medium pl-0.5">
                            รายละเอียด: {item.note}
                          </p>
                        )}
                      </div>
                    )}
                  </td>

                  {/* Distance Km */}
                  <td className="px-2 py-3 align-top text-center">
                    {editable ? (
                      <input
                        type="number"
                        min={0}
                        max={3000}
                        value={item.distanceKm ?? 0}
                        onChange={(e) =>
                          handleUpdateItem(idx, {
                            distanceKm: Math.max(0, Number(e.target.value) || 0),
                          })
                        }
                        className="w-16 px-1.5 py-1.5 rounded-lg border border-slate-300 bg-white text-center font-bold text-slate-900 tabular-nums outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    ) : (
                      <span className="font-bold text-slate-800 tabular-nums whitespace-nowrap">
                        {item.distanceKm ? `${item.distanceKm} กม.` : '-'}
                      </span>
                    )}
                  </td>

                  {/* Travel Minutes */}
                  <td className="px-2 py-3 align-top text-center">
                    {editable ? (
                      <input
                        type="number"
                        min={0}
                        max={1440}
                        value={item.travelMinutes ?? 0}
                        onChange={(e) =>
                          handleUpdateItem(
                            idx,
                            { travelMinutes: Math.max(0, Number(e.target.value) || 0) },
                            true
                          )
                        }
                        className="w-16 px-1.5 py-1.5 rounded-lg border border-slate-300 bg-white text-center font-bold text-slate-900 tabular-nums outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    ) : (
                      <span className="font-bold text-slate-800 tabular-nums whitespace-nowrap">
                        {item.travelMinutes ? formatMinutesThai(item.travelMinutes) : '-'}
                      </span>
                    )}
                  </td>

                  {/* Stop / Extra Duration Minutes */}
                  <td className="px-2 py-3 align-top text-center">
                    {editable ? (
                      <input
                        type="number"
                        min={0}
                        max={720}
                        value={item.stopDurationMinutes ?? 0}
                        onChange={(e) =>
                          handleUpdateItem(
                            idx,
                            { stopDurationMinutes: Math.max(0, Number(e.target.value) || 0) },
                            true
                          )
                        }
                        className="w-16 px-1.5 py-1.5 rounded-lg border border-slate-300 bg-white text-center font-bold text-amber-900 tabular-nums outline-none focus:ring-2 focus:ring-amber-400"
                      />
                    ) : (
                      <span className="font-bold text-amber-800 tabular-nums whitespace-nowrap">
                        {item.stopDurationMinutes
                          ? formatMinutesThai(item.stopDurationMinutes)
                          : '-'}
                      </span>
                    )}
                  </td>

                  {/* Delete Row */}
                  {editable && (
                    <td className="px-2 py-3 align-top text-center">
                      <button
                        type="button"
                        disabled={currentDay.items.length <= 1}
                        onClick={() => handleRemoveRow(idx)}
                        className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 disabled:opacity-30 cursor-pointer"
                        title="ลบรายการนี้"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Editable Quick Toolbar + Grand Multi-Day Summary */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1">
        {editable ? (
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => handleAddRow('waypoint')}
              className="px-2.5 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-[11px] font-black inline-flex items-center gap-1 shadow-xs cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>เพิ่มสถานที่ที่จะไป / จุดแวะ</span>
            </button>
            <button
              type="button"
              onClick={() => handleAddRow('rest_stop')}
              className="px-2.5 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-[11px] font-black inline-flex items-center gap-1 shadow-xs cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>เพิ่มจุดแวะพัก</span>
            </button>
            <button
              type="button"
              onClick={() => handleAddRow('extra')}
              className="px-2.5 py-1.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-[11px] font-black inline-flex items-center gap-1 shadow-xs cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>เพิ่มเวลา / กิจกรรมระหว่างทริป</span>
            </button>
            {restStops.length > 0 && (
              <button
                type="button"
                onClick={handleSyncRestStopsToCurrentDay}
                className="px-2.5 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                title="ดึงจุดแวะพักที่เลือกด้านบนเข้ามาในตารางวันนี้"
              >
                <RouteIcon className="w-3.5 h-3.5" />
                <span>ซิงค์จุดแวะพัก ({restStops.length})</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleRecalculateCurrentDay}
              className="px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
              title="คำนวณเวลาเรียงต่ออัตโนมัติตามระยะทางและเวลาพัก"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>คำนวณเวลาอัตโนมัติ</span>
            </button>
            {activeDayIndex === 0 && (
              <button
                type="button"
                onClick={handleResetDefaultDayOne}
                className="px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-500 text-[11px] font-bold cursor-pointer"
                title="สร้างตารางเริ่มต้นจากข้อมูลใบจองและจุดแวะพักใหม่"
              >
                รีเซ็ตตารางเริ่มต้น
              </button>
            )}
          </div>
        ) : (
          <div className="text-[11px] text-slate-500 font-medium">
            * เวลาและระยะทางในตารางอาจปรับเปลี่ยนตามสภาพการจราจรจริง
          </div>
        )}

        {scheduleDays.length > 1 && (
          <div className="text-[11px] font-black text-indigo-900 bg-indigo-50 px-3 py-1.5 rounded-xl border border-indigo-200 shrink-0">
            รวมทั้งหมด {scheduleDays.length} วัน: {grandStats.km.toLocaleString()} กม. · ขับรถ{' '}
            {formatMinutesThai(grandStats.drive)} · พัก/เพิ่มเติม {formatMinutesThai(grandStats.stay)}
          </div>
        )}
      </div>
    </div>
  );
}
