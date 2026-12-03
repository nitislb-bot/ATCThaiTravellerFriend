import React, { useEffect, useMemo, useState } from 'react';
import {
  addMonths,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  isSameMonth,
  isToday,
  parseISO,
  startOfMonth,
  startOfWeek,
  subMonths,
} from 'date-fns';
import { th } from 'date-fns/locale';
import { collection, limit, onSnapshot, orderBy, query, where } from 'firebase/firestore';
import { AnimatePresence, motion } from 'motion/react';
import {
  Banknote,
  Calendar as CalendarIcon,
  CalendarCheck,
  Car,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Eye,
  Filter,
  Loader2,
  Luggage,
  MapPin,
  MessageSquare,
  Phone,
  Route as RouteIcon,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import { db } from '../firebase';
import { AdminLevel, Registration, UserProfile } from '../types';
import { cn, isQuotaError, markWriteQuotaExceeded } from '../lib/utils';
import { getTripPlanStatusMeta } from './TripPlanModal';

interface BookingCalendarModalProps {
  isOpen: boolean;
  onClose: () => void;
  selectedDate: string;
  onSelectDate: (dateStr: string) => void;
  onOpenChatCost: (reg: Registration) => void;
  onOpenReview: (reg: Registration) => void;
  onOpenTripPlan: (reg: Registration) => void;
  userProfileByUid?: Record<string, UserProfile>;
  adminLevel?: AdminLevel;
  adminEmail?: string | null;
}

type CalendarFilterMode = 'all' | 'unquoted' | 'active_chat' | 'confirmed';

const WEEKDAY_HEADERS = ['อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.'];

function safeParseDate(dateStr?: string): Date {
  if (!dateStr) return new Date();
  try {
    const parsed = parseISO(dateStr.slice(0, 10));
    if (!Number.isNaN(parsed.getTime())) return parsed;
  } catch {
    // ignore
  }
  return new Date();
}

function getEffectiveCostStatus(reg: Registration): 'unquoted' | 'quoted' | 'negotiating' | 'confirmed' {
  if (reg.costStatus) return reg.costStatus;
  if (reg.costConfirmedByUser) return 'confirmed';
  if (typeof reg.estimatedCost === 'number' && reg.estimatedCost > 0) return 'quoted';
  return 'unquoted';
}

function getStatusBadge(status: Registration['status']) {
  switch (status) {
    case 'pending':
      return { label: 'รอยืนยัน', className: 'bg-amber-100 text-amber-800 border-amber-200' };
    case 'verified':
    case 'acknowledged':
      return { label: 'รับงานแล้ว', className: 'bg-blue-100 text-blue-800 border-blue-200' };
    case 'assigned':
      return { label: 'จัดรถแล้ว', className: 'bg-indigo-100 text-indigo-800 border-indigo-200' };
    case 'en_route':
      return { label: 'กำลังเดินทาง', className: 'bg-cyan-100 text-cyan-800 border-cyan-200' };
    case 'completed':
      return { label: 'เสร็จสิ้น', className: 'bg-emerald-100 text-emerald-800 border-emerald-200' };
    case 'driver_rejected':
      return { label: 'คนขับขอเปลี่ยน', className: 'bg-orange-100 text-orange-800 border-orange-200' };
    case 'cancelled':
    case 'rejected':
      return { label: 'ยกเลิก', className: 'bg-rose-100 text-rose-700 border-rose-200' };
    default:
      return { label: status, className: 'bg-slate-100 text-slate-700 border-slate-200' };
  }
}

export default function BookingCalendarModal({
  isOpen,
  onClose,
  selectedDate,
  onSelectDate,
  onOpenChatCost,
  onOpenReview,
  onOpenTripPlan,
  userProfileByUid = {},
  adminLevel = 'master',
  adminEmail = null,
}: BookingCalendarModalProps) {
  const [visibleMonth, setVisibleMonth] = useState<Date>(() => startOfMonth(safeParseDate(selectedDate)));
  const [activeDayKey, setActiveDayKey] = useState<string>(() =>
    selectedDate ? selectedDate.slice(0, 10) : format(new Date(), 'yyyy-MM-dd')
  );
  const [monthRegistrations, setMonthRegistrations] = useState<Registration[]>([]);
  const [loadingMonth, setLoadingMonth] = useState(false);
  const [filterMode, setFilterMode] = useState<CalendarFilterMode>('all');

  useEffect(() => {
    if (!isOpen) return;
    const baseDate = safeParseDate(selectedDate);
    setVisibleMonth(startOfMonth(baseDate));
    setActiveDayKey(format(baseDate, 'yyyy-MM-dd'));
  }, [isOpen, selectedDate]);

  useEffect(() => {
    if (!isOpen) return;
    setLoadingMonth(true);

    const gridStart = startOfWeek(startOfMonth(visibleMonth), { weekStartsOn: 0 });
    const gridEnd = endOfWeek(endOfMonth(visibleMonth), { weekStartsOn: 0 });
    const startLimit = format(gridStart, 'yyyy-MM-dd');
    const endLimit = format(gridEnd, 'yyyy-MM-dd') + '\uf8ff';
    const emailLower = (adminEmail || '').trim().toLowerCase();

    if (adminLevel === 'logistic') {
      if (!emailLower) {
        setMonthRegistrations([]);
        setLoadingMonth(false);
        return;
      }
      const qAssigned = query(
        collection(db, 'registrations'),
        where('assignedAdminEmail', '==', emailLower),
        limit(500)
      );
      const unsub = onSnapshot(
        qAssigned,
        (snapshot) => {
          const list = (snapshot.docs.map((d) => ({
            id: d.id,
            ...d.data(),
          })) as Registration[]).filter(
            (r) => r.travelDate && r.travelDate >= startLimit && r.travelDate <= endLimit
          );
          setMonthRegistrations(list);
          setLoadingMonth(false);
        },
        (err) => {
          setLoadingMonth(false);
          if (isQuotaError(err)) markWriteQuotaExceeded(err);
          else console.warn('BookingCalendarModal logistic month fetch error:', err);
        }
      );
      return () => unsub();
    }

    const qMonth = query(
      collection(db, 'registrations'),
      where('travelDate', '>=', startLimit),
      where('travelDate', '<=', endLimit),
      orderBy('travelDate', 'asc'),
      limit(1000)
    );

    const unsub = onSnapshot(
      qMonth,
      (snapshot) => {
        const list = snapshot.docs.map((d) => ({
          id: d.id,
          ...d.data(),
        })) as Registration[];
        setMonthRegistrations(list);
        setLoadingMonth(false);
      },
      (err) => {
        setLoadingMonth(false);
        if (isQuotaError(err)) {
          markWriteQuotaExceeded(err);
        } else {
          console.warn('BookingCalendarModal month fetch error:', err);
        }
      }
    );

    return () => unsub();
  }, [isOpen, visibleMonth, adminLevel, adminEmail]);

  const activeBookingsInMonth = useMemo(() => {
    return monthRegistrations.filter((r) => r.status !== 'cancelled' && r.status !== 'rejected');
  }, [monthRegistrations]);

  const filteredBookings = useMemo(() => {
    return activeBookingsInMonth.filter((reg) => {
      const costStatus = getEffectiveCostStatus(reg);
      if (filterMode === 'unquoted') return costStatus === 'unquoted';
      if (filterMode === 'active_chat') return Boolean(reg.lastChatMessage) || costStatus === 'negotiating' || costStatus === 'quoted';
      if (filterMode === 'confirmed') return costStatus === 'confirmed';
      return true;
    });
  }, [activeBookingsInMonth, filterMode]);

  const bookingsByDay = useMemo(() => {
    const map: Record<string, Registration[]> = {};
    filteredBookings.forEach((reg) => {
      if (!reg.travelDate) return;
      const key = reg.travelDate.slice(0, 10);
      if (!map[key]) map[key] = [];
      map[key].push(reg);
    });
    Object.values(map).forEach((arr) => {
      arr.sort((a, b) => (a.travelDate || '').localeCompare(b.travelDate || ''));
    });
    return map;
  }, [filteredBookings]);

  const monthStats = useMemo(() => {
    const monthPrefix = format(visibleMonth, 'yyyy-MM');
    const inThisMonth = activeBookingsInMonth.filter((r) => r.travelDate?.startsWith(monthPrefix));
    let unquoted = 0;
    let activeChat = 0;
    let confirmed = 0;
    const uniqueDays = new Set<string>();

    inThisMonth.forEach((r) => {
      if (r.travelDate) uniqueDays.add(r.travelDate.slice(0, 10));
      const cs = getEffectiveCostStatus(r);
      if (cs === 'unquoted') unquoted += 1;
      if (cs === 'confirmed') confirmed += 1;
      if (r.lastChatMessage || cs === 'negotiating' || cs === 'quoted') activeChat += 1;
    });

    return {
      total: inThisMonth.length,
      bookedDays: uniqueDays.size,
      unquoted,
      activeChat,
      confirmed,
    };
  }, [activeBookingsInMonth, visibleMonth]);

  const calendarDays = useMemo(() => {
    const start = startOfWeek(startOfMonth(visibleMonth), { weekStartsOn: 0 });
    const end = endOfWeek(endOfMonth(visibleMonth), { weekStartsOn: 0 });
    return eachDayOfInterval({ start, end });
  }, [visibleMonth]);

  const selectedDayBookings = useMemo(() => {
    return bookingsByDay[activeDayKey] || [];
  }, [bookingsByDay, activeDayKey]);

  const upcomingBookedDayKeys = useMemo(() => {
    const monthPrefix = format(visibleMonth, 'yyyy-MM');
    return Object.keys(bookingsByDay)
      .filter((k) => k.startsWith(monthPrefix) && bookingsByDay[k].length > 0)
      .sort();
  }, [bookingsByDay, visibleMonth]);

  const handleJumpToday = () => {
    const now = new Date();
    setVisibleMonth(startOfMonth(now));
    setActiveDayKey(format(now, 'yyyy-MM-dd'));
  };

  const handleSelectDay = (day: Date) => {
    const key = format(day, 'yyyy-MM-dd');
    setActiveDayKey(key);
    if (!isSameMonth(day, visibleMonth)) {
      setVisibleMonth(startOfMonth(day));
    }
  };

  if (!isOpen) return null;

  const activeDayDateObj = safeParseDate(activeDayKey);

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-[9990] flex items-center justify-center p-2 sm:p-4 bg-slate-950/70 backdrop-blur-sm">
        <motion.div
          initial={{ opacity: 0, scale: 0.97, y: 12 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.97, y: 12 }}
          className="bg-white w-full max-w-7xl max-h-[94vh] rounded-3xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden"
        >
          {/* Top Modal Header */}
          <div className="px-4 sm:px-6 py-4 bg-gradient-to-r from-indigo-700 via-indigo-600 to-violet-600 text-white flex flex-col lg:flex-row lg:items-center justify-between gap-3 shrink-0">
            <div className="flex items-start sm:items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-white/15 backdrop-blur flex items-center justify-center shrink-0 border border-white/20">
                <CalendarCheck className="w-6 h-6 text-white" />
              </div>
              <div>
                <h3 className="text-base sm:text-lg font-black tracking-tight leading-snug">
                  ปฏิทินงานจองรถของลูกค้า (นัดหมาย &amp; เสนอราคา)
                </h3>
                <p className="text-xs text-indigo-100 font-medium">
                  คลิกวันที่ที่มีรายการจองรถ เพื่อดูรายละเอียดและกดคุยงาน นัดหมาย หรือส่งใบเสนอราคากับลูกค้าได้ทันที
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/15 border border-white/20 text-xs font-bold">
                <span>เดือนนี้: {monthStats.total} งาน ({monthStats.bookedDays} วัน)</span>
              </div>
              {monthStats.unquoted > 0 && (
                <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-400 text-amber-950 text-xs font-black shadow-sm">
                  <Banknote className="w-3.5 h-3.5" />
                  <span>รอเสนอราคา {monthStats.unquoted}</span>
                </div>
              )}
              <button
                type="button"
                onClick={onClose}
                className="p-2 rounded-xl bg-white/15 hover:bg-white/25 text-white transition-colors ml-auto lg:ml-1"
                title="ปิดปฏิทิน"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Main Body: Calendar Grid (Left) + Day Details & Actions (Right) */}
          <div className="flex-1 overflow-y-auto lg:overflow-hidden grid grid-cols-1 lg:grid-cols-12">
            {/* Left Calendar Section */}
            <div className="lg:col-span-7 xl:col-span-8 p-4 sm:p-5 flex flex-col lg:overflow-y-auto border-b lg:border-b-0 lg:border-r border-slate-200 bg-slate-50/40">
              {/* Calendar Controls & Filter Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setVisibleMonth((m) => subMonths(m, 1))}
                    className="p-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 shadow-xs transition-all"
                    title="เดือนก่อนหน้า"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <div className="min-w-[170px] sm:min-w-[200px] text-center px-3 py-1.5 bg-white border border-slate-200 rounded-xl shadow-xs">
                    <span className="text-sm sm:text-base font-black text-slate-900">
                      {format(visibleMonth, 'MMMM yyyy', { locale: th })}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setVisibleMonth((m) => addMonths(m, 1))}
                    className="p-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 shadow-xs transition-all"
                    title="เดือนถัดไป"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={handleJumpToday}
                    className="px-3 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-xs font-black transition-all"
                  >
                    วันนี้
                  </button>
                  {loadingMonth && <Loader2 className="w-4 h-4 text-indigo-600 animate-spin ml-1" />}
                </div>

                {/* Quick Filter Pills */}
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-bold text-slate-400 flex items-center gap-1 mr-1">
                    <Filter className="w-3 h-3" /> กรอง:
                  </span>
                  {(
                    [
                      { id: 'all', label: 'ทั้งหมด' },
                      { id: 'unquoted', label: 'รอเสนอราคา' },
                      { id: 'active_chat', label: 'มีคุยงาน/นัดหมาย' },
                      { id: 'confirmed', label: 'ยืนยันราคาแล้ว' },
                    ] as const
                  ).map((pill) => (
                    <button
                      key={pill.id}
                      type="button"
                      onClick={() => setFilterMode(pill.id)}
                      className={cn(
                        'px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-all',
                        filterMode === pill.id
                          ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                          : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                      )}
                    >
                      {pill.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Legend */}
              <div className="flex flex-wrap items-center gap-3 sm:gap-4 mb-3 px-1 text-[11px] font-bold text-slate-600">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-amber-500" /> รอเสนอราคา
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-indigo-600" /> เสนอราคา / กำลังคุยงาน
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" /> ยืนยันราคาแล้ว
                </span>
              </div>

              {/* Weekday Headers */}
              <div className="grid grid-cols-7 gap-1.5 sm:gap-2 mb-1.5">
                {WEEKDAY_HEADERS.map((wd, idx) => (
                  <div
                    key={wd}
                    className={cn(
                      'text-center py-1.5 text-[11px] font-black uppercase tracking-wider rounded-lg',
                      idx === 0 ? 'text-rose-600 bg-rose-50/70' : idx === 6 ? 'text-indigo-600 bg-indigo-50/70' : 'text-slate-500 bg-slate-100/80'
                    )}
                  >
                    {wd}
                  </div>
                ))}
              </div>

              {/* Calendar Grid */}
              <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
                {calendarDays.map((day) => {
                  const dayKey = format(day, 'yyyy-MM-dd');
                  const inMonth = isSameMonth(day, visibleMonth);
                  const todayFlag = isToday(day);
                  const isSelected = activeDayKey === dayKey;
                  const dayBookings = bookingsByDay[dayKey] || [];
                  const hasBookings = dayBookings.length > 0;

                  const hasUnquoted = dayBookings.some((b) => getEffectiveCostStatus(b) === 'unquoted');
                  const hasConfirmed = dayBookings.some((b) => getEffectiveCostStatus(b) === 'confirmed');
                  const hasChatOrQuoted = dayBookings.some((b) => {
                    const cs = getEffectiveCostStatus(b);
                    return Boolean(b.lastChatMessage) || cs === 'quoted' || cs === 'negotiating';
                  });

                  return (
                    <button
                      key={dayKey}
                      type="button"
                      onClick={() => handleSelectDay(day)}
                      className={cn(
                        'group relative min-h-[76px] sm:min-h-[104px] p-1.5 sm:p-2 rounded-2xl border text-left flex flex-col justify-between transition-all cursor-pointer',
                        !inMonth && 'opacity-45 bg-slate-100/70 border-slate-200/70',
                        inMonth && !hasBookings && 'bg-white border-slate-200 hover:border-indigo-300 hover:bg-indigo-50/20',
                        inMonth &&
                          hasBookings &&
                          (hasUnquoted
                            ? 'bg-amber-50/70 border-amber-300 hover:border-amber-400 shadow-xs'
                            : 'bg-indigo-50/60 border-indigo-200 hover:border-indigo-400 shadow-xs'),
                        isSelected && 'ring-2 ring-indigo-600 border-indigo-600 bg-indigo-50/90 shadow-md z-10'
                      )}
                    >
                      {/* Top row: Day number + Booking count badge */}
                      <div className="flex items-center justify-between gap-1 w-full">
                        <span
                          className={cn(
                            'inline-flex items-center justify-center w-6 h-6 sm:w-7 sm:h-7 rounded-full text-xs sm:text-sm font-black transition-colors',
                            todayFlag
                              ? 'bg-indigo-600 text-white shadow-sm'
                              : isSelected
                              ? 'bg-indigo-100 text-indigo-900'
                              : 'text-slate-800 group-hover:text-indigo-700'
                          )}
                        >
                          {format(day, 'd')}
                        </span>

                        {hasBookings && (
                          <span
                            className={cn(
                              'px-1.5 py-0.5 rounded-full text-[9px] sm:text-[10px] font-black leading-none tabular-nums',
                              hasUnquoted
                                ? 'bg-amber-500 text-white'
                                : hasConfirmed && !hasChatOrQuoted
                                ? 'bg-emerald-600 text-white'
                                : 'bg-indigo-600 text-white'
                            )}
                          >
                            {dayBookings.length} งาน
                          </span>
                        )}
                      </div>

                      {/* Middle: Booking preview chips (desktop/tablet) */}
                      {hasBookings ? (
                        <div className="mt-1 space-y-1 w-full">
                          <div className="hidden sm:flex flex-col gap-0.5">
                            {dayBookings.slice(0, 2).map((b) => {
                              const cs = getEffectiveCostStatus(b);
                              const timePart = b.travelDate?.includes('T')
                                ? b.travelDate.split('T')[1].slice(0, 5)
                                : '';
                              return (
                                <div
                                  key={b.id || `${dayKey}-${b.fullName}`}
                                  className={cn(
                                    'px-1.5 py-0.5 rounded-md text-[10px] font-bold truncate flex items-center gap-1 border',
                                    cs === 'unquoted'
                                      ? 'bg-white/95 text-amber-900 border-amber-200'
                                      : cs === 'confirmed'
                                      ? 'bg-emerald-50 text-emerald-900 border-emerald-200'
                                      : 'bg-white/95 text-indigo-900 border-indigo-200'
                                  )}
                                >
                                  <span
                                    className={cn(
                                      'w-1.5 h-1.5 rounded-full shrink-0',
                                      cs === 'unquoted'
                                        ? 'bg-amber-500'
                                        : cs === 'confirmed'
                                        ? 'bg-emerald-500'
                                        : 'bg-indigo-600'
                                    )}
                                  />
                                  <span className="truncate">
                                    {timePart ? `${timePart} ` : ''}
                                    {b.fullName}
                                  </span>
                                </div>
                              );
                            })}
                            {dayBookings.length > 2 && (
                              <span className="text-[9px] font-black text-indigo-700 pl-1">
                                +{dayBookings.length - 2} รายการ
                              </span>
                            )}
                          </div>

                          {/* Mobile status dots */}
                          <div className="flex sm:hidden items-center gap-1 pt-1">
                            {hasUnquoted && <span className="w-2 h-2 rounded-full bg-amber-500" />}
                            {hasChatOrQuoted && <span className="w-2 h-2 rounded-full bg-indigo-600" />}
                            {hasConfirmed && <span className="w-2 h-2 rounded-full bg-emerald-500" />}
                          </div>
                        </div>
                      ) : (
                        <div className="h-3" />
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Quick Jump Chips for Booked Dates in Displayed Month */}
              {upcomingBookedDayKeys.length > 0 && (
                <div className="mt-4 pt-3 border-t border-slate-200 flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-black text-slate-500 mr-1">วันที่มีงานจองในเดือนนี้:</span>
                  {upcomingBookedDayKeys.map((dayKey) => {
                    const count = bookingsByDay[dayKey]?.length || 0;
                    const isActive = activeDayKey === dayKey;
                    const dateObj = safeParseDate(dayKey);
                    return (
                      <button
                        key={dayKey}
                        type="button"
                        onClick={() => setActiveDayKey(dayKey)}
                        className={cn(
                          'px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-all flex items-center gap-1',
                          isActive
                            ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                            : 'bg-white text-slate-700 border-slate-200 hover:border-indigo-300 hover:bg-indigo-50'
                        )}
                      >
                        <span>{format(dateObj, 'd MMM', { locale: th })}</span>
                        <span
                          className={cn(
                            'px-1 rounded text-[10px] font-black',
                            isActive ? 'bg-white/20 text-white' : 'bg-indigo-100 text-indigo-700'
                          )}
                        >
                          {count}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Right Panel: Selected Day Bookings -> Chat, Appointment & Quotation */}
            <div className="lg:col-span-5 xl:col-span-4 flex flex-col bg-white lg:overflow-hidden">
              <div className="p-4 sm:p-5 border-b border-slate-100 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2 shrink-0">
                <div>
                  <p className="text-[10px] font-black uppercase tracking-widest text-indigo-600">
                    รายการจองรถประจำวัน
                  </p>
                  <h4 className="text-base font-black text-slate-900">
                    {format(activeDayDateObj, 'EEEE d MMMM yyyy', { locale: th })}
                  </h4>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onSelectDate(activeDayKey);
                    onClose();
                  }}
                  className="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs transition-all"
                  title="เปิดดูรายการวันนี้ในตาราง Daily หลัก"
                >
                  <CalendarIcon className="w-3.5 h-3.5" />
                  ดูในตาราง Daily ({selectedDayBookings.length})
                </button>
              </div>

              <div className="flex-1 lg:overflow-y-auto p-4 sm:p-5 space-y-3">
                {selectedDayBookings.length === 0 ? (
                  <div className="py-10 px-4 text-center rounded-2xl border border-dashed border-slate-200 bg-slate-50/60 space-y-3">
                    <div className="w-12 h-12 rounded-2xl bg-white border border-slate-200 flex items-center justify-center mx-auto text-slate-400 shadow-xs">
                      <CalendarIcon className="w-6 h-6" />
                    </div>
                    <div>
                      <p className="text-sm font-black text-slate-700">
                        ไม่มีงานจองรถในวันที่เลือก
                      </p>
                      <p className="text-xs text-slate-500 mt-1">
                        เลือกวันที่มีแถบสีบนปฏิทิน หรือกดปุ่มด้านล่างเพื่อไปยังวันที่มีงานจองของลูกค้า
                      </p>
                    </div>
                    {upcomingBookedDayKeys.length > 0 && (
                      <div className="flex flex-wrap justify-center gap-1.5 pt-2">
                        {upcomingBookedDayKeys.slice(0, 6).map((dayKey) => (
                          <button
                            key={dayKey}
                            type="button"
                            onClick={() => setActiveDayKey(dayKey)}
                            className="px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-xs font-bold"
                          >
                            {format(safeParseDate(dayKey), 'd MMM', { locale: th })} ({bookingsByDay[dayKey].length} งาน)
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                ) : (
                  selectedDayBookings.map((reg) => {
                    const costStatus = getEffectiveCostStatus(reg);
                    const statusBadge = getStatusBadge(reg.status);
                    const timeStr = reg.travelDate?.includes('T')
                      ? reg.travelDate.split('T')[1].slice(0, 5)
                      : '--:--';
                    const profile = reg.uid ? userProfileByUid[reg.uid] : undefined;
                    const priority = reg.priorityLevel || profile?.priorityLevel;
                    const planMeta = getTripPlanStatusMeta(reg.planStatus);

                    return (
                      <div
                        key={reg.id || `${reg.fullName}-${reg.travelDate}`}
                        className="rounded-2xl border border-slate-200 bg-white hover:border-indigo-300 shadow-xs hover:shadow-md transition-all p-4 space-y-3"
                      >
                        {/* Top Row: Time, Customer, Status */}
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5 mb-1">
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-indigo-600 text-white text-[11px] font-black tabular-nums">
                                <Clock className="w-3 h-3" /> {timeStr}
                              </span>
                              <span
                                className={cn(
                                  'px-2 py-0.5 rounded-lg text-[10px] font-black border',
                                  statusBadge.className
                                )}
                              >
                                {statusBadge.label}
                              </span>
                              {priority && (
                                <span
                                  className={cn(
                                    'px-2 py-0.5 rounded-lg text-[10px] font-black uppercase border',
                                    priority === 'high'
                                      ? 'bg-rose-50 text-rose-700 border-rose-200'
                                      : priority === 'medium'
                                      ? 'bg-amber-50 text-amber-700 border-amber-200'
                                      : 'bg-slate-50 text-slate-600 border-slate-200'
                                  )}
                                >
                                  {priority === 'high' ? 'VIP / High' : priority === 'medium' ? 'Med' : 'Low'}
                                </span>
                              )}
                            </div>
                            <h5 className="text-sm font-black text-slate-900 truncate">
                              {reg.fullName}
                            </h5>
                            <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500 font-medium mt-0.5">
                              {reg.phoneNumber && (
                                <a
                                  href={`tel:${reg.phoneNumber}`}
                                  className="inline-flex items-center gap-1 text-indigo-600 hover:underline font-bold"
                                >
                                  <Phone className="w-3 h-3" /> {reg.phoneNumber}
                                </a>
                              )}
                              <span className="inline-flex items-center gap-1">
                                <Users className="w-3 h-3" /> {reg.passengerCount || 1} คน
                              </span>
                              {typeof reg.baggageCount === 'number' && reg.baggageCount > 0 && (
                                <span className="inline-flex items-center gap-1">
                                  <Luggage className="w-3 h-3" /> {reg.baggageCount} ใบ
                                </span>
                              )}
                            </div>
                          </div>

                          {/* Cost Status Pill */}
                          <div className="shrink-0 text-right">
                            {costStatus === 'confirmed' ? (
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-emerald-100 text-emerald-800 border border-emerald-200 text-[11px] font-black">
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                ฿{(reg.estimatedCost || 0).toLocaleString()}
                              </span>
                            ) : costStatus === 'quoted' || costStatus === 'negotiating' ? (
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-indigo-100 text-indigo-800 border border-indigo-200 text-[11px] font-black">
                                <Banknote className="w-3.5 h-3.5" />
                                ฿{(reg.estimatedCost || 0).toLocaleString()}
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-amber-100 text-amber-800 border border-amber-200 text-[11px] font-black">
                                <Sparkles className="w-3 h-3" />
                                รอเสนอราคา
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Route Summary */}
                        <div className="rounded-xl bg-slate-50 border border-slate-100 p-2.5 space-y-1 text-xs">
                          <div className="flex items-start gap-2">
                            <MapPin className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                            <span className="font-bold text-slate-700 leading-snug">
                              รับ: {reg.pickupPoint || reg.pickupAddress || '-'}
                            </span>
                          </div>
                          <div className="flex items-start gap-2">
                            <MapPin className="w-3.5 h-3.5 text-rose-600 shrink-0 mt-0.5" />
                            <span className="font-bold text-slate-900 leading-snug">
                              ส่ง: {reg.destination || reg.destinationAddress || '-'}
                              {(reg.additionalDropPoints?.length || 0) > 0 && (
                                <span className="ml-1.5 text-[10px] text-indigo-600 font-black">
                                  (+{reg.additionalDropPoints!.length} จุดส่งเพิ่ม)
                                </span>
                              )}
                            </span>
                          </div>
                          {(reg.driverName || reg.vehicleAssigned) && (
                            <div className="flex items-center gap-2 pt-1 text-[11px] text-slate-600 font-semibold">
                              <Car className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                              <span>
                                {[reg.driverName, reg.vehicleAssigned].filter(Boolean).join(' • ')}
                              </span>
                            </div>
                          )}
                        </div>

                        {/* Latest Chat / Plan Status */}
                        {(reg.lastChatMessage || (reg.planStatus && reg.planStatus !== 'none')) && (
                          <div className="space-y-1.5">
                            {reg.lastChatMessage && (
                              <div className="px-2.5 py-1.5 rounded-xl bg-indigo-50/70 border border-indigo-100 text-[11px] text-indigo-900 flex items-start gap-1.5">
                                <MessageSquare className="w-3.5 h-3.5 text-indigo-600 shrink-0 mt-0.5" />
                                <span className="line-clamp-2 font-medium">
                                  แชทล่าสุด: "{reg.lastChatMessage}"
                                </span>
                              </div>
                            )}
                            {reg.planStatus && reg.planStatus !== 'none' && (
                              <div className="flex items-center gap-1.5">
                                <span
                                  className={cn(
                                    'inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-black border',
                                    planMeta.badgeClass
                                  )}
                                >
                                  <RouteIcon className="w-3 h-3" /> {planMeta.label}
                                </span>
                              </div>
                            )}
                          </div>
                        )}

                        {/* Direct Actions: Chat & Quote / Trip Plan / Review */}
                        <div className="pt-1 flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onOpenChatCost(reg)}
                            className="flex-1 min-w-[170px] py-2 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black flex items-center justify-center gap-1.5 shadow-sm transition-all cursor-pointer"
                          >
                            <MessageSquare className="w-3.5 h-3.5" />
                            คุยงาน / นัดหมาย &amp; เสนอราคา
                          </button>

                          <button
                            type="button"
                            onClick={() => onOpenTripPlan(reg)}
                            className="py-2 px-2.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-xs font-bold flex items-center gap-1 transition-all cursor-pointer"
                            title="ดูแผนที่และแผนการเดินทาง"
                          >
                            <RouteIcon className="w-3.5 h-3.5" />
                            แผน
                          </button>

                          <button
                            type="button"
                            onClick={() => onOpenReview(reg)}
                            className="py-2 px-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 text-xs font-bold flex items-center gap-1 transition-all cursor-pointer"
                            title="ตรวจสอบรายละเอียดและจัดรถ"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            จัดรถ
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
