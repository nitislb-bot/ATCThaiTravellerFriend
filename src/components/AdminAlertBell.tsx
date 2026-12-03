import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  updateDoc,
  where,
} from 'firebase/firestore';
import { format } from 'date-fns';
import { th } from 'date-fns/locale';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  Bell,
  BellRing,
  Check,
  CheckCheck,
  CheckCircle2,
  Clock,
  Eye,
  MessageSquare,
  Route as RouteIcon,
  Sparkles,
  UserPlus,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { db } from '../firebase';
import { AdminLevel, DriverApplication, Registration } from '../types';
import {
  cn,
  isQuotaError,
  isWriteQuotaExceeded,
  logAction,
  markWriteQuotaExceeded,
} from '../lib/utils';

export type AdminAlertCategory =
  | 'new_booking'
  | 'passenger_message'
  | 'cost_confirm'
  | 'driver_rejected'
  | 'driver_plan'
  | 'customer_plan_response'
  | 'driver_application';

export interface AdminAlertItem {
  key: string;
  category: AdminAlertCategory;
  severity: 'urgent' | 'high' | 'normal';
  title: string;
  detail: string;
  subDetail?: string;
  timestampMs: number;
  registration?: Registration;
  driverApplication?: DriverApplication;
}

interface AdminAlertBellProps {
  userEmail?: string | null;
  adminLevel?: AdminLevel;
  onOpenTicketAction: (reg: Registration, action: 'chat' | 'review') => void;
  onOpenApplications?: () => void;
  isQuotaExceeded?: boolean;
}

function getTimestampMs(ts: any): number {
  if (!ts) return 0;
  try {
    if (typeof ts.toMillis === 'function') return ts.toMillis();
    if (typeof ts.toDate === 'function') return ts.toDate().getTime();
    const d = new Date(ts);
    return isNaN(d.getTime()) ? 0 : d.getTime();
  } catch {
    return 0;
  }
}

function playNotificationChime() {
  try {
    const AudioCtx =
      window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const playTone = (freq: number, start: number, duration: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.exponentialRampToValueAtTime(0.14, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, start + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + duration + 0.02);
    };

    playTone(784, now, 0.14); // G5
    playTone(1046.5, now + 0.14, 0.24); // C6

    setTimeout(() => {
      ctx.close().catch(() => {});
    }, 600);
  } catch {
    // Ignore audio context autoplay blocks
  }
}

