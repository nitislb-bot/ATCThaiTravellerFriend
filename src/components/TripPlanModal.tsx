import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { addDoc, collection, doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { format } from 'date-fns';
import { th } from 'date-fns/locale';
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  Clock,
  Coffee,
  Loader2,
  Luggage,
  Map as MapIcon,
  MapPin,
  Navigation,
  Phone,
  Plus,
  Route as RouteIcon,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  User,
  Users,
  X,
} from 'lucide-react';
import { auth, db } from '../firebase';
import {
  DestinationBase,
  PickupPoint,
  Registration,
  TripPlanRestStop,
  TripPlanStatus,
  TripScheduleDay,
  TripScheduleItem,
} from '../types';
import {
  cn,
  handleFirestoreError,
  isQuotaError,
  isWriteQuotaExceeded,
  logAction,
  markWriteQuotaExceeded,
  OperationType,
} from '../lib/utils';
import GooglePlaceSearchInput, { SelectedGooglePlace } from './GooglePlaceSearchInput';
import TripPlanRouteMap, { ComputedTripPlanMetrics } from './TripPlanRouteMap';
import TripScheduleTable, {
  buildDefaultDayOne,
  recalculateDayTimeline,
} from './TripScheduleTable';

interface TripPlanModalProps {
  isOpen: boolean;
  onClose: () => void;
  registration: Registration | null;
  mode: 'driver' | 'admin' | 'passenger';
  actorName?: string;
  pickupPoints?: PickupPoint[];
  destinations?: DestinationBase[];
  onSaved?: (nextStatus: TripPlanStatus) => void;
}

export function getTripPlanStatusMeta(status?: TripPlanStatus) {
  switch (status) {
    case 'driver_recommended':
      return {
        label: 'คนขับเสนอแผนแล้ว • รอ Admin ตรวจสอบความพร้อมและอนุมัติ',
        shortLabel: 'รอ Admin อนุมัติแผน',
        badgeClass: 'bg-sky-100 text-sky-800 border-sky-200',
      };
    case 'admin_approved':
      return {
        label: 'Admin ตรวจสอบความพร้อมและอนุมัติแผนแล้ว (Admin Approved & Ready)',
        shortLabel: 'Admin อนุมัติพร้อมเดินทาง',
        badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-200',
      };
    case 'admin_revision_requested':
      return {
        label: 'Admin ส่งกลับให้คนขับปรับแผนให้พร้อมก่อนออกเดินทาง',
        shortLabel: 'Admin ขอปรับแผน',
        badgeClass: 'bg-rose-100 text-rose-800 border-rose-200',
      };
    case 'pending_customer_approval':
      return {
        label: 'รอ Admin ตรวจสอบความพร้อมขั้นสุดท้ายและอนุมัติ',
        shortLabel: 'รอ Admin อนุมัติแผน',
        badgeClass: 'bg-amber-100 text-amber-800 border-amber-200',
      };
    case 'customer_approved':
      return {
        label: 'แผนการเดินทางได้รับการอนุมัติพร้อมเดินทางแล้ว (Approved for Proceeding)',
        shortLabel: 'อนุมัติพร้อมเดินทาง',
        badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-200',
      };
    case 'customer_revision_requested':
      return {
        label: 'มีคำขอปรับเปลี่ยนแผน • รอ Admin ตรวจสอบและอนุมัติใหม่',
        shortLabel: 'รอปรับแผน & อนุมัติ',
        badgeClass: 'bg-rose-100 text-rose-800 border-rose-200',
      };
    default:
      return {
        label: 'ยังไม่ได้เสนอแผนการเดินทาง',
        shortLabel: 'รอแนะนำแผนเดินทาง',
        badgeClass: 'bg-slate-100 text-slate-600 border-slate-200',
      };
  }
}

const QUICK_REST_STOP_PRESETS = [
  { name: 'ปั๊ม ปตท. / Café Amazon ระหว่างทาง', durationMinutes: 15, note: 'แวะเติมน้ำมัน & เข้าห้องน้ำ / เครื่องดื่ม' },
  { name: 'จุดพักรถมอเตอร์เวย์ / Rest Area', durationMinutes: 20, note: 'พักตรวจเช็กความพร้อมรถและพักผู้โดยสาร' },
  { name: 'ร้านอาหาร / จุดแวะพักรับประทานอาหาร', durationMinutes: 45, note: 'แวะพักรับประทานอาหารระหว่างเดินทาง' },
];

export default function TripPlanModal({
  isOpen,
  onClose,
  registration,
  mode,
  actorName,
  pickupPoints = [],
  destinations = [],
  onSaved,
}: TripPlanModalProps) {
  const [recommendedRoute, setRecommendedRoute] = useState('');
  const [recommendedTime, setRecommendedTime] = useState('');
  const [restStops, setRestStops] = useState<TripPlanRestStop[]>([]);
  const [scheduleDays, setScheduleDays] = useState<TripScheduleDay[]>([]);
  const [hasCustomizedSchedule, setHasCustomizedSchedule] = useState(false);
  const [driverNotes, setDriverNotes] = useState('');
  const [adminNotes, setAdminNotes] = useState('');
  const [computedMetrics, setComputedMetrics] = useState<ComputedTripPlanMetrics | null>(null);

  // Admin Readiness Verification Checklist before approving trip plan
  const [checkRouteReady, setCheckRouteReady] = useState(false);
  const [checkFleetDriverReady, setCheckFleetDriverReady] = useState(false);
  const [checkPassengerReady, setCheckPassengerReady] = useState(false);

  // Add rest stop controls
  const [searchedRestPlace, setSearchedRestPlace] = useState<SelectedGooglePlace | null>(null);
  const [manualStopName, setManualStopName] = useState('');
  const [manualStopDuration, setManualStopDuration] = useState('15');
  const [manualStopNote, setManualStopNote] = useState('');

  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen || !registration) return;
    setErrorMsg(null);
    setSuccessMsg(null);
    setRecommendedRoute(
      registration.planRecommendedRoute ||
        `${registration.pickupPoint || 'จุดรับ'} → ${registration.destination || 'ปลายทาง'}`
    );
    setRecommendedTime(
      registration.planRecommendedTime ||
        (registration.pickupTime ? `ออกเดินทาง ${registration.pickupTime} น.` : '')
    );
    const initialStops = registration.planRestStops ? [...registration.planRestStops] : [];
    setRestStops(initialStops);
    if (registration.planScheduleDays && registration.planScheduleDays.length > 0) {
      setScheduleDays(
        registration.planScheduleDays.map((d, idx) => ({
          ...d,
          dayNumber: d.dayNumber || idx + 1,
          items: Array.isArray(d.items) ? d.items.map((it) => ({ ...it })) : [],
        }))
      );
      setHasCustomizedSchedule(true);
    } else {
      setScheduleDays([buildDefaultDayOne(registration, initialStops, null)]);
      setHasCustomizedSchedule(false);
    }
    setDriverNotes(registration.planDriverNotes || '');
    setAdminNotes(registration.planAdminNotes || '');
    const alreadyApproved =
      registration.planStatus === 'admin_approved' || registration.planStatus === 'customer_approved';
    setCheckRouteReady(alreadyApproved);
    setCheckFleetDriverReady(alreadyApproved);
    setCheckPassengerReady(alreadyApproved);
    setSearchedRestPlace(null);
    setManualStopName('');
    setManualStopDuration('15');
    setManualStopNote('');
    setComputedMetrics(null);
  }, [isOpen, registration]);

  useEffect(() => {
    if (!isOpen || !registration || !computedMetrics || hasCustomizedSchedule) return;
    setScheduleDays([buildDefaultDayOne(registration, restStops, computedMetrics)]);
  }, [computedMetrics, isOpen, registration, hasCustomizedSchedule]);

  if (!isOpen || !registration) return null;

  const canEditRouteAndStops = mode === 'driver' || mode === 'admin';
  const statusMeta = getTripPlanStatusMeta(registration.planStatus);

  const appendRestStopToSchedule = (stop: TripPlanRestStop, stopNumber: number) => {
    setScheduleDays((prev) => {
      if (prev.length === 0) return prev;
      const firstDay = prev[0];
      const newRow: TripScheduleItem = {
        id: `rest-${Date.now().toString(36)}-${stopNumber}`,
        type: 'rest_stop',
        time: '09:00',
        title: `จุดแวะพักที่ ${stopNumber}: ${stop.name}`,
        location: stop.address || stop.name,
        distanceKm: stop.distanceKm ?? 45,
        travelMinutes: stop.travelMinutes ?? 40,
        stopDurationMinutes: stop.durationMinutes ?? 15,
        note: stop.note || 'แวะพักระหว่างเดินทาง',
      };
      const destIdx = firstDay.items.findIndex((it) => it.type === 'destination');
      const nextItems = [...firstDay.items];
      if (destIdx >= 0) {
        nextItems.splice(destIdx, 0, newRow);
      } else {
        nextItems.push(newRow);
      }
      const updatedFirstDay = recalculateDayTimeline({ ...firstDay, items: nextItems });
      return [updatedFirstDay, ...prev.slice(1)];
    });
  };

  const handleAddPlaceRestStop = (place: SelectedGooglePlace | null) => {
    setSearchedRestPlace(place);
    if (!place) return;
    if (restStops.length >= 10) return;
    const newStop: TripPlanRestStop = {
      name: place.name,
      address: place.address,
      placeId: place.placeId,
      lat: place.lat,
      lng: place.lng,
      durationMinutes: Number(manualStopDuration) || 15,
      note: manualStopNote.trim() || 'จุดแวะพักระหว่างเดินทาง',
    };
    const nextIdx = restStops.length + 1;
    setRestStops((prev) => [...prev, newStop]);
    appendRestStopToSchedule(newStop, nextIdx);
    setSearchedRestPlace(null);
    setManualStopNote('');
  };

  const handleAddManualRestStop = () => {
    const trimmed = manualStopName.trim();
    if (!trimmed) {
      setErrorMsg('กรุณาระบุชื่อจุดแวะพักก่อนกดเพิ่ม');
      return;
    }
    if (restStops.length >= 10) {
      setErrorMsg('เพิ่มจุดแวะพักได้สูงสุด 10 จุด');
      return;
    }
    setErrorMsg(null);
    const newStop: TripPlanRestStop = {
      name: trimmed,
      durationMinutes: Math.max(5, Math.min(180, Number(manualStopDuration) || 15)),
      note: manualStopNote.trim() || undefined,
    };
    const nextIdx = restStops.length + 1;
    setRestStops((prev) => [...prev, newStop]);
    appendRestStopToSchedule(newStop, nextIdx);
    setManualStopName('');
    setManualStopNote('');
  };

  const handleAddPresetStop = (preset: { name: string; durationMinutes: number; note: string }) => {
    if (restStops.length >= 10) return;
    const newStop: TripPlanRestStop = { ...preset };
    const nextIdx = restStops.length + 1;
    setRestStops((prev) => [...prev, newStop]);
    appendRestStopToSchedule(newStop, nextIdx);
  };

  const handleRemoveRestStop = (idx: number) => {
    setRestStops((prev) => prev.filter((_, i) => i !== idx));
  };

  const sanitizeRestStops = (items: TripPlanRestStop[]): TripPlanRestStop[] =>
    items.slice(0, 10).map((item) => {
      const cleaned: TripPlanRestStop = {
        name: String(item.name || '').trim().slice(0, 150),
      };
      if (item.address) cleaned.address = item.address.trim().slice(0, 250);
      if (item.placeId) cleaned.placeId = item.placeId.trim().slice(0, 150);
      if (typeof item.lat === 'number' && Number.isFinite(item.lat)) cleaned.lat = item.lat;
      if (typeof item.lng === 'number' && Number.isFinite(item.lng)) cleaned.lng = item.lng;
      if (typeof item.distanceKm === 'number' && Number.isFinite(item.distanceKm)) {
        cleaned.distanceKm = Math.max(0, Math.min(3000, Math.round(item.distanceKm)));
      }
      if (typeof item.travelMinutes === 'number' && Number.isFinite(item.travelMinutes)) {
        cleaned.travelMinutes = Math.max(0, Math.min(1440, Math.round(item.travelMinutes)));
      }
      if (typeof item.durationMinutes === 'number' && Number.isFinite(item.durationMinutes)) {
        cleaned.durationMinutes = Math.max(1, Math.min(240, Math.round(item.durationMinutes)));
      }
      if (item.note) cleaned.note = item.note.trim().slice(0, 200);
      return cleaned;
    });

  const sanitizeScheduleDays = (days: TripScheduleDay[]): TripScheduleDay[] =>
    days.slice(0, 14).map((day, dIdx) => ({
      dayNumber: dIdx + 1,
      ...(day.date ? { date: String(day.date).trim().slice(0, 20) } : {}),
      title: String(day.title || `วันที่ ${dIdx + 1}`).trim().slice(0, 180),
      standbyLeadMinutes: Math.max(
        0,
        Math.min(180, Math.round(Number(day.standbyLeadMinutes ?? 30)))
      ),
      items: (day.items || []).slice(0, 30).map((it, iIdx) => {
        const cleaned: TripScheduleItem = {
          id: String(it.id || `row-${dIdx + 1}-${iIdx + 1}`).slice(0, 60),
          type: it.type || 'extra',
          time: String(it.time || '08:00').trim().slice(0, 20),
          title: String(it.title || 'รายการเดินทาง').trim().slice(0, 180),
        };
        if (it.location && it.location.trim()) {
          cleaned.location = it.location.trim().slice(0, 200);
        }
        if (typeof it.distanceKm === 'number' && Number.isFinite(it.distanceKm)) {
          cleaned.distanceKm = Math.max(0, Math.min(3000, Math.round(it.distanceKm)));
        }
        if (typeof it.travelMinutes === 'number' && Number.isFinite(it.travelMinutes)) {
          cleaned.travelMinutes = Math.max(0, Math.min(1440, Math.round(it.travelMinutes)));
        }
        if (typeof it.stopDurationMinutes === 'number' && Number.isFinite(it.stopDurationMinutes)) {
          cleaned.stopDurationMinutes = Math.max(
            0,
            Math.min(720, Math.round(it.stopDurationMinutes))
          );
        }
        if (it.note && it.note.trim()) {
          cleaned.note = it.note.trim().slice(0, 240);
        }
        return cleaned;
      }),
    }));

  const handleDriverSubmit = async () => {
    if (!registration.id) return;
    if (isWriteQuotaExceeded()) {
      setErrorMsg('โควต้าการเขียนข้อมูลของระบบเต็มชั่วคราว กรุณาลองใหม่ภายหลัง');
      return;
    }
    if (!recommendedRoute.trim()) {
      setErrorMsg('กรุณาระบุเส้นทางการเดินทางที่แนะนำ');
      return;
    }
    if (!recommendedTime.trim()) {
      setErrorMsg('กรุณาระบุช่วงเวลาที่เหมาะสมในการเดินทาง');
      return;
    }

    setIsSaving(true);
    setErrorMsg(null);
    try {
      const distText =
        computedMetrics?.distanceText || registration.planEstimatedDistanceText || '-';
      const durText =
        computedMetrics?.durationText || registration.planEstimatedDurationText || '-';
      const submitter =
        actorName ||
        registration.driverName ||
        auth.currentUser?.displayName ||
        auth.currentUser?.email ||
        'Driver';

      await updateDoc(doc(db, 'registrations', registration.id), {
        planStatus: 'driver_recommended',
        planRecommendedRoute: recommendedRoute.trim().slice(0, 500),
        planRecommendedTime: recommendedTime.trim().slice(0, 200),
        planRestStops: sanitizeRestStops(restStops),
        planScheduleDays: sanitizeScheduleDays(scheduleDays),
        planDriverNotes: driverNotes.trim().slice(0, 800),
        planEstimatedDistanceText: distText.slice(0, 100),
        planEstimatedDurationText: durText.slice(0, 100),
        planSubmittedBy: submitter.slice(0, 120),
        planSubmittedAt: serverTimestamp(),
        planDriverAcknowledged: false,
        planDriverAcknowledgedAt: null,
        planDriverAcknowledgedBy: null,
        updatedAt: serverTimestamp(),
      });

      logAction(
        'Driver Recommended Trip Plan',
        `registrations/${registration.id}`,
        `Driver ${submitter} submitted trip plan (${recommendedRoute.trim()}) with ${restStops.length} rest stops for ${registration.fullName}`
      );
      setSuccessMsg('ส่งแผนการเดินทางให้ Admin ตรวจสอบความพร้อมและอนุมัติเรียบร้อยแล้ว');
      onSaved?.('driver_recommended');
    } catch (err: any) {
      if (isQuotaError(err)) {
        markWriteQuotaExceeded(err);
        setErrorMsg('โควต้าการเขียนข้อมูลเต็มแล้ว');
      } else {
        console.error('Driver trip plan submit error:', err);
        setErrorMsg('ไม่สามารถบันทึกแผนการเดินทางได้ กรุณาลองใหม่อีกครั้ง');
      }
    } finally {
      setIsSaving(false);
    }
  };

  const handleDriverAcknowledgePlan = async () => {
    if (!registration.id) return;
    if (isWriteQuotaExceeded()) {
      setErrorMsg('โควต้าการเขียนข้อมูลของระบบเต็มชั่วคราว กรุณาลองใหม่ภายหลัง');
      return;
    }

    setIsSaving(true);
    setErrorMsg(null);
    try {
      const driverActor =
        actorName ||
        registration.driverName ||
        auth.currentUser?.displayName ||
        auth.currentUser?.email ||
        'Driver';

      await updateDoc(doc(db, 'registrations', registration.id), {
        planDriverAcknowledged: true,
        planDriverAcknowledgedAt: serverTimestamp(),
        planDriverAcknowledgedBy: driverActor.slice(0, 120),
        updatedAt: serverTimestamp(),
      });

      logAction(
        'Driver Acknowledged Trip Plan',
        `registrations/${registration.id}`,
        `Driver ${driverActor} acknowledged admin-approved trip plan for ${registration.fullName}`
      );
      setSuccessMsg('ยืนยันรับทราบแผนการเดินทางที่ Admin อนุมัติเรียบร้อยแล้ว');
      onSaved?.(registration.planStatus || 'admin_approved');
    } catch (err: any) {
      if (isQuotaError(err)) {
        markWriteQuotaExceeded(err);
        setErrorMsg('โควต้าการเขียนข้อมูลเต็มแล้ว');
      } else {
        handleFirestoreError(err, OperationType.UPDATE, `registrations/${registration.id}`);
      }
    } finally {
      setIsSaving(false);
    }
  };

  const handleAdminApproveOrRevise = async (decision: 'admin_approved' | 'admin_revision_requested') => {
    if (!registration.id) return;
    if (isWriteQuotaExceeded()) {
      setErrorMsg('โควต้าการเขียนข้อมูลของระบบเต็มชั่วคราว');
      return;
    }
    if (!recommendedRoute.trim() || !recommendedTime.trim()) {
      setErrorMsg('กรุณาระบุเส้นทางและช่วงเวลาที่เหมาะสมให้ครบถ้วน');
      return;
    }
    if (decision === 'admin_approved' && (!checkRouteReady || !checkFleetDriverReady || !checkPassengerReady)) {
      setErrorMsg('กรุณาติ๊กตรวจสอบความพร้อมครบทั้ง 3 รายการก่อนกดอนุมัติแผนการเดินทาง');
      return;
    }
    if (decision === 'admin_revision_requested' && !adminNotes.trim()) {
      setErrorMsg('กรุณาระบุหมายเหตุจาก Admin เพื่อแจ้งคนขับว่าต้องปรับแก้ไขจุดใด');
      return;
    }

    setIsSaving(true);
    setErrorMsg(null);
    try {
      const distText =
        computedMetrics?.distanceText || registration.planEstimatedDistanceText || '-';
      const durText =
        computedMetrics?.durationText || registration.planEstimatedDurationText || '-';
      const approver =
        actorName || auth.currentUser?.displayName || auth.currentUser?.email || 'Admin';
      const cleanedStops = sanitizeRestStops(restStops);
      const cleanedScheduleDays = sanitizeScheduleDays(scheduleDays);
      const firstStandbyTime =
        cleanedScheduleDays[0]?.items?.find((it) => it.type === 'standby')?.time || '';
      const stopsText =
        cleanedStops.length > 0
          ? cleanedStops
              .map(
                (s, i) =>
                  `${i + 1}. ${s.name}${s.durationMinutes ? ` (${s.durationMinutes} นาที)` : ''}`
              )
              .join(', ')
          : 'เดินทางตรง (ไม่มีจุดแวะพักเพิ่มเติม)';

      const adminNoteTrimmed = adminNotes.trim().slice(0, 500);
      const scheduleBadgeText =
        cleanedScheduleDays.length > 0
          ? ` | ตารางงาน ${cleanedScheduleDays.length} วัน${firstStandbyTime ? ` (Standby ${firstStandbyTime} น.)` : ''}`
          : '';
      const summaryChatText =
        decision === 'admin_approved'
          ? `Admin ตรวจสอบความพร้อมและอนุมัติแผนการเดินทางแล้ว (Ready for Proceeding): เส้นทาง "${recommendedRoute.trim()}" | ช่วงเวลา: ${recommendedTime.trim()}${scheduleBadgeText} | จุดแวะพัก: ${stopsText}${adminNoteTrimmed ? ` | หมายเหตุ Admin: ${adminNoteTrimmed}` : ''}`
          : `Admin ขอให้ปรับแผนการเดินทางให้พร้อมก่อนออกเดินทาง: ${adminNoteTrimmed}`;

      await updateDoc(doc(db, 'registrations', registration.id), {
        planStatus: decision,
        planRecommendedRoute: recommendedRoute.trim().slice(0, 500),
        planRecommendedTime: recommendedTime.trim().slice(0, 200),
        planRestStops: cleanedStops,
        planScheduleDays: cleanedScheduleDays,
        planDriverNotes: driverNotes.trim().slice(0, 800),
        planAdminNotes: adminNoteTrimmed,
        planEstimatedDistanceText: distText.slice(0, 100),
        planEstimatedDurationText: durText.slice(0, 100),
        planSentToCustomerBy: approver.slice(0, 120),
        planSentToCustomerAt: serverTimestamp(),
        planDriverAcknowledged: false,
        planDriverAcknowledgedAt: null,
        planDriverAcknowledgedBy: null,
        ...(decision === 'admin_approved'
          ? {
              lastChatMessage: `[Admin อนุมัติแผน] ${summaryChatText}`.slice(0, 280),
              lastChatAt: serverTimestamp(),
            }
          : {}),
        updatedAt: serverTimestamp(),
      });

      if (auth.currentUser && decision === 'admin_approved' && registration.uid) {
        try {
          await addDoc(collection(db, 'registrations', registration.id, 'messages'), {
            registrationId: registration.id,
            registrationUid: registration.uid,
            senderUid: auth.currentUser.uid,
            senderName: approver.slice(0, 100),
            senderEmail: auth.currentUser.email || null,
            senderRole: 'admin',
            text: summaryChatText.slice(0, 950),
            messageType: 'plan_approval',
            createdAt: serverTimestamp(),
          });
        } catch (msgErr) {
          console.warn('Plan approval chat log insert warning:', msgErr);
        }
      }

      logAction(
        decision === 'admin_approved' ? 'Admin Approved Trip Plan' : 'Admin Requested Trip Plan Revision',
        `registrations/${registration.id}`,
        `Admin ${approver} ${decision === 'admin_approved' ? 'verified readiness and approved' : 'requested revision for'} trip plan (${registration.fullName})`
      );
      setSuccessMsg(
        decision === 'admin_approved'
          ? 'ตรวจสอบความพร้อมและอนุมัติแผนการเดินทางเรียบร้อยแล้ว (ส่งแจ้งเตือนไปยังหน้าคนขับรถเพื่อให้กดรับทราบข้อมูล และแจ้งผู้โดยสารอัตโนมัติ)'
          : 'ส่งคำขอปรับแก้แผนและแจ้งเตือนไปยังพนักงานขับรถเรียบร้อยแล้ว'
      );
      onSaved?.(decision);
    } catch (err: any) {
      if (isQuotaError(err)) {
        markWriteQuotaExceeded(err);
        setErrorMsg('โควต้าการเขียนข้อมูลเต็มแล้ว');
      } else {
        handleFirestoreError(err, OperationType.UPDATE, `registrations/${registration.id}`);
      }
    } finally {
      setIsSaving(false);
    }
  };

  let travelDateLabel = registration.travelDate || '-';
  try {
    const d = registration.travelDate ? new Date(registration.travelDate) : null;
    if (d && !Number.isNaN(d.getTime())) {
      travelDateLabel = format(d, 'EEEE d MMM yyyy HH:mm', { locale: th });
    }
  } catch {
    // keep raw string
  }

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-[9998] flex items-center justify-center p-2 sm:p-4 bg-slate-900/70 backdrop-blur-sm">
        <motion.div
          initial={{ opacity: 0, scale: 0.96, y: 16 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.96, y: 16 }}
          className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-6xl max-h-[94dvh] flex flex-col overflow-hidden"
        >
          {/* Modal Header */}
          <div className="px-5 py-4 bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 text-white flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-2xl bg-indigo-500/30 border border-indigo-400/40 flex items-center justify-center shrink-0">
                <MapIcon className="w-5 h-5 text-indigo-200" />
              </div>
              <div className="min-w-0">
                <h3 className="text-sm sm:text-base font-black truncate">
                  {mode === 'driver'
                    ? 'แผนที่ & แนะนำแผนการเดินทาง (ส่งให้ Admin ตรวจสอบและอนุมัติ)'
                    : mode === 'admin'
                    ? 'ตรวจสอบความพร้อม & อนุมัติแผนการเดินทาง (Admin Approval)'
                    : 'แผนการเดินทางและจุดแวะพัก (ตรวจสอบความพร้อมโดย Admin)'}
                </h3>
                <p className="text-[11px] text-indigo-200 truncate">
                  {registration.fullName} • {registration.pickupPoint} → {registration.destination}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl hover:bg-white/10 text-slate-300 hover:text-white transition-colors shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Scrollable Body */}
          <div className="p-4 sm:p-6 overflow-y-auto flex-1 space-y-5 text-left">
            {/* Status & Trip Summary Row */}
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
              <span
                className={cn(
                  'inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-black border',
                  statusMeta.badgeClass
                )}
              >
                <Sparkles className="w-3.5 h-3.5" />
                {statusMeta.label}
              </span>
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 font-bold">
                <span className="inline-flex items-center gap-1 bg-slate-100 px-2.5 py-1 rounded-lg">
                  <Calendar className="w-3.5 h-3.5 text-indigo-600" /> {travelDateLabel}
                </span>
                <span className="inline-flex items-center gap-1 bg-indigo-50 text-indigo-700 px-2.5 py-1 rounded-lg">
                  <Users className="w-3.5 h-3.5" /> {registration.passengerCount ?? 1} คน
                </span>
                <span className="inline-flex items-center gap-1 bg-amber-50 text-amber-800 px-2.5 py-1 rounded-lg">
                  <Luggage className="w-3.5 h-3.5" /> {registration.baggageCount ?? 0} ใบ
                </span>
              </div>
            </div>

            {/* Interactive Google Maps Route Preview */}
            <TripPlanRouteMap
              registration={registration}
              pickupPoints={pickupPoints}
              destinations={destinations}
              restStops={restStops}
              onRouteComputed={(m) => setComputedMetrics(m)}
            />

            {/* Passenger & Route Details Card */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-1.5">
                <p className="text-[10px] font-black text-slate-400 uppercase tracking-wider">
                  ข้อมูลผู้โดยสาร & จุดรับ (Pickup)
                </p>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-black text-slate-900 flex items-center gap-1.5">
                    <User className="w-3.5 h-3.5 text-indigo-600" /> {registration.fullName}
                  </span>
                  <a
                    href={`tel:${registration.phoneNumber}`}
                    className="font-bold text-indigo-600 hover:underline flex items-center gap-1"
                  >
                    <Phone className="w-3 h-3" /> {registration.phoneNumber}
                  </a>
                </div>
                <p className="font-bold text-slate-800 flex items-start gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                  <span>{registration.pickupPoint}</span>
                </p>
                {registration.pickupAddress && (
                  <p className="text-slate-500 pl-5">{registration.pickupAddress}</p>
                )}
                {registration.pickupTime && (
                  <p className="text-indigo-700 font-bold pl-5">
                    เวลานัดรับ: {registration.pickupTime} น.
                  </p>
                )}
              </div>

              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-1.5">
                <p className="text-[10px] font-black text-slate-400 uppercase tracking-wider">
                  ปลายทาง & ข้อมูลเพิ่มเติม (Destination)
                </p>
                <p className="font-bold text-slate-900 flex items-start gap-1.5">
                  <Navigation className="w-3.5 h-3.5 text-rose-600 shrink-0 mt-0.5" />
                  <span>{registration.destination}</span>
                </p>
                {registration.destinationAddress && (
                  <p className="text-slate-500 pl-5">{registration.destinationAddress}</p>
                )}
                {registration.additionalDropPoints && registration.additionalDropPoints.length > 0 && (
                  <div className="pl-5 space-y-1 pt-1">
                    {registration.additionalDropPoints.map((dp, i) => (
                      <p key={i} className="text-[11px] font-bold text-amber-900 bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
                        จุดส่งที่ {i + 2}: {dp.name}
                      </p>
                    ))}
                  </div>
                )}
                {registration.passengerLocationNotes && (
                  <p className="text-amber-800 font-medium pl-5">
                    หมายเหตุผู้โดยสาร: {registration.passengerLocationNotes}
                  </p>
                )}
              </div>
            </div>

            {/* Alerts */}
            {errorMsg && (
              <div className="p-3.5 rounded-2xl bg-red-50 border border-red-200 text-red-700 text-xs font-bold flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}
            {successMsg && (
              <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
                <span>{successMsg}</span>
              </div>
            )}

            {/* Plan Form / Viewer */}
            <div className="p-4 sm:p-5 rounded-3xl bg-indigo-50/40 border border-indigo-200 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-xs sm:text-sm font-black text-indigo-950 flex items-center gap-2">
                  <RouteIcon className="w-4 h-4 text-indigo-600" />
                  {canEditRouteAndStops
                    ? 'ข้อเสนอแนะเส้นทาง ช่วงเวลาที่เหมาะสม และจุดแวะพัก'
                    : 'รายละเอียดแผนการเดินทางที่แนะนำเพื่อขออนุมัติ'}
                </h4>
                {(computedMetrics || registration.planEstimatedDistanceText) && (
                  <span className="text-[11px] font-black text-indigo-700 bg-white px-2.5 py-1 rounded-xl border border-indigo-200">
                    ระยะทาง {computedMetrics?.distanceText || registration.planEstimatedDistanceText} •{' '}
                    เวลาขับรถ {computedMetrics?.durationText || registration.planEstimatedDurationText}
                  </span>
                )}
              </div>

              {canEditRouteAndStops ? (
                <div className="space-y-4">
                  {/* Driver-side Admin Approval / Revision Banner */}
                  {mode === 'driver' && (registration.planStatus === 'admin_approved' || registration.planStatus === 'customer_approved') && (
                    <div className={cn(
                      "p-3.5 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3",
                      registration.planDriverAcknowledged
                        ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                        : "bg-amber-50 border-amber-300 text-amber-950"
                    )}>
                      <div className="space-y-1 text-xs">
                        <p className="font-black flex items-center gap-1.5">
                          <ShieldCheck className="w-4 h-4 shrink-0" />
                          {registration.planDriverAcknowledged
                            ? 'คุณได้กดรับทราบแผนการเดินทางที่ Admin อนุมัติแล้ว'
                            : 'Admin อนุมัติแผนการเดินทางแล้ว — โปรดตรวจสอบรายละเอียดและกดรับทราบข้อมูล'}
                        </p>
                        {registration.planSentToCustomerBy && (
                          <p className="text-[11px] opacity-85">
                            ผู้อนุมัติ: {registration.planSentToCustomerBy}
                            {registration.planDriverAcknowledged && registration.planDriverAcknowledgedBy
                              ? ` · รับทราบโดย: ${registration.planDriverAcknowledgedBy}`
                              : ''}
                          </p>
                        )}
                        {registration.planAdminNotes && (
                          <p className="text-[11px] font-bold bg-white/70 px-2.5 py-1.5 rounded-xl border border-current/15">
                            หมายเหตุจาก Admin: {registration.planAdminNotes}
                          </p>
                        )}
                      </div>
                      {!registration.planDriverAcknowledged && (
                        <button
                          type="button"
                          onClick={handleDriverAcknowledgePlan}
                          disabled={isSaving}
                          className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black flex items-center justify-center gap-1.5 shadow-sm shrink-0 transition-all disabled:opacity-50"
                        >
                          {isSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                          รับทราบแผนที่อนุมัติ
                        </button>
                      )}
                    </div>
                  )}

                  {mode === 'driver' && registration.planStatus === 'admin_revision_requested' && (
                    <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-900 text-xs space-y-1">
                      <p className="font-black flex items-center gap-1.5">
                        <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
                        Admin ขอให้ปรับแก้แผนการเดินทางก่อนอนุมัติ
                      </p>
                      {registration.planAdminNotes && (
                        <p className="text-[11px] font-bold">คำแนะนำจาก Admin: {registration.planAdminNotes}</p>
                      )}
                    </div>
                  )}

                  {/* Recommended Route */}
                  <div className="space-y-1.5">
                    <label className="text-xs font-black text-slate-700">
                      1. เส้นทางที่แนะนำ (Recommended Route / Corridor) *
                    </label>
                    <input
                      type="text"
                      value={recommendedRoute}
                      onChange={(e) => setRecommendedRoute(e.target.value)}
                      placeholder="เช่น ทางหลวงหมายเลข 4 (เพชรเกษม) -> เลี่ยงเมืองหาดใหญ่ หลีกเลี่ยงจุดซ่อมถนน"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-slate-200 text-xs sm:text-sm font-semibold focus:ring-2 focus:ring-indigo-500 outline-none"
                    />
                  </div>

                  {/* Suitable Time Window */}
                  <div className="space-y-1.5">
                    <label className="text-xs font-black text-slate-700">
                      2. ช่วงเวลาเดินทางที่เหมาะสม (Suitable Travel Time Window) *
                    </label>
                    <input
                      type="text"
                      value={recommendedTime}
                      onChange={(e) => setRecommendedTime(e.target.value)}
                      placeholder="เช่น ออกเดินทาง 07:30 - 08:00 น. ถึงปลายทางประมาณ 10:15 น. (จราจรคล่องตัว)"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-slate-200 text-xs sm:text-sm font-semibold focus:ring-2 focus:ring-indigo-500 outline-none"
                    />
                    <div className="flex flex-wrap gap-1.5 pt-0.5">
                      {[
                        'ออกเดินทางตามเวลาที่นัด (ตรงเวลา)',
                        'ออกล่วงหน้า 15-20 นาที เพื่อเผื่อการจราจร',
                        'ออกเดินทางช่วงเช้า 07:00-08:00 น. (รถโล่ง)',
                      ].map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setRecommendedTime(preset)}
                          className="px-2.5 py-1 rounded-lg bg-white hover:bg-indigo-100 text-[11px] font-bold text-indigo-700 border border-indigo-200 transition-colors"
                        >
                          + {preset}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Rest Stops Section */}
                  <div className="space-y-2.5 p-3.5 bg-white rounded-2xl border border-slate-200">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-xs font-black text-slate-800 flex items-center gap-1.5">
                        <Coffee className="w-4 h-4 text-amber-600" />
                        3. จุดแวะพักระหว่างทาง (Rest & Stop Points)
                      </label>
                      <span className="text-[11px] font-bold text-slate-400">
                        {restStops.length}/10 จุด
                      </span>
                    </div>

                    {/* Google Maps Places Search for real rest stops */}
                    <GooglePlaceSearchInput
                      label="ค้นหาจุดแวะพักจาก Google Maps (ปั๊มน้ำมัน / จุดพักรถ / ร้านอาหาร)"
                      icon="destination"
                      badgeText="Google Places"
                      placeholder="พิมพ์ชื่อปั๊ม จุดพักรถ หรือสถานที่แวะพัก..."
                      selectedPlace={searchedRestPlace}
                      onSelect={handleAddPlaceRestStop}
                    />

                    {/* Quick manual / preset stop add */}
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 pt-1">
                      <input
                        type="text"
                        value={manualStopName}
                        onChange={(e) => setManualStopName(e.target.value)}
                        placeholder="หรือพิมพ์ชื่อจุดแวะพักเอง..."
                        className="sm:col-span-5 px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold outline-none focus:ring-2 focus:ring-amber-400"
                      />
                      <div className="sm:col-span-2 flex items-center gap-1">
                        <input
                          type="number"
                          min={5}
                          max={180}
                          value={manualStopDuration}
                          onChange={(e) => setManualStopDuration(e.target.value)}
                          className="w-full px-2.5 py-2 rounded-xl border border-slate-200 text-xs font-bold text-center outline-none"
                        />
                        <span className="text-[11px] font-bold text-slate-500 shrink-0">นาที</span>
                      </div>
                      <input
                        type="text"
                        value={manualStopNote}
                        onChange={(e) => setManualStopNote(e.target.value)}
                        placeholder="หมายเหตุ (เช่น เติมน้ำมัน/ห้องน้ำ)"
                        className="sm:col-span-3 px-3 py-2 rounded-xl border border-slate-200 text-xs outline-none focus:ring-2 focus:ring-amber-400"
                      />
                      <button
                        type="button"
                        onClick={handleAddManualRestStop}
                        className="sm:col-span-2 px-3 py-2 bg-amber-500 hover:bg-amber-600 text-white rounded-xl text-xs font-black flex items-center justify-center gap-1 shadow-sm"
                      >
                        <Plus className="w-3.5 h-3.5" /> เพิ่มจุดพัก
                      </button>
                    </div>

                    {/* Quick presets */}
                    <div className="flex flex-wrap gap-1.5">
                      {QUICK_REST_STOP_PRESETS.map((preset) => (
                        <button
                          key={preset.name}
                          type="button"
                          onClick={() => handleAddPresetStop(preset)}
                          className="px-2.5 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 text-[11px] font-bold transition-colors"
                        >
                          + {preset.name} ({preset.durationMinutes} นาที)
                        </button>
                      ))}
                    </div>

                    {/* Rest Stops List */}
                    {restStops.length > 0 ? (
                      <div className="space-y-2 pt-2">
                        {restStops.map((stop, idx) => (
                          <div
                            key={`${stop.name}-${idx}`}
                            className="p-2.5 rounded-xl bg-amber-50/70 border border-amber-200 flex items-center justify-between gap-2 text-xs"
                          >
                            <div className="min-w-0">
                              <p className="font-black text-amber-950 truncate">
                                จุดพักที่ {idx + 1}: {stop.name}
                                {stop.durationMinutes ? ` • พัก ~${stop.durationMinutes} นาที` : ''}
                              </p>
                              {(stop.note || stop.address) && (
                                <p className="text-[11px] text-amber-800 truncate">
                                  {stop.note || stop.address}
                                </p>
                              )}
                            </div>
                            <button
                              type="button"
                              onClick={() => handleRemoveRestStop(idx)}
                              className="p-1.5 text-red-500 hover:bg-red-100 rounded-lg shrink-0"
                              title="ลบจุดแวะพัก"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-[11px] text-slate-400 italic pt-1">
                        ยังไม่มีจุดแวะพัก (หากเดินทางระยะใกล้หรือต้องการวิ่งตรง สามารถส่งแผนได้ทันที)
                      </p>
                    )}
                  </div>

                  {/* Multi-Day Trip Schedule Table (Driver & Admin editable) */}
                  <TripScheduleTable
                    registration={registration}
                    scheduleDays={scheduleDays}
                    onChange={(nextDays) => {
                      setHasCustomizedSchedule(true);
                      setScheduleDays(nextDays);
                    }}
                    restStops={restStops}
                    computedMetrics={computedMetrics}
                    editable={true}
                  />

                  {/* Driver Notes */}
                  <div className="space-y-1.5">
                    <label className="text-xs font-black text-slate-700">
                      4. ข้อแนะนำเพิ่มเติมจากคนขับถึง Admin / ลูกค้า
                    </label>
                    <textarea
                      rows={2}
                      value={driverNotes}
                      onChange={(e) => setDriverNotes(e.target.value)}
                      placeholder="เช่น สภาพการจราจร, จุดนัดขึ้นรถที่สะดวก, ความพร้อมของรถและผู้โดยสาร..."
                      className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-slate-200 text-xs font-medium focus:ring-2 focus:ring-indigo-500 outline-none resize-none"
                    />
                  </div>

                  {mode === 'admin' && (
                    <>
                      <div className="space-y-1.5">
                        <label className="text-xs font-black text-indigo-800 flex items-center gap-1.5">
                          <ShieldCheck className="w-4 h-4 text-indigo-600" />
                          หมายเหตุการตรวจสอบจาก Admin (แจ้งผู้โดยสาร / คนขับ)
                        </label>
                        <textarea
                          rows={2}
                          value={adminNotes}
                          onChange={(e) => setAdminNotes(e.target.value)}
                          placeholder="ระบุผลการตรวจสอบความพร้อม หรือสิ่งที่ให้คนขับปรับแก้ไขก่อนอนุมัติ..."
                          className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-indigo-200 text-xs font-medium focus:ring-2 focus:ring-indigo-500 outline-none resize-none"
                        />
                      </div>

                      {/* Admin Pre-Approval Readiness Checklist */}
                      <div className="p-4 rounded-2xl bg-white border-2 border-indigo-200 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <p className="text-xs font-black text-indigo-950 flex items-center gap-1.5">
                              <ShieldCheck className="w-4 h-4 text-emerald-600" />
                              รายการตรวจสอบความพร้อมโดย Admin ก่อนอนุมัติ (Readiness Checklist)
                            </p>
                            <p className="text-[11px] text-slate-500">
                              ตรวจสอบข้อมูลรถ คนขับ เวลา เส้นทาง และจุดแวะพักให้ครบถ้วนก่อนกดอนุมัติ
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setCheckRouteReady(true);
                              setCheckFleetDriverReady(true);
                              setCheckPassengerReady(true);
                            }}
                            className="px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-[11px] font-black transition-colors"
                          >
                            ติ๊กตรวจครบทั้งหมด
                          </button>
                        </div>

                        {/* Live Auto-Summary of Trip Readiness */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                          <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2">
                            <span className="font-bold text-slate-600">คนขับที่รับผิดชอบ:</span>
                            <span className={cn("font-black", registration.driverName ? "text-emerald-700" : "text-rose-600")}>
                              {registration.driverName || 'ยังไม่จัดสรรคนขับ'}
                            </span>
                          </div>
                          <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2">
                            <span className="font-bold text-slate-600">รถที่จัดสรร:</span>
                            <span className={cn("font-black", registration.vehicleAssigned && registration.vehicleAssigned !== 'Pending Assignment' ? "text-emerald-700" : "text-rose-600")}>
                              {registration.vehicleAssigned && registration.vehicleAssigned !== 'Pending Assignment' ? registration.vehicleAssigned : 'ยังไม่เลือกรถ'}
                            </span>
                          </div>
                          <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2">
                            <span className="font-bold text-slate-600">เวลานัดรับ / ผู้โดยสาร:</span>
                            <span className="font-black text-slate-900">
                              {registration.pickupTime || '-'} น. · {registration.passengerCount ?? 1} ท่าน / {registration.baggageCount ?? 0} ใบ
                            </span>
                          </div>
                          <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2">
                            <span className="font-bold text-slate-600">สถานะค่าเดินทาง:</span>
                            <span className={cn("font-black", registration.costStatus === 'confirmed' ? "text-emerald-700" : "text-amber-700")}>
                              {registration.estimatedCost !== undefined && registration.estimatedCost !== null
                                ? `฿${registration.estimatedCost.toLocaleString()} (${registration.costStatus || 'quoted'})`
                                : 'ยังไม่ได้เสนอราคา'}
                            </span>
                          </div>
                          <div className="sm:col-span-2 p-2.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-2">
                            <span className="font-bold text-slate-600">การแจ้งเตือน & รับทราบของคนขับ:</span>
                            {(registration.planStatus === 'admin_approved' || registration.planStatus === 'customer_approved') ? (
                              registration.planDriverAcknowledged ? (
                                <span className="font-black text-emerald-700 flex items-center gap-1">
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  คนขับรับทราบข้อมูลแผนที่อนุมัติแล้ว ({registration.planDriverAcknowledgedBy || registration.driverName || 'คนขับ'})
                                </span>
                              ) : (
                                <span className="font-black text-amber-700">
                                  ส่งแจ้งเตือนไปที่หน้าคนขับแล้ว • รอคนขับกดรับทราบข้อมูล
                                </span>
                              )
                            ) : !registration.driverId && !registration.driverName ? (
                              <span className="font-black text-rose-600">
                                ยังไม่ได้จัดสรรคนขับ (หลังอนุมัติควรจัดสรรคนขับเพื่อให้เห็นและกดรับทราบแผน)
                              </span>
                            ) : (
                              <span className="font-bold text-indigo-700">
                                เมื่อกดอนุมัติ ระบบจะแจ้งเตือนไปยัง {registration.driverName || 'คนขับ'} เพื่อกดรับทราบข้อมูล
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="space-y-2 pt-1">
                          <label className="flex items-start gap-2.5 p-2.5 rounded-xl bg-slate-50 hover:bg-emerald-50/60 border border-slate-200 cursor-pointer text-xs">
                            <input
                              type="checkbox"
                              checked={checkRouteReady}
                              onChange={(e) => setCheckRouteReady(e.target.checked)}
                              className="mt-0.5 w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500"
                            />
                            <span className="font-bold text-slate-800">
                              1. ตรวจสอบเส้นทาง จุดรับ–ปลายทาง และจุดแวะพักระหว่างทางบนแผนที่แล้ว เหมาะสมและปลอดภัย
                            </span>
                          </label>
                          <label className="flex items-start gap-2.5 p-2.5 rounded-xl bg-slate-50 hover:bg-emerald-50/60 border border-slate-200 cursor-pointer text-xs">
                            <input
                              type="checkbox"
                              checked={checkFleetDriverReady}
                              onChange={(e) => setCheckFleetDriverReady(e.target.checked)}
                              className="mt-0.5 w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500"
                            />
                            <span className="font-bold text-slate-800">
                              2. ตรวจสอบความพร้อมของรถ พนักงานขับรถ และช่วงเวลาเดินทางเรียบร้อยแล้ว (สอดคล้องเกณฑ์ปลอดภัย)
                            </span>
                          </label>
                          <label className="flex items-start gap-2.5 p-2.5 rounded-xl bg-slate-50 hover:bg-emerald-50/60 border border-slate-200 cursor-pointer text-xs">
                            <input
                              type="checkbox"
                              checked={checkPassengerReady}
                              onChange={(e) => setCheckPassengerReady(e.target.checked)}
                              className="mt-0.5 w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500"
                            />
                            <span className="font-bold text-slate-800">
                              3. ข้อมูลนัดหมายผู้โดยสารและเงื่อนไขการเดินทางครบถ้วน พร้อมอนุมัติให้ดำเนินการเดินทาง
                            </span>
                          </label>
                        </div>
                      </div>
                    </>
                  )}
                </div>
              ) : (
                /* Passenger Read-Only Proposal + Admin Verification Status */
                <div className="space-y-3 text-xs">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="p-3.5 bg-white rounded-2xl border border-indigo-100 space-y-1">
                      <p className="text-[10px] font-black text-indigo-500 uppercase">เส้นทางแนะนำ</p>
                      <p className="font-bold text-slate-900">
                        {registration.planRecommendedRoute || '-'}
                      </p>
                    </div>
                    <div className="p-3.5 bg-white rounded-2xl border border-indigo-100 space-y-1">
                      <p className="text-[10px] font-black text-indigo-500 uppercase">ช่วงเวลาที่เหมาะสม</p>
                      <p className="font-bold text-slate-900">
                        {registration.planRecommendedTime || '-'}
                      </p>
                    </div>
                  </div>

                  <div className="p-3.5 bg-white rounded-2xl border border-indigo-100 space-y-2">
                    <p className="text-[10px] font-black text-amber-700 uppercase flex items-center gap-1.5">
                      <Coffee className="w-3.5 h-3.5" /> จุดแวะพักระหว่างการเดินทาง
                    </p>
                    {restStops.length > 0 ? (
                      <div className="space-y-1.5">
                        {restStops.map((stop, idx) => (
                          <div
                            key={`${stop.name}-${idx}`}
                            className="p-2.5 rounded-xl bg-amber-50/70 border border-amber-200"
                          >
                            <p className="font-black text-amber-950">
                              จุดพักที่ {idx + 1}: {stop.name}
                              {stop.durationMinutes ? ` (พัก ~${stop.durationMinutes} นาที)` : ''}
                            </p>
                            {(stop.note || stop.address) && (
                              <p className="text-[11px] text-amber-800">{stop.note || stop.address}</p>
                            )}
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-slate-500 font-medium">เดินทางตรง ไม่มีการแวะพักเพิ่มเติม</p>
                    )}
                  </div>

                  {/* Passenger Read-Only Multi-Day Trip Schedule Table */}
                  <TripScheduleTable
                    registration={registration}
                    scheduleDays={scheduleDays}
                    onChange={() => {}}
                    restStops={restStops}
                    computedMetrics={computedMetrics}
                    editable={false}
                  />

                  {(registration.planDriverNotes || registration.planAdminNotes) && (
                    <div className="p-3.5 bg-white rounded-2xl border border-indigo-100 space-y-1">
                      {registration.planDriverNotes && (
                        <p className="text-slate-700">
                          <span className="font-black text-slate-900">คำแนะนำคนขับ:</span>{' '}
                          {registration.planDriverNotes}
                        </p>
                      )}
                      {registration.planAdminNotes && (
                        <p className="text-indigo-800">
                          <span className="font-black">หมายเหตุจาก Admin:</span>{' '}
                          {registration.planAdminNotes}
                        </p>
                      )}
                    </div>
                  )}

                  <div
                    className={cn(
                      "p-3.5 rounded-2xl border flex items-start gap-2.5",
                      (registration.planStatus === 'admin_approved' || registration.planStatus === 'customer_approved')
                        ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                        : "bg-amber-50 border-amber-200 text-amber-900"
                    )}
                  >
                    <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
                    <div className="space-y-0.5">
                      <p className="font-black">
                        {(registration.planStatus === 'admin_approved' || registration.planStatus === 'customer_approved')
                          ? 'แผนการเดินทางนี้ผ่านการตรวจสอบความพร้อมและอนุมัติโดย Admin แล้ว'
                          : 'แผนการเดินทางนี้อยู่ระหว่างการตรวจสอบความพร้อมและอนุมัติโดย Admin'}
                      </p>
                      <p className="text-[11px] opacity-85">
                        {registration.planSentToCustomerBy
                          ? `ผู้ตรวจสอบอนุมัติ: ${registration.planSentToCustomerBy}`
                          : 'ทีมงาน ATC Transportation ตรวจสอบรถ คนขับ และเส้นทางให้พร้อมก่อนออกเดินทาง หากต้องการสอบถามเพิ่มเติมสามารถส่งข้อความในแชทได้ทันที'}
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {/* Read-only customer response banner for legacy records */}
              {canEditRouteAndStops && registration.planCustomerNote && (
                <div className="p-3 rounded-2xl bg-white border border-emerald-200 text-xs">
                  <span className="font-black text-emerald-800">บันทึกจากผู้โดยสาร:</span>{' '}
                  <span className="text-slate-700">{registration.planCustomerNote}</span>
                </div>
              )}
            </div>
          </div>

          {/* Sticky Footer Actions */}
          <div className="px-4 sm:px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-end gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onClose}
              disabled={isSaving}
              className="px-4 py-2.5 rounded-xl bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 text-xs font-bold transition-colors"
            >
              ปิดหน้าต่าง
            </button>

            {mode === 'driver' && (
              <>
                {(registration.planStatus === 'admin_approved' || registration.planStatus === 'customer_approved') &&
                !registration.planDriverAcknowledged ? (
                  <>
                    <button
                      type="button"
                      onClick={handleDriverSubmit}
                      disabled={isSaving}
                      className="px-4 py-2.5 rounded-xl bg-white hover:bg-indigo-50 text-indigo-700 border border-indigo-200 text-xs font-black flex items-center gap-1.5 transition-all disabled:opacity-50"
                    >
                      <Send className="w-3.5 h-3.5" />
                      แก้ไข & ส่งแผนใหม่
                    </button>
                    <button
                      type="button"
                      onClick={handleDriverAcknowledgePlan}
                      disabled={isSaving}
                      className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black flex items-center gap-2 shadow-lg shadow-emerald-200 transition-all disabled:opacity-50"
                    >
                      {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                      ยืนยันรับทราบแผนที่ Admin อนุมัติแล้ว
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={handleDriverSubmit}
                    disabled={isSaving}
                    className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black flex items-center gap-2 shadow-lg shadow-indigo-200 transition-all disabled:opacity-50"
                  >
                    {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                    ส่งแผนให้ Admin ตรวจสอบความพร้อมและอนุมัติ
                  </button>
                )}
              </>
            )}

            {mode === 'admin' && (
              <>
                <button
                  type="button"
                  onClick={() => handleAdminApproveOrRevise('admin_revision_requested')}
                  disabled={isSaving}
                  className="px-4 py-2.5 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300 text-xs font-black flex items-center gap-1.5 transition-all disabled:opacity-50"
                >
                  ส่งกลับคนขับแก้ไข
                </button>
                <button
                  type="button"
                  onClick={() => handleAdminApproveOrRevise('admin_approved')}
                  disabled={isSaving}
                  className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black flex items-center gap-2 shadow-lg shadow-emerald-200 transition-all disabled:opacity-50"
                >
                  {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
                  ตรวจสอบครบ & อนุมัติแผน (แจ้งคนขับรับทราบ)
                </button>
              </>
            )}
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