export default function AdminAlertBell({
  userEmail,
  adminLevel = 'master',
  onOpenTicketAction,
  onOpenApplications,
  isQuotaExceeded = false,
}: AdminAlertBellProps) {
  const userEmailLower = (userEmail || '').toLowerCase().trim();
  const storageKey = `atc_admin_ack_alerts_${userEmailLower || 'admin'}`;
  const soundStorageKey = 'atc_admin_alert_sound_enabled';

  const [isOpen, setIsOpen] = useState(false);
  const [filterMode, setFilterMode] = useState<'all' | 'unread' | 'bookings' | 'messages'>('all');
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(soundStorageKey);
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });
  const [ackMap, setAckMap] = useState<Record<string, number>>(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });

  const [recentBookings, setRecentBookings] = useState<Registration[]>([]);
  const [recentChatRegs, setRecentChatRegs] = useState<Registration[]>([]);
  const [pendingApps, setPendingApps] = useState<DriverApplication[]>([]);
  const [verifyingIds, setVerifyingIds] = useState<Record<string, boolean>>({});
  const [liveToast, setLiveToast] = useState<AdminAlertItem | null>(null);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const seenKeysRef = useRef<Set<string>>(new Set());
  const readyForLiveToastRef = useRef(false);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Sync ackMap when userEmail changes
  useEffect(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      setAckMap(raw ? JSON.parse(raw) : {});
    } catch {
      setAckMap({});
    }
  }, [storageKey]);

  // Allow external trigger from AdminDashboard header bell button
  useEffect(() => {
    const handleToggle = () => setIsOpen((prev) => !prev);
    window.addEventListener('toggle-admin-alert-bell', handleToggle);
    return () => window.removeEventListener('toggle-admin-alert-bell', handleToggle);
  }, []);

  // Close popover on outside click
  useEffect(() => {
    if (!isOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest('[data-alert-bell-trigger="true"]')) {
        return;
      }
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isOpen]);

  // Real-time listeners for newest bookings, passenger chats, and driver applications
  useEffect(() => {
    const bootTimer = setTimeout(() => {
      readyForLiveToastRef.current = true;
    }, 1800);

    if (adminLevel === 'logistic') {
      setRecentChatRegs([]);
      setPendingApps([]);
      if (!userEmailLower) {
        setRecentBookings([]);
        return () => clearTimeout(bootTimer);
      }
      const qAssigned = query(
        collection(db, 'registrations'),
        where('assignedAdminEmail', '==', userEmailLower),
        limit(80)
      );
      const unsubAssigned = onSnapshot(
        qAssigned,
        (snap) => {
          setRecentBookings(
            snap.docs.map((d) => ({ id: d.id, ...d.data() })) as Registration[]
          );
        },
        (err) => {
          if (isQuotaError(err)) markWriteQuotaExceeded(err);
          else console.warn('AdminAlertBell logistic assigned listener warning:', err);
        }
      );
      return () => {
        clearTimeout(bootTimer);
        unsubAssigned();
      };
    }

    const qRecent = query(
      collection(db, 'registrations'),
      orderBy('createdAt', 'desc'),
      limit(50)
    );
    const unsubRecent = onSnapshot(
      qRecent,
      (snap) => {
        setRecentBookings(
          snap.docs.map((d) => ({ id: d.id, ...d.data() })) as Registration[]
        );
      },
      (err) => {
        if (isQuotaError(err)) markWriteQuotaExceeded(err);
        else console.warn('AdminAlertBell recent bookings listener warning:', err);
      }
    );

    const qChats = query(
      collection(db, 'registrations'),
      orderBy('lastChatAt', 'desc'),
      limit(30)
    );
    const unsubChats = onSnapshot(
      qChats,
      (snap) => {
        setRecentChatRegs(
          snap.docs.map((d) => ({ id: d.id, ...d.data() })) as Registration[]
        );
      },
      (err) => {
        if (isQuotaError(err)) markWriteQuotaExceeded(err);
        else console.warn('AdminAlertBell chats listener warning:', err);
      }
    );

    const qApps = query(
      collection(db, 'driverApplications'),
      where('status', '==', 'pending'),
      limit(20)
    );
    const unsubApps = onSnapshot(
      qApps,
      (snap) => {
        setPendingApps(
          snap.docs.map((d) => ({ id: d.id, ...d.data() })) as DriverApplication[]
        );
      },
      (err) => {
        if (isQuotaError(err)) markWriteQuotaExceeded(err);
        else console.warn('AdminAlertBell driver apps listener warning:', err);
      }
    );

    return () => {
      clearTimeout(bootTimer);
      unsubRecent();
      unsubChats();
      unsubApps();
    };
  }, [adminLevel, userEmailLower]);

  const persistAckMap = (next: Record<string, number>) => {
    // Keep most recent 400 keys so localStorage stays compact
    const entries = Object.entries(next)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 400);
    const trimmed = Object.fromEntries(entries);
    setAckMap(trimmed);
    try {
      localStorage.setItem(storageKey, JSON.stringify(trimmed));
    } catch {
      // Ignore storage quota issues
    }
  };

  const alerts = useMemo<AdminAlertItem[]>(() => {
    const mergedMap = new Map<string, Registration>();
    recentBookings.forEach((r) => {
      if (r.id) mergedMap.set(r.id, r);
    });
    recentChatRegs.forEach((r) => {
      if (r.id) mergedMap.set(r.id, r);
    });

    const items: AdminAlertItem[] = [];
    const now = Date.now();
    const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;

    mergedMap.forEach((reg) => {
      if (!reg.id) return;
      const createdMs = getTimestampMs(reg.createdAt);
      const lastChatMs = getTimestampMs(reg.lastChatAt);
      const rejectedMs = getTimestampMs(reg.rejectedAt);
      const confirmedMs = getTimestampMs(reg.costConfirmedAt);

      // 1. New Pending Booking (or Urgent Call Driver)
      if (reg.status === 'pending') {
        items.push({
          key: `booking:${reg.id}:pending`,
          category: 'new_booking',
          severity: reg.isCallDriver ? 'urgent' : 'high',
          title: reg.isCallDriver
            ? 'เรียกรถด่วน (On-Demand Request)'
            : 'การจองใหม่รอดำเนินการ (New Booking)',
          detail: `${reg.fullName} • ${reg.pickupPoint} → ${reg.destination}`,
          subDetail: (() => {
            if (!reg.travelDate) return undefined;
            const d = new Date(reg.travelDate);
            return !Number.isNaN(d.getTime())
              ? `วันเดินทาง: ${format(d, 'dd MMM HH:mm', { locale: th })}`
              : `วันเดินทาง: ${reg.travelDate}`;
          })(),
          timestampMs: createdMs || now,
          registration: reg,
        });
      }

      // 2. Driver Rejected Assignment
      if (reg.status === 'driver_rejected' || reg.driverResponseStatus === 'rejected') {
        items.push({
          key: `driver_rejected:${reg.id}:${rejectedMs}`,
          category: 'driver_rejected',
          severity: 'urgent',
          title: 'คนขับปฏิเสธงาน — ต้องจัดคนขับใหม่',
          detail: `${reg.fullName} • เหตุผล: ${reg.rejectionReason || 'ติดภารกิจอื่น'}`,
          subDetail: `${reg.pickupPoint} → ${reg.destination}`,
          timestampMs: rejectedMs || createdMs || now,
          registration: reg,
        });
      }

      // 3. Passenger Chat Message / Negotiation Alert
      const msgText = (reg.lastChatMessage || '').trim();
      const isFromAdmin = msgText.startsWith('[Admin]');
      const isCostConfirmBanner =
        reg.costStatus === 'confirmed' &&
        (msgText.includes('ยืนยันค่าเดินทาง') || msgText.startsWith('[Passenger] ยืนยันค่าเดินทาง'));

      if (
        lastChatMs > 0 &&
        msgText &&
        !isFromAdmin &&
        !isCostConfirmBanner &&
        now - lastChatMs <= sevenDaysMs
      ) {
        const cleanMsg = msgText.replace(/^\[Passenger\]\s*/, '');
        items.push({
          key: `chat:${reg.id}:${lastChatMs}:${cleanMsg.slice(0, 32)}`,
          category: 'passenger_message',
          severity: reg.costStatus === 'negotiating' ? 'high' : 'normal',
          title:
            reg.costStatus === 'negotiating'
              ? 'ผู้โดยสารส่งข้อความต่อรอง/สอบถามค่าเดินทาง'
              : 'ข้อความใหม่จากผู้โดยสารในตั๋ว',
          detail: `${reg.fullName}: "${cleanMsg}"`,
          subDetail: `${reg.pickupPoint} → ${reg.destination}`,
          timestampMs: lastChatMs,
          registration: reg,
        });
      }

      // 4. Passenger Confirmed Transportation Cost
      if (reg.costStatus === 'confirmed' && confirmedMs > 0 && now - confirmedMs <= sevenDaysMs) {
        items.push({
          key: `cost_confirm:${reg.id}:${confirmedMs}`,
          category: 'cost_confirm',
          severity: 'normal',
          title: 'ผู้โดยสารยืนยันค่าเดินทางแล้ว',
          detail: `${reg.fullName} ยืนยันราคา ฿${(reg.estimatedCost ?? 0).toLocaleString()}`,
          subDetail: `${reg.pickupPoint} → ${reg.destination}`,
          timestampMs: confirmedMs,
          registration: reg,
        });
      }

      // 4b. Driver Recommended Trip Plan (Route, Time Window, Rest Stops) awaiting Admin readiness check & approval
      const planSubmittedMs = getTimestampMs(reg.planSubmittedAt);
      if (reg.planStatus === 'driver_recommended') {
        items.push({
          key: `driver_plan:${reg.id}:${planSubmittedMs}`,
          category: 'driver_plan',
          severity: 'high',
          title: 'คนขับเสนอแผนเส้นทาง & จุดแวะพัก — รอ Admin ตรวจสอบความพร้อมและอนุมัติ',
          detail: `${reg.fullName} • ${reg.planRecommendedRoute || `${reg.pickupPoint} → ${reg.destination}`}`,
          subDetail: `${reg.planRecommendedTime || ''}${
            reg.planRestStops && reg.planRestStops.length > 0
              ? ` • ${reg.planRestStops.length} จุดแวะพัก`
              : ''
          }`,
          timestampMs: planSubmittedMs || createdMs || now,
          registration: reg,
        });
      }

      // 4c. Customer Approved or Requested Revision for Trip Plan
      const customerPlanMs = getTimestampMs(reg.planCustomerActionAt);
      if (
        (reg.planStatus === 'customer_approved' || reg.planStatus === 'customer_revision_requested') &&
        customerPlanMs > 0 &&
        now - customerPlanMs <= sevenDaysMs
      ) {
        items.push({
          key: `customer_plan:${reg.id}:${reg.planStatus}:${customerPlanMs}`,
          category: 'customer_plan_response',
          severity: reg.planStatus === 'customer_revision_requested' ? 'high' : 'normal',
          title:
            reg.planStatus === 'customer_approved'
              ? 'ลูกค้าอนุมัติแผนการเดินทางแล้ว (Approved)'
              : 'ลูกค้าขอปรับเปลี่ยนแผนการเดินทาง',
          detail: `${reg.fullName}${reg.planCustomerNote ? `: "${reg.planCustomerNote}"` : ''}`,
          subDetail: `${reg.pickupPoint} → ${reg.destination}`,
          timestampMs: customerPlanMs,
          registration: reg,
        });
      }
    });

    // 5. Pending Driver Applications
    pendingApps.forEach((app) => {
      if (!app.id) return;
      items.push({
        key: `driver_app:${app.id}`,
        category: 'driver_application',
        severity: 'normal',
        title: 'คำขอสมัครคนขับใหม่ (Driver Application)',
        detail: `${app.driverName} • ทะเบียน ${app.vehiclePlate}`,
        subDetail: app.phoneNumber,
        timestampMs: getTimestampMs(app.createdAt) || now,
        driverApplication: app,
      });
    });

    return items.sort((a, b) => b.timestampMs - a.timestampMs);
  }, [recentBookings, recentChatRegs, pendingApps]);

  const unreadAlerts = useMemo(
    () => alerts.filter((item) => !ackMap[item.key]),
    [alerts, ackMap]
  );

  const urgentUnreadCount = useMemo(
    () => unreadAlerts.filter((item) => item.severity === 'urgent' || item.severity === 'high').length,
    [unreadAlerts]
  );

  // Broadcast live unread count so AdminDashboard header pill stays synced
  useEffect(() => {
    window.dispatchEvent(
      new CustomEvent('admin-alerts-count', {
        detail: {
          unreadCount: unreadAlerts.length,
          urgentCount: urgentUnreadCount,
          totalCount: alerts.length,
        },
      })
    );
  }, [unreadAlerts.length, urgentUnreadCount, alerts.length]);

  // Detect brand-new unacknowledged alerts arriving in real time
  useEffect(() => {
    const newItems: AdminAlertItem[] = [];
    alerts.forEach((item) => {
      if (!seenKeysRef.current.has(item.key)) {
        seenKeysRef.current.add(item.key);
        if (readyForLiveToastRef.current && !ackMap[item.key]) {
          newItems.push(item);
        }
      }
    });

    if (newItems.length > 0) {
      const top = newItems[0];
      if (soundEnabled) {
        playNotificationChime();
      }
      setLiveToast(top);
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      toastTimerRef.current = setTimeout(() => {
        setLiveToast(null);
      }, 7000);

      if ('Notification' in window && Notification.permission === 'granted' && document.hidden) {
        try {
          new Notification(top.title, {
            body: top.detail,
            icon: '/favicon.ico',
          });
        } catch {
          // Ignore browser notification restrictions
        }
      }
    }
  }, [alerts, ackMap, soundEnabled]);

  const handleAcknowledgeItem = (key: string) => {
    persistAckMap({ ...ackMap, [key]: Date.now() });
    if (liveToast?.key === key) setLiveToast(null);
  };

  const handleAcknowledgeAll = () => {
    const next = { ...ackMap };
    const now = Date.now();
    alerts.forEach((item) => {
      next[item.key] = now;
    });
    persistAckMap(next);
    setLiveToast(null);
  };

  const handleVerifyAndAcknowledge = async (item: AdminAlertItem) => {
    handleAcknowledgeItem(item.key);
    const reg = item.registration;
    if (!reg?.id || reg.status !== 'pending' || isQuotaExceeded || isWriteQuotaExceeded()) return;
    setVerifyingIds((prev) => ({ ...prev, [reg.id!]: true }));
    try {
      await updateDoc(doc(db, 'registrations', reg.id), {
        status: 'verified',
      });
      logAction(
        'Acknowledge & Verify Booking',
        `registrations/${reg.id}`,
        `Admin acknowledged alert and verified booking for ${reg.fullName}`
      );
    } catch (err) {
      if (isQuotaError(err)) {
        markWriteQuotaExceeded(err);
      } else {
        console.warn('Verify booking warning:', err);
      }
    } finally {
      setVerifyingIds((prev) => ({ ...prev, [reg.id!]: false }));
    }
  };

  const toggleSound = () => {
    const next = !soundEnabled;
    setSoundEnabled(next);
    try {
      localStorage.setItem(soundStorageKey, String(next));
    } catch {
      // Ignore
    }
    if (next) {
      playNotificationChime();
    }
  };

  const filteredAlerts = useMemo(() => {
    return alerts.filter((item) => {
      if (filterMode === 'unread') return !ackMap[item.key];
      if (filterMode === 'bookings') {
        return item.category === 'new_booking' || item.category === 'driver_rejected';
      }
      if (filterMode === 'messages') {
        return item.category === 'passenger_message' || item.category === 'cost_confirm';
      }
      return true;
    });
  }, [alerts, ackMap, filterMode]);

  const formatAlertTime = (ms: number) => {
    if (!ms) return '';
    try {
      return format(new Date(ms), 'dd MMM HH:mm', { locale: th });
    } catch {
      return '';
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        className={cn(
          'relative flex items-center gap-2 px-3 py-2 rounded-xl font-bold text-xs transition-all border',
          unreadAlerts.length > 0
            ? 'bg-amber-50 text-amber-900 border-amber-300 shadow-sm shadow-amber-100 hover:bg-amber-100'
            : 'bg-slate-100 text-slate-600 border-slate-200 hover:bg-slate-200'
        )}
        title="Admin Logistics Alert Bell (การแจ้งเตือนการจองใหม่และข้อความผู้โดยสาร)"
      >
        <div className="relative">
          {unreadAlerts.length > 0 ? (
            <BellRing className="w-4 h-4 text-amber-600 animate-bounce" />
          ) : (
            <Bell className="w-4 h-4 text-slate-500" />
          )}
          {unreadAlerts.length > 0 && (
            <span className="absolute -top-1 -right-1 w-2 h-2 rounded-full bg-red-600 animate-ping" />
          )}
        </div>
        <span className="hidden lg:inline">Alerts</span>
        {unreadAlerts.length > 0 && (
          <span className="px-1.5 py-0.5 rounded-full bg-red-600 text-white text-[10px] font-black leading-none tabular-nums">
            {unreadAlerts.length > 99 ? '99+' : unreadAlerts.length}
          </span>
        )}
      </button>

      {/* Live Toast Pop-up for brand-new alerts */}
      <AnimatePresence>
        {liveToast && !isOpen && (
          <motion.div
            initial={{ opacity: 0, y: -12, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -12, scale: 0.96 }}
            className="fixed inset-x-3 top-[4.5rem] sm:inset-x-auto sm:top-24 sm:right-6 z-[9995] w-auto sm:w-[calc(100vw-2rem)] sm:max-w-sm bg-slate-900 text-white rounded-2xl shadow-2xl border border-amber-400/40 p-4 space-y-2.5"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-start gap-2.5 min-w-0 flex-1">
                <span className="w-8 h-8 rounded-xl bg-amber-500/20 text-amber-300 flex items-center justify-center shrink-0">
                  <BellRing className="w-4 h-4 animate-bounce" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-black text-amber-300 break-words">{liveToast.title}</p>
                  <p className="text-[11px] text-slate-200 font-semibold line-clamp-2 break-words">
                    {liveToast.detail}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setLiveToast(null)}
                className="p-1 rounded-lg hover:bg-white/10 text-slate-400 hover:text-white shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => handleAcknowledgeItem(liveToast.key)}
                className="px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-[11px] font-bold flex items-center gap-1"
              >
                <Check className="w-3.5 h-3.5" /> รับทราบ (Acknowledge)
              </button>
              {liveToast.registration && (
                <button
                  type="button"
                  onClick={() => {
                    const target = liveToast.registration!;
                    const action =
                      liveToast.category === 'passenger_message' ||
                      liveToast.category === 'cost_confirm'
                        ? 'chat'
                        : 'review';
                    handleAcknowledgeItem(liveToast.key);
                    onOpenTicketAction(target, action);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-indigo-500 hover:bg-indigo-600 text-white text-[11px] font-black"
                >
                  เปิดดูทันที
                </button>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Alert Bell Dropdown Panel */}
      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, y: 8, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.97 }}
            className="fixed inset-x-3 top-[4.5rem] sm:absolute sm:inset-x-auto sm:right-0 sm:top-auto sm:mt-2 w-auto sm:w-[440px] bg-white rounded-2xl sm:rounded-3xl shadow-2xl border border-slate-200 z-[9990] overflow-hidden flex flex-col max-h-[calc(100dvh-6.5rem)] sm:max-h-[80vh]"
          >
            {/* Header */}
            <div className="px-4 sm:px-5 py-3.5 sm:py-4 bg-gradient-to-r from-slate-900 to-indigo-950 text-white flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                <div className="w-9 h-9 rounded-xl bg-amber-400/20 text-amber-300 flex items-center justify-center shrink-0">
                  <BellRing className="w-5 h-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <h3 className="text-sm font-black leading-tight truncate">
                    Logistics Alert Center
                  </h3>
                  <p className="text-[11px] text-indigo-200 leading-snug break-words mt-0.5">
                    {unreadAlerts.length > 0
                      ? `มี ${unreadAlerts.length} รายการรอรับทราบ (Pending Acknowledgment)`
                      : 'รับทราบรายการทั้งหมดแล้ว (All Caught Up)'}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={toggleSound}
                  className="p-2 rounded-xl hover:bg-white/10 text-indigo-100 transition-colors"
                  title={soundEnabled ? 'ปิดเสียงแจ้งเตือน (Mute)' : 'เปิดเสียงแจ้งเตือน (Unmute)'}
                >
                  {soundEnabled ? (
                    <Volume2 className="w-4 h-4" />
                  ) : (
                    <VolumeX className="w-4 h-4 text-slate-400" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  className="p-2 rounded-xl hover:bg-white/10 text-indigo-100 transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Filter & Acknowledge All Bar */}
            <div className="px-3.5 sm:px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 shrink-0">
              <div className="flex flex-wrap items-center gap-1">
                {(
                  [
                    { id: 'all', label: `ทั้งหมด (${alerts.length})` },
                    { id: 'unread', label: `ยังไม่รับทราบ (${unreadAlerts.length})` },
                    { id: 'bookings', label: 'จองใหม่' },
                    { id: 'messages', label: 'ข้อความ' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setFilterMode(tab.id)}
                    className={cn(
                      'px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all whitespace-nowrap',
                      filterMode === tab.id
                        ? 'bg-indigo-600 text-white shadow-sm'
                        : 'text-slate-600 hover:bg-slate-200/70'
                    )}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
              {unreadAlerts.length > 0 && (
                <button
                  type="button"
                  onClick={handleAcknowledgeAll}
                  className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-black flex items-center gap-1 shadow-sm whitespace-nowrap"
                >
                  <CheckCheck className="w-3.5 h-3.5" /> รับทราบทั้งหมด
                </button>
              )}
            </div>

            {/* Alert List */}
            <div className="overflow-y-auto flex-1 divide-y divide-slate-100">
              {filteredAlerts.length === 0 ? (
                <div className="py-12 px-6 text-center space-y-2">
                  <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
                    <Bell className="w-6 h-6" />
                  </div>
                  <p className="text-sm font-bold text-slate-700">ไม่มีรายการแจ้งเตือน</p>
                  <p className="text-xs text-slate-400">
                    เมื่อมีการจองใหม่หรือข้อความจากผู้โดยสาร ระบบจะแจ้งเตือนที่นี่ทันที
                  </p>
                </div>
              ) : (
                filteredAlerts.map((item) => {
                  const isAck = Boolean(ackMap[item.key]);
                  const reg = item.registration;
                  const isVerifying = reg?.id ? verifyingIds[reg.id] : false;

                  return (
                    <div
                      key={item.key}
                      className={cn(
                        'p-4 transition-colors space-y-2.5',
                        isAck
                          ? 'bg-white opacity-75 hover:opacity-100'
                          : item.severity === 'urgent'
                          ? 'bg-red-50/70 hover:bg-red-50'
                          : item.severity === 'high'
                          ? 'bg-amber-50/60 hover:bg-amber-50'
                          : 'bg-indigo-50/40 hover:bg-indigo-50/70'
                      )}
                    >
                      <div className="flex items-start gap-3">
                        <div
                          className={cn(
                            'w-9 h-9 rounded-xl flex items-center justify-center shrink-0 mt-0.5',
                            item.category === 'new_booking'
                              ? item.severity === 'urgent'
                                ? 'bg-red-100 text-red-600'
                                : 'bg-amber-100 text-amber-700'
                              : item.category === 'driver_rejected'
                              ? 'bg-red-100 text-red-600'
                              : item.category === 'passenger_message'
                              ? 'bg-indigo-100 text-indigo-700'
                              : item.category === 'cost_confirm'
                              ? 'bg-emerald-100 text-emerald-700'
                              : item.category === 'driver_plan'
                              ? 'bg-sky-100 text-sky-700'
                              : item.category === 'customer_plan_response'
                              ? 'bg-emerald-100 text-emerald-700'
                              : 'bg-purple-100 text-purple-700'
                          )}
                        >
                          {item.category === 'new_booking' ? (
                            <Sparkles className="w-4 h-4" />
                          ) : item.category === 'driver_rejected' ? (
                            <AlertTriangle className="w-4 h-4" />
                          ) : item.category === 'passenger_message' ? (
                            <MessageSquare className="w-4 h-4" />
                          ) : item.category === 'cost_confirm' ? (
                            <CheckCircle2 className="w-4 h-4" />
                          ) : item.category === 'driver_plan' ? (
                            <RouteIcon className="w-4 h-4" />
                          ) : item.category === 'customer_plan_response' ? (
                            <CheckCircle2 className="w-4 h-4" />
                          ) : (
                            <UserPlus className="w-4 h-4" />
                          )}
                        </div>

                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-black text-slate-900 truncate">
                              {item.title}
                            </span>
                            <span className="text-[10px] font-medium text-slate-400 shrink-0 flex items-center gap-1">
                              <Clock className="w-3 h-3" />
                              {formatAlertTime(item.timestampMs)}
                            </span>
                          </div>
                          <p className="text-xs font-semibold text-slate-700 mt-0.5 break-words">
                            {item.detail}
                          </p>
                          {item.subDetail && (
                            <p className="text-[11px] text-slate-500 mt-0.5 truncate">
                              {item.subDetail}
                            </p>
                          )}
                        </div>

                        {!isAck && (
                          <span
                            className="w-2.5 h-2.5 rounded-full bg-red-500 shrink-0 mt-1.5"
                            title="Unread"
                          />
                        )}
                      </div>

                      {/* Action Buttons */}
                      <div className="flex flex-wrap items-center justify-end gap-1.5 pl-12">
                        {reg && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                handleAcknowledgeItem(item.key);
                                setIsOpen(false);
                                onOpenTicketAction(reg, 'chat');
                              }}
                              className="px-2.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-black flex items-center gap-1 shadow-sm"
                            >
                              <MessageSquare className="w-3 h-3" /> เปิดแชท / ตอบกลับ
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                handleAcknowledgeItem(item.key);
                                setIsOpen(false);
                                onOpenTicketAction(reg, 'review');
                              }}
                              className="px-2.5 py-1.5 rounded-xl bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 text-[11px] font-bold flex items-center gap-1"
                            >
                              <Eye className="w-3 h-3" /> ตรวจสอบตั๋ว
                            </button>
                            {reg.status === 'pending' && !isQuotaExceeded && (
                              <button
                                type="button"
                                disabled={isVerifying}
                                onClick={() => handleVerifyAndAcknowledge(item)}
                                className="px-2.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-black flex items-center gap-1 disabled:opacity-50"
                              >
                                <CheckCircle2 className="w-3 h-3" /> รับทราบ & Verify
                              </button>
                            )}
                          </>
                        )}

                        {item.driverApplication && onOpenApplications && (
                          <button
                            type="button"
                            onClick={() => {
                              handleAcknowledgeItem(item.key);
                              setIsOpen(false);
                              onOpenApplications();
                            }}
                            className="px-2.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-black flex items-center gap-1"
                          >
                            <Eye className="w-3 h-3" /> ดูใบสมัครคนขับ
                          </button>
                        )}

                        {!isAck ? (
                          <button
                            type="button"
                            onClick={() => handleAcknowledgeItem(item.key)}
                            className="px-2.5 py-1.5 rounded-xl bg-slate-200/80 hover:bg-slate-300 text-slate-800 text-[11px] font-bold flex items-center gap-1"
                          >
                            <Check className="w-3 h-3" /> รับทราบ
                          </button>
                        ) : (
                          <span className="px-2 py-1 text-[10px] font-bold text-emerald-700 bg-emerald-50 rounded-lg flex items-center gap-1 border border-emerald-200">
                            <CheckCheck className="w-3 h-3" /> รับทราบแล้ว
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
