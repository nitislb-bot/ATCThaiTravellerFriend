import React, { useMemo, useRef, useState } from 'react';
import {
  Calendar,
  CalendarCheck,
  Car,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Edit3,
  Loader2,
  MapPin,
  Phone,
  Route as RouteIcon,
  Search,
  UserCheck,
  Users,
  X,
  XCircle,
  AlertTriangle,
} from 'lucide-react';
import { format, parseISO, isValid } from 'date-fns';
import { th } from 'date-fns/locale';
import {
  Driver,
  DriverAvailabilitySlot,
  DriverAvailabilityStatus,
  Registration,
  UserProfile,
  Vehicle,
} from '../types';
import { cn } from '../lib/utils';
import {
  addDaysToDateKey,
  doesRegMatchDriver,
  getDriverAvailabilityForDate,
  getRegDateKey,
  toLocalDateKey,
} from '../lib/driverAvailability';
import Modal from './Modal';

interface DriverScheduleBoardProps {
  mode: 'admin' | 'driver';
  drivers: Driver[];
  vehicles: Vehicle[];
  userProfiles?: UserProfile[];
  availabilitySlots: DriverAvailabilitySlot[];
  registrations: Registration[];
  onSaveAvailability: (params: {
    driver: Driver;
    matchedUid?: string | null;
    date: string;
    status: DriverAvailabilityStatus;
    note?: string | null;
  }) => Promise<void>;
  onBulkSaveAvailability?: (params: {
    driver: Driver;
    matchedUid?: string | null;
    dates: string[];
    status: DriverAvailabilityStatus;
    note?: string | null;
  }) => Promise<void>;
  onClearAvailability?: (slot: DriverAvailabilitySlot) => Promise<void>;
  onAssignTicketToDriver?: (ticketId: string, driverId: string) => Promise<void>;
  onOpenTripPlan?: (reg: Registration) => void;
  canEditAvailability?: boolean;
  isQuotaExceeded?: boolean;
}

const DRIVER_NOTE_PRESETS_AVAILABLE = [
  'ว่างทั้งวัน ไม่มีงานอื่น พร้อมรับงาน ATC',
  'รับงานได้ตลอดวัน (ในเมือง/ต่างจังหวัด)',
  'พร้อมสแตนด์บายช่วงเช้า–บ่าย',
];

const DRIVER_NOTE_PRESETS_BUSY = [
  'ติดงานเหมาภายนอก',
  'นำรถเข้าศูนย์ / ตรวจเช็คระยะ',
  'วันหยุดพักผ่อนประจำสัปดาห์',
  'ติดภารกิจส่วนตัวทั้งวัน',
];

function formatThaiDayHeader(dateKey: string) {
  try {
    const parsed = parseISO(dateKey);
    if (isValid(parsed)) {
      return {
        weekdayShort: format(parsed, 'EEE', { locale: th }),
        dayNum: format(parsed, 'd', { locale: th }),
        monthShort: format(parsed, 'MMM', { locale: th }),
        fullLabel: format(parsed, 'EEE d MMM yyyy', { locale: th }),
        isWeekend: parsed.getDay() === 0 || parsed.getDay() === 6,
      };
    }
  } catch {
    // ignore
  }
  return {
    weekdayShort: '',
    dayNum: dateKey.slice(-2),
    monthShort: '',
    fullLabel: dateKey,
    isWeekend: false,
  };
}

export default function DriverScheduleBoard({
  mode,
  drivers,
  vehicles,
  userProfiles = [],
  availabilitySlots,
  registrations,
  onSaveAvailability,
  onBulkSaveAvailability,
  onClearAvailability,
  onAssignTicketToDriver,
  onOpenTripPlan,
  canEditAvailability = true,
  isQuotaExceeded = false,
}: DriverScheduleBoardProps) {
  const todayKey = useMemo(() => toLocalDateKey(new Date()), []);
  const [anchorDate, setAnchorDate] = useState<string>(todayKey);
  const [focusDate, setFocusDate] = useState<string>(todayKey);
  const [horizonDays, setHorizonDays] = useState<7 | 14 | 30>(14);
  const [driverSearch, setDriverSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'available' | 'busy' | 'assigned' | 'unset'>('all');
  const [routeFilter, setRouteFilter] = useState<string>('all');

  const [activeAssignTicketId, setActiveAssignTicketId] = useState<string | null>(null);
  const [assigningPairKey, setAssigningPairKey] = useState<string | null>(null);
  const [savingCellKey, setSavingCellKey] = useState<string | null>(null);

  // Cell inspector modal (Admin or Driver detailed edit)
  const [inspectedCell, setInspectedCell] = useState<{
    driver: Driver;
    matchedUid?: string | null;
    dateKey: string;
  } | null>(null);
  const [modalNote, setModalNote] = useState('');
  const [modalStatus, setModalStatus] = useState<DriverAvailabilityStatus>('available');

  // Driver bulk multi-select state
  const [bulkMode, setBulkMode] = useState(false);
  const [selectedBulkDates, setSelectedBulkDates] = useState<string[]>([]);
  const [bulkNote, setBulkNote] = useState('');
  const [isBulkSaving, setIsBulkSaving] = useState(false);

  // Busy override confirmation when admin assigns a busy driver
  const [busyOverrideConfirm, setBusyOverrideConfirm] = useState<{
    ticket: Registration;
    driver: Driver;
    busyNote?: string | null;
  } | null>(null);

  const horizontalScrollRef = useRef<HTMLDivElement | null>(null);

  const dateColumns = useMemo(() => {
    const cols: string[] = [];
    for (let i = 0; i < horizonDays; i += 1) {
      cols.push(addDaysToDateKey(anchorDate, i));
    }
    return cols;
  }, [anchorDate, horizonDays]);

  const profileUidByEmail = useMemo(() => {
    const map = new Map<string, string>();
    userProfiles.forEach((p) => {
      if (p.email && p.uid) {
        map.set(p.email.trim().toLowerCase(), p.uid);
      }
    });
    return map;
  }, [userProfiles]);

  const getMatchedUidForDriver = (driver: Driver): string | null => {
    if (driver.email) {
      const fromEmail = profileUidByEmail.get(driver.email.trim().toLowerCase());
      if (fromEmail) return fromEmail;
    }
    const direct = userProfiles.find((p) => p.uid === driver.id || p.driverId === driver.id);
    return direct?.uid || null;
  };

  const allRoutes = useMemo(() => {
    const set = new Set<string>();
    drivers.forEach((d) => {
      (d.assignedDestinations || []).forEach((r) => r && set.add(r));
      if (d.assignedDestination) set.add(d.assignedDestination);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [drivers]);

  // Unassigned / awaiting re-assign tickets
  const unassignedTickets = useMemo(() => {
    return registrations
      .filter((r) => {
        if (r.status === 'completed' || r.status === 'cancelled' || r.status === 'rejected') {
          return false;
        }
        const noDriver =
          !r.driverId ||
          !r.driverName ||
          r.driverName === 'No Driver' ||
          r.status === 'driver_rejected';
        return noDriver;
      })
      .sort((a, b) => {
        const dA = getRegDateKey(a.travelDate);
        const dB = getRegDateKey(b.travelDate);
        if (dA !== dB) return dA.localeCompare(dB);
        return (a.pickupTime || '').localeCompare(b.pickupTime || '');
      });
  }, [registrations]);

  const activeAssignTicket = useMemo(
    () => unassignedTickets.find((t) => t.id === activeAssignTicketId) || null,
    [unassignedTickets, activeAssignTicketId]
  );

  const activeAssignDateKey = useMemo(
    () => (activeAssignTicket ? getRegDateKey(activeAssignTicket.travelDate) : ''),
    [activeAssignTicket]
  );

  // Driver matrix rows with precomputed stats for focusDate & visible horizon
  const driverRows = useMemo(() => {
    return drivers
      .map((driver) => {
        const matchedUid = getMatchedUidForDriver(driver);
        const vehicle = vehicles.find((v) => v.id === driver.assignedVehicleId);
        const driverRoutes =
          driver.assignedDestinations && driver.assignedDestinations.length > 0
            ? driver.assignedDestinations
            : driver.assignedDestination
            ? [driver.assignedDestination]
            : [];

        const driverRegs = registrations.filter((r) => doesRegMatchDriver(r, driver, matchedUid));
        const regsByDate = new Map<string, Registration[]>();
        driverRegs.forEach((r) => {
          const dk = getRegDateKey(r.travelDate);
          if (!dk) return;
          const list = regsByDate.get(dk) || [];
          list.push(r);
          regsByDate.set(dk, list);
        });
        regsByDate.forEach((list) => {
          list.sort((a, b) => (a.pickupTime || '').localeCompare(b.pickupTime || ''));
        });

        let availableCountInWindow = 0;
        let busyCountInWindow = 0;
        let tripCountInWindow = 0;
        dateColumns.forEach((dk) => {
          const slot = getDriverAvailabilityForDate(driver, dk, availabilitySlots, matchedUid);
          if (slot?.status === 'available') availableCountInWindow += 1;
          else if (slot?.status === 'busy') busyCountInWindow += 1;
          tripCountInWindow += (regsByDate.get(dk) || []).length;
        });

        const focusSlot = getDriverAvailabilityForDate(driver, focusDate, availabilitySlots, matchedUid);
        const focusTrips = regsByDate.get(focusDate) || [];

        return {
          driver,
          matchedUid,
          vehicle,
          driverRoutes,
          regsByDate,
          availableCountInWindow,
          busyCountInWindow,
          tripCountInWindow,
          focusSlot,
          focusTrips,
        };
      })
      .filter((row) => {
        if (driverSearch.trim()) {
          const q = driverSearch.trim().toLowerCase();
          const hitName = row.driver.name.toLowerCase().includes(q);
          const hitPhone = (row.driver.phone || '').toLowerCase().includes(q);
          const hitEmail = (row.driver.email || '').toLowerCase().includes(q);
          const hitPlate = (row.vehicle?.plateNumber || '').toLowerCase().includes(q);
          const hitRoute = row.driverRoutes.some((rt) => rt.toLowerCase().includes(q));
          if (!hitName && !hitPhone && !hitEmail && !hitPlate && !hitRoute) return false;
        }
        if (routeFilter !== 'all' && !row.driverRoutes.includes(routeFilter)) {
          return false;
        }
        if (statusFilter === 'available' && row.focusSlot?.status !== 'available') return false;
        if (statusFilter === 'busy' && row.focusSlot?.status !== 'busy') return false;
        if (statusFilter === 'assigned' && row.focusTrips.length === 0) return false;
        if (statusFilter === 'unset' && row.focusSlot) return false;
        return true;
      })
      .sort((a, b) => {
        // When assigning a ticket on a specific date, surface available drivers first
        const checkDate = activeAssignDateKey || focusDate;
        const aSlot = getDriverAvailabilityForDate(a.driver, checkDate, availabilitySlots, a.matchedUid);
        const bSlot = getDriverAvailabilityForDate(b.driver, checkDate, availabilitySlots, b.matchedUid);
        const rank = (s: DriverAvailabilitySlot | null) =>
          s?.status === 'available' ? 0 : !s ? 1 : 2;
        const rDiff = rank(aSlot) - rank(bSlot);
        if (rDiff !== 0) return rDiff;
        return a.driver.name.localeCompare(b.driver.name);
      });
  }, [
    drivers,
    vehicles,
    registrations,
    availabilitySlots,
    dateColumns,
    focusDate,
    driverSearch,
    routeFilter,
    statusFilter,
    activeAssignDateKey,
    profileUidByEmail,
    userProfiles,
  ]);

  // Focus date summary metrics
  const focusSummary = useMemo(() => {
    let available = 0;
    let busy = 0;
    let assigned = 0;
    let unset = 0;
    drivers.forEach((driver) => {
      const matchedUid = getMatchedUidForDriver(driver);
      const slot = getDriverAvailabilityForDate(driver, focusDate, availabilitySlots, matchedUid);
      const hasTrips = registrations.some(
        (r) => getRegDateKey(r.travelDate) === focusDate && doesRegMatchDriver(r, driver, matchedUid)
      );
      if (hasTrips) assigned += 1;
      if (slot?.status === 'available') available += 1;
      else if (slot?.status === 'busy') busy += 1;
      else unset += 1;
    });
    return { available, busy, assigned, unset };
  }, [drivers, focusDate, availabilitySlots, registrations, profileUidByEmail, userProfiles]);

  const scrollHorizontalBy = (delta: number) => {
    if (!horizontalScrollRef.current) return;
    horizontalScrollRef.current.scrollBy({ left: delta, behavior: 'smooth' });
  };

  const handleSelectTicketToAssign = (ticket: Registration) => {
    if (!ticket.id) return;
    if (activeAssignTicketId === ticket.id) {
      setActiveAssignTicketId(null);
      return;
    }
    setActiveAssignTicketId(ticket.id);
    const ticketDateKey = getRegDateKey(ticket.travelDate);
    if (ticketDateKey) {
      setFocusDate(ticketDateKey);
      if (!dateColumns.includes(ticketDateKey)) {
        setAnchorDate(addDaysToDateKey(ticketDateKey, -1));
      }
    }
  };

  const executeAssignTicket = async (ticket: Registration, driver: Driver) => {
    if (!ticket.id || !driver.id || !onAssignTicketToDriver || isQuotaExceeded) return;
    const key = `${ticket.id}:${driver.id}`;
    setAssigningPairKey(key);
    try {
      await onAssignTicketToDriver(ticket.id, driver.id);
      if (activeAssignTicketId === ticket.id) {
        setActiveAssignTicketId(null);
      }
      setBusyOverrideConfirm(null);
    } finally {
      setAssigningPairKey(null);
    }
  };

  const handleAssignWithAvailabilityCheck = (
    ticket: Registration,
    driver: Driver,
    slot: DriverAvailabilitySlot | null
  ) => {
    if (slot?.status === 'busy') {
      setBusyOverrideConfirm({ ticket, driver, busyNote: slot.note });
      return;
    }
    void executeAssignTicket(ticket, driver);
  };

  const openCellInspector = (driver: Driver, matchedUid: string | null, dateKey: string) => {
    const slot = getDriverAvailabilityForDate(driver, dateKey, availabilitySlots, matchedUid);
    setModalStatus(slot?.status || 'available');
    setModalNote(slot?.note || '');
    setInspectedCell({ driver, matchedUid, dateKey });
  };

  const handleQuickDriverToggle = async (
    driver: Driver,
    matchedUid: string | null,
    dateKey: string,
    status: DriverAvailabilityStatus,
    note?: string | null
  ) => {
    if (isQuotaExceeded) return;
    const cellKey = `${driver.id || 'driver'}:${dateKey}`;
    setSavingCellKey(cellKey);
    try {
      await onSaveAvailability({ driver, matchedUid, date: dateKey, status, note });
    } finally {
      setSavingCellKey(null);
    }
  };

  const handleSaveInspectedCell = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inspectedCell || isQuotaExceeded) return;
    const cellKey = `${inspectedCell.driver.id || 'driver'}:${inspectedCell.dateKey}`;
    setSavingCellKey(cellKey);
    try {
      await onSaveAvailability({
        driver: inspectedCell.driver,
        matchedUid: inspectedCell.matchedUid,
        date: inspectedCell.dateKey,
        status: modalStatus,
        note: modalNote.trim() || null,
      });
      setInspectedCell(null);
    } finally {
      setSavingCellKey(null);
    }
  };

  const toggleBulkDate = (dateKey: string) => {
    setSelectedBulkDates((prev) =>
      prev.includes(dateKey) ? prev.filter((d) => d !== dateKey) : [...prev, dateKey]
    );
  };

  const handleApplyBulkStatus = async (status: DriverAvailabilityStatus) => {
    if (!onBulkSaveAvailability || drivers.length === 0 || selectedBulkDates.length === 0 || isQuotaExceeded) {
      return;
    }
    const targetDriver = drivers[0];
    const matchedUid = getMatchedUidForDriver(targetDriver);
    setIsBulkSaving(true);
    try {
      await onBulkSaveAvailability({
        driver: targetDriver,
        matchedUid,
        dates: selectedBulkDates,
        status,
        note: bulkNote.trim() || null,
      });
      setSelectedBulkDates([]);
      setBulkNote('');
      setBulkMode(false);
    } finally {
      setIsBulkSaving(false);
    }
  };

  // ==========================================
  // DRIVER SELF-SERVICE HORIZONTAL SCHEDULE VIEW
  // ==========================================
  if (mode === 'driver') {
    const row = driverRows[0];
    const driver = row?.driver || drivers[0];

    if (!driver) {
      return (
        <div className="bg-white p-10 rounded-2xl border border-slate-200 text-center space-y-2">
          <Calendar className="w-8 h-8 text-slate-300 mx-auto" />
          <p className="text-sm font-bold text-slate-700">ยังไม่มีข้อมูลบัญชีไดรเวอร์สำหรับแสดงตารางงาน</p>
          <p className="text-xs text-slate-500">โปรดติดต่อ Admin Logistics หากคุณได้รับสิทธิ์คนขับแล้ว</p>
        </div>
      );
    }

    const driverStats = dateColumns.reduce(
      (acc, dk) => {
        const slot = getDriverAvailabilityForDate(driver, dk, availabilitySlots, row?.matchedUid);
        const dayTrips = row?.regsByDate.get(dk) || [];
        if (slot?.status === 'available') acc.available += 1;
        else if (slot?.status === 'busy') acc.busy += 1;
        else acc.unset += 1;
        if (dayTrips.length > 0) acc.assignedDays += 1;
        acc.totalTrips += dayTrips.length;
        return acc;
      },
      { available: 0, busy: 0, unset: 0, assignedDays: 0, totalTrips: 0 }
    );

    return (
      <div className="space-y-5">
        {/* Top Guidance & Controls */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-5">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="space-y-1">
              <h3 className="text-lg sm:text-xl font-bold text-slate-900 tracking-tight">
                ตารางเวลาและความพร้อมรับงาน ATC (My Availability &amp; Schedule)
              </h3>
              <p className="text-xs sm:text-sm text-slate-600 max-w-2xl leading-relaxed">
                อัปเดตวันที่คุณไม่มีงานจากที่อื่นเป็น <span className="font-bold text-emerald-700">พร้อมรับงาน ATC</span> หรือแจ้ง{' '}
                <span className="font-bold text-rose-700">ไม่ว่าง</span> เพื่อให้ทีมแอดมิน ATC มอนิเตอร์และมอบหมายงานได้ตรงตามวันที่สะดวก
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                {([7, 14, 30] as const).map((days) => (
                  <button
                    key={days}
                    type="button"
                    onClick={() => setHorizonDays(days)}
                    className={cn(
                      'px-3 py-1.5 text-xs font-bold rounded-md transition-colors whitespace-nowrap shrink-0',
                      horizonDays === days
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    )}
                  >
                    {days} วัน
                  </button>
                ))}
              </div>

              {onBulkSaveAvailability && canEditAvailability && (
                <button
                  type="button"
                  onClick={() => {
                    setBulkMode((v) => !v);
                    setSelectedBulkDates([]);
                  }}
                  className={cn(
                    'px-3.5 py-2 rounded-lg text-xs font-bold border transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5',
                    bulkMode
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  )}
                >
                  <CalendarCheck className="w-3.5 h-3.5" />
                  {bulkMode ? 'ปิดโหมดเลือกหลายวัน' : 'เลือกหลายวันพร้อมกัน'}
                </button>
              )}
            </div>
          </div>

          {/* 4-column Tabular KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 border border-slate-200 rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-slate-200 bg-slate-50/50">
            <div className="p-3.5 sm:p-4">
              <p className="text-xs font-medium text-slate-500">พร้อมรับงาน ATC ({horizonDays} วัน)</p>
              <p className="text-2xl font-bold text-emerald-700 tabular-nums mt-1">{driverStats.available} วัน</p>
            </div>
            <div className="p-3.5 sm:p-4">
              <p className="text-xs font-medium text-slate-500">แจ้งไม่ว่าง / ติดงานอื่น</p>
              <p className="text-2xl font-bold text-rose-700 tabular-nums mt-1">{driverStats.busy} วัน</p>
            </div>
            <div className="p-3.5 sm:p-4">
              <p className="text-xs font-medium text-slate-500">งาน ATC ที่ได้รับมอบหมาย</p>
              <p className="text-2xl font-bold text-indigo-700 tabular-nums mt-1">
                {driverStats.totalTrips} งาน <span className="text-xs font-medium text-slate-500">({driverStats.assignedDays} วัน)</span>
              </p>
            </div>
            <div className="p-3.5 sm:p-4">
              <p className="text-xs font-medium text-slate-500">วันที่ยังไม่ได้อัปเดต</p>
              <p className="text-2xl font-bold text-amber-700 tabular-nums mt-1">{driverStats.unset} วัน</p>
            </div>
          </div>

          {/* Date Stepper & Horizontal Track Scroll Controls */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setAnchorDate(addDaysToDateKey(anchorDate, -7))}
                className="px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 flex items-center gap-1 whitespace-nowrap shrink-0"
              >
                <ChevronLeft className="w-3.5 h-3.5" /> 7 วันก่อนหน้า
              </button>
              <button
                type="button"
                onClick={() => setAnchorDate(todayKey)}
                className="px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-indigo-700 whitespace-nowrap shrink-0"
              >
                วันนี้
              </button>
              <button
                type="button"
                onClick={() => setAnchorDate(addDaysToDateKey(anchorDate, 7))}
                className="px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 flex items-center gap-1 whitespace-nowrap shrink-0"
              >
                7 วันถัดไป <ChevronRight className="w-3.5 h-3.5" />
              </button>
              <input
                type="date"
                value={anchorDate}
                onChange={(e) => e.target.value && setAnchorDate(e.target.value)}
                aria-label="เลือกวันเริ่มต้นตาราง"
                className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-bold text-slate-700 tabular-nums outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => scrollHorizontalBy(-440)}
                className="px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 flex items-center gap-1 whitespace-nowrap shrink-0"
                title="เลื่อนดูวันก่อนหน้าในแนวนอน"
              >
                <ChevronLeft className="w-3.5 h-3.5" /> เลื่อนซ้าย
              </button>
              <button
                type="button"
                onClick={() => scrollHorizontalBy(440)}
                className="px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 flex items-center gap-1 whitespace-nowrap shrink-0"
                title="เลื่อนดูวันถัดไปในแนวนอน"
              >
                เลื่อนขวา <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Bulk Multi-select Toolbar */}
          {bulkMode && onBulkSaveAvailability && (
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="space-y-1">
                <p className="text-xs font-bold text-slate-900">
                  เลือกวันที่ต้องการอัปเดตพร้อมกัน: <span className="text-indigo-700 tabular-nums">{selectedBulkDates.length} วัน</span>
                </p>
                <p className="text-[11px] text-slate-500">
                  คลิกที่การ์ดวันด้านล่างเพื่อเลือกหลายวัน แล้วกดปุ่มกำหนดสถานะด้านขวา
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={bulkNote}
                  onChange={(e) => setBulkNote(e.target.value)}
                  maxLength={200}
                  placeholder="หมายเหตุเพิ่มเติม (ไม่บังคับ)..."
                  className="px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs text-slate-800 w-56 outline-none focus:ring-2 focus:ring-indigo-500"
                />
                <button
                  type="button"
                  disabled={selectedBulkDates.length === 0 || isBulkSaving || isQuotaExceeded}
                  onClick={() => handleApplyBulkStatus('available')}
                  className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  {isBulkSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                  พร้อมรับงาน ATC ({selectedBulkDates.length})
                </button>
                <button
                  type="button"
                  disabled={selectedBulkDates.length === 0 || isBulkSaving || isQuotaExceeded}
                  onClick={() => handleApplyBulkStatus('busy')}
                  className="px-3.5 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  {isBulkSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <XCircle className="w-3.5 h-3.5" />}
                  ไม่ว่าง ({selectedBulkDates.length})
                </button>
              </div>
            </div>
          )}

          {/* Horizontal Day-by-Day Scrollable Track */}
          <div
            ref={horizontalScrollRef}
            className="flex gap-3 overflow-x-auto pb-3 pt-1 snap-x snap-mandatory thin-scrollbar"
          >
            {dateColumns.map((dk) => {
              const info = formatThaiDayHeader(dk);
              const isTodayDate = dk === todayKey;
              const slot = getDriverAvailabilityForDate(driver, dk, availabilitySlots, row?.matchedUid);
              const dayTrips = row?.regsByDate.get(dk) || [];
              const cellKey = `${driver.id || 'driver'}:${dk}`;
              const isSaving = savingCellKey === cellKey;
              const isBulkSelected = selectedBulkDates.includes(dk);

              return (
                <div
                  key={dk}
                  onClick={() => {
                    if (bulkMode) toggleBulkDate(dk);
                  }}
                  className={cn(
                    'min-w-[235px] w-[235px] shrink-0 snap-start rounded-xl border p-4 flex flex-col justify-between gap-3 transition-colors',
                    bulkMode && 'cursor-pointer',
                    isBulkSelected
                      ? 'border-indigo-600 bg-indigo-50/40 ring-2 ring-indigo-500/20'
                      : slot?.status === 'available'
                      ? 'border-emerald-200 bg-emerald-50/35'
                      : slot?.status === 'busy'
                      ? 'border-rose-200 bg-rose-50/35'
                      : isTodayDate
                      ? 'border-indigo-300 bg-white'
                      : 'border-slate-200 bg-white'
                  )}
                >
                  <div className="space-y-3">
                    {/* Day header */}
                    <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-slate-200/80">
                      <div>
                        <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
                          <span>{info.weekdayShort}</span>
                          {isTodayDate && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-bold text-indigo-700">วันนี้</span>
                            </>
                          )}
                        </div>
                        <p className="text-base font-bold text-slate-900 tabular-nums mt-0.5">
                          {info.dayNum} {info.monthShort}
                        </p>
                      </div>

                      {bulkMode ? (
                        <div
                          className={cn(
                            'w-6 h-6 rounded-md border flex items-center justify-center shrink-0',
                            isBulkSelected
                              ? 'bg-indigo-600 border-indigo-600 text-white'
                              : 'bg-white border-slate-300 text-transparent'
                          )}
                        >
                          <Check className="w-3.5 h-3.5" />
                        </div>
                      ) : (
                        <span className="text-[11px] font-medium text-slate-500 tabular-nums">
                          {dayTrips.length > 0 ? `${dayTrips.length} งาน ATC` : 'ไม่มีคิว ATC'}
                        </span>
                      )}
                    </div>

                    {/* Availability Status Indicator */}
                    <div
                      className={cn(
                        'px-2.5 py-2 rounded-lg border text-xs font-bold flex items-center gap-1.5',
                        slot?.status === 'available'
                          ? 'bg-emerald-100/80 border-emerald-200 text-emerald-900'
                          : slot?.status === 'busy'
                          ? 'bg-rose-100/80 border-rose-200 text-rose-900'
                          : 'bg-slate-100 border-slate-200 text-slate-600'
                      )}
                    >
                      {slot?.status === 'available' ? (
                        <>
                          <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                          <span>พร้อมรับงาน ATC</span>
                        </>
                      ) : slot?.status === 'busy' ? (
                        <>
                          <XCircle className="w-4 h-4 text-rose-700 shrink-0" />
                          <span>ไม่ว่าง / ติดงานอื่น</span>
                        </>
                      ) : (
                        <>
                          <Clock className="w-4 h-4 text-slate-500 shrink-0" />
                          <span>รอคุณอัปเดตสถานะ</span>
                        </>
                      )}
                    </div>

                    {slot?.note && (
                      <p className="text-xs text-slate-700 bg-white/80 border border-slate-200/80 rounded-lg px-2.5 py-1.5 line-clamp-2">
                        {slot.note}
                      </p>
                    )}

                    {/* Assigned ATC Jobs on this date */}
                    {dayTrips.length > 0 && (
                      <div className="space-y-1.5 pt-1">
                        <p className="text-[11px] font-bold text-slate-600">งาน ATC ที่ได้รับมอบหมาย</p>
                        <div className="space-y-1.5 max-h-32 overflow-y-auto">
                          {dayTrips.map((trip) => (
                            <div
                              key={trip.id}
                              onClick={(e) => {
                                e.stopPropagation();
                                if (onOpenTripPlan) onOpenTripPlan(trip);
                              }}
                              className={cn(
                                'p-2 rounded-lg bg-indigo-50/80 border border-indigo-200/80 text-xs space-y-0.5',
                                onOpenTripPlan && 'cursor-pointer hover:bg-indigo-100/80'
                              )}
                            >
                              <div className="flex items-center justify-between gap-1 font-bold text-indigo-950">
                                <span className="tabular-nums">{trip.pickupTime || '--:--'}</span>
                                <span className="truncate">{trip.fullName}</span>
                              </div>
                              <p className="text-[11px] text-indigo-800 truncate">
                                {trip.pickupPoint} → {trip.destination}
                              </p>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Driver Availability Actions */}
                  {!bulkMode && canEditAvailability && (
                    <div className="space-y-2 pt-2 border-t border-slate-200/70">
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          disabled={isSaving || isQuotaExceeded}
                          onClick={() =>
                            handleQuickDriverToggle(driver, row?.matchedUid || null, dk, 'available', slot?.note)
                          }
                          className={cn(
                            'py-2 px-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1 transition-colors border',
                            slot?.status === 'available'
                              ? 'bg-emerald-600 text-white border-emerald-600'
                              : 'bg-white text-emerald-800 border-emerald-200 hover:bg-emerald-50'
                          )}
                        >
                          {isSaving ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          )}
                          <span>ว่าง</span>
                        </button>
                        <button
                          type="button"
                          disabled={isSaving || isQuotaExceeded}
                          onClick={() =>
                            handleQuickDriverToggle(driver, row?.matchedUid || null, dk, 'busy', slot?.note)
                          }
                          className={cn(
                            'py-2 px-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1 transition-colors border',
                            slot?.status === 'busy'
                              ? 'bg-rose-600 text-white border-rose-600'
                              : 'bg-white text-rose-800 border-rose-200 hover:bg-rose-50'
                          )}
                        >
                          {isSaving ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <XCircle className="w-3.5 h-3.5 shrink-0" />
                          )}
                          <span>ไม่ว่าง</span>
                        </button>
                      </div>
                      <button
                        type="button"
                        disabled={isSaving || isQuotaExceeded}
                        onClick={() => openCellInspector(driver, row?.matchedUid || null, dk)}
                        className="w-full py-1.5 px-2.5 rounded-lg bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200 text-[11px] font-bold flex items-center justify-center gap-1.5 transition-colors"
                      >
                        <Edit3 className="w-3 h-3" />
                        <span>{slot?.note ? 'แก้ไขหมายเหตุ' : 'ระบุรายละเอียด / หมายเหตุ'}</span>
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Driver Cell Note / Status Editor Modal */}
        <Modal
          isOpen={!!inspectedCell}
          onClose={() => setInspectedCell(null)}
          title={
            inspectedCell
              ? `อัปเดตสถานะวันที่ ${formatThaiDayHeader(inspectedCell.dateKey).fullLabel}`
              : 'อัปเดตสถานะความพร้อม'
          }
          type="info"
          showCancel={false}
          showFooter={false}
        >
          {inspectedCell && (
            <form onSubmit={handleSaveInspectedCell} className="space-y-4 text-left pt-1">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setModalStatus('available')}
                  className={cn(
                    'py-2.5 px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 transition-colors',
                    modalStatus === 'available'
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-emerald-50'
                  )}
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>พร้อมรับงาน ATC</span>
                </button>
                <button
                  type="button"
                  onClick={() => setModalStatus('busy')}
                  className={cn(
                    'py-2.5 px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 transition-colors',
                    modalStatus === 'busy'
                      ? 'bg-rose-600 text-white border-rose-600'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-rose-50'
                  )}
                >
                  <XCircle className="w-4 h-4" />
                  <span>ไม่ว่าง / ติดงานอื่น</span>
                </button>
              </div>

              <div className="space-y-2">
                <label className="text-xs font-bold text-slate-700 block">
                  หมายเหตุสำหรับทีม ATC (ไม่บังคับ)
                </label>
                <textarea
                  rows={2}
                  maxLength={200}
                  value={modalNote}
                  onChange={(e) => setModalNote(e.target.value)}
                  placeholder={
                    modalStatus === 'available'
                      ? 'เช่น ว่างทั้งวัน ไม่มีงานอื่น พร้อมรับงานรับส่ง...'
                      : 'เช่น ติดงานเหมาต่างจังหวัด หรือ รถเช็คระยะ...'
                  }
                  className="w-full p-3 rounded-xl border border-slate-200 text-xs text-slate-800 outline-none focus:ring-2 focus:ring-indigo-500"
                />
                <div className="flex flex-wrap gap-1.5">
                  {(modalStatus === 'available' ? DRIVER_NOTE_PRESETS_AVAILABLE : DRIVER_NOTE_PRESETS_BUSY).map(
                    (preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setModalNote(preset)}
                        className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-medium transition-colors"
                      >
                        {preset}
                      </button>
                    )
                  )}
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 pt-3 border-t border-slate-100">
                {(() => {
                  const existingSlot = getDriverAvailabilityForDate(
                    inspectedCell.driver,
                    inspectedCell.dateKey,
                    availabilitySlots,
                    inspectedCell.matchedUid
                  );
                  if (existingSlot && onClearAvailability) {
                    return (
                      <button
                        type="button"
                        onClick={async () => {
                          await onClearAvailability(existingSlot);
                          setInspectedCell(null);
                        }}
                        className="px-3 py-2 rounded-lg text-xs font-bold text-slate-600 hover:bg-slate-100"
                      >
                        ล้างสถานะ
                      </button>
                    );
                  }
                  return <span />;
                })()}
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setInspectedCell(null)}
                    className="px-4 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold"
                  >
                    ยกเลิก
                  </button>
                  <button
                    type="submit"
                    disabled={savingCellKey !== null || isQuotaExceeded}
                    className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"
                  >
                    {savingCellKey !== null ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
                    บันทึกสถานะ
                  </button>
                </div>
              </div>
            </form>
          )}
        </Modal>
      </div>
    );
  }

  // ==========================================
  // ADMIN HORIZONTAL MONITOR & DISPATCH MATRIX
  // ==========================================
  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-5">
      {/* Header Row */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div className="space-y-1">
          <h3 className="text-lg sm:text-xl font-bold text-slate-900 tracking-tight">
            มอนิเตอร์ตารางงานและความพร้อมไดรเวอร์รายวัน (Horizontal Driver Schedule)
          </h3>
          <p className="text-xs sm:text-sm text-slate-600">
            เลื่อนดูแนวนอนตามวันที่เพื่อตรวจสอบว่าไดรเวอร์คนใดแจ้ง <span className="font-bold text-emerald-700">พร้อมรับงาน ATC</span> หรือ{' '}
            <span className="font-bold text-rose-700">ไม่ว่าง</span> พร้อมเลือกมอบหมายงานได้จากตารางทันที
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {([7, 14, 30] as const).map((days) => (
              <button
                key={days}
                type="button"
                onClick={() => setHorizonDays(days)}
                className={cn(
                  'px-3 py-1.5 text-xs font-bold rounded-md transition-colors whitespace-nowrap shrink-0',
                  horizonDays === days
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                )}
              >
                {days} วัน
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setAnchorDate(addDaysToDateKey(anchorDate, -7))}
            className="px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 flex items-center gap-1 whitespace-nowrap shrink-0"
          >
            <ChevronLeft className="w-3.5 h-3.5" /> 7 วันก่อน
          </button>
          <button
            type="button"
            onClick={() => {
              setAnchorDate(todayKey);
              setFocusDate(todayKey);
            }}
            className="px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-indigo-700 whitespace-nowrap shrink-0"
          >
            วันนี้
          </button>
          <button
            type="button"
            onClick={() => setAnchorDate(addDaysToDateKey(anchorDate, 7))}
            className="px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 flex items-center gap-1 whitespace-nowrap shrink-0"
          >
            7 วันถัดไป <ChevronRight className="w-3.5 h-3.5" />
          </button>
          <input
            type="date"
            value={anchorDate}
            onChange={(e) => {
              if (e.target.value) {
                setAnchorDate(e.target.value);
                setFocusDate(e.target.value);
              }
            }}
            aria-label="เลือกวันที่เริ่มต้นตารางแนวนอน"
            className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-bold text-slate-700 tabular-nums outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>
      </div>

      {/* 4-Column Tabular Summary Strip for Focused Date */}
      <div className="grid grid-cols-2 lg:grid-cols-4 border border-slate-200 rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-slate-200 bg-slate-50/50">
        <div className="p-3.5 sm:p-4">
          <p className="text-xs font-medium text-slate-500">
            ว่างพร้อมรับ ATC ({formatThaiDayHeader(focusDate).dayNum} {formatThaiDayHeader(focusDate).monthShort})
          </p>
          <p className="text-2xl font-bold text-emerald-700 tabular-nums mt-1">{focusSummary.available} คน</p>
        </div>
        <div className="p-3.5 sm:p-4">
          <p className="text-xs font-medium text-slate-500">ไม่ว่าง / ติดงานอื่น</p>
          <p className="text-2xl font-bold text-rose-700 tabular-nums mt-1">{focusSummary.busy} คน</p>
        </div>
        <div className="p-3.5 sm:p-4">
          <p className="text-xs font-medium text-slate-500">มีคิวงาน ATC แล้ว</p>
          <p className="text-2xl font-bold text-indigo-700 tabular-nums mt-1">{focusSummary.assigned} คน</p>
        </div>
        <div className="p-3.5 sm:p-4">
          <p className="text-xs font-medium text-slate-500">ตั๋วรอมอบหมายคนขับ</p>
          <p className="text-2xl font-bold text-amber-700 tabular-nums mt-1">{unassignedTickets.length} งาน</p>
        </div>
      </div>

      {/* Unassigned Tickets Strip for 1-Click Assignment in Schedule */}
      {onAssignTicketToDriver && (
        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <UserCheck className="w-4 h-4 text-indigo-600 shrink-0" />
              <h4 className="text-xs sm:text-sm font-bold text-slate-900">
                งานที่ยังไม่มีคนขับ / รอมอบหมายในตาราง ({unassignedTickets.length})
              </h4>
            </div>
            {activeAssignTicket && (
              <div className="flex items-center gap-2 text-xs">
                <span className="font-bold text-indigo-700">
                  กำลังเลือกคนขับให้: {activeAssignTicket.fullName} ({getRegDateKey(activeAssignTicket.travelDate)}{' '}
                  {activeAssignTicket.pickupTime || ''})
                </span>
                <button
                  type="button"
                  onClick={() => setActiveAssignTicketId(null)}
                  className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-slate-600 hover:bg-slate-100 font-bold"
                >
                  ยกเลิก
                </button>
              </div>
            )}
          </div>

          {unassignedTickets.length === 0 ? (
            <p className="text-xs text-slate-500">ไม่มีตั๋วค้างมอบหมายคนขับในขณะนี้</p>
          ) : (
            <div className="flex gap-2.5 overflow-x-auto pb-1 thin-scrollbar">
              {unassignedTickets.slice(0, 20).map((ticket) => {
                const isSelected = ticket.id === activeAssignTicketId;
                const dKey = getRegDateKey(ticket.travelDate);
                const dInfo = formatThaiDayHeader(dKey);
                return (
                  <button
                    key={ticket.id}
                    type="button"
                    onClick={() => handleSelectTicketToAssign(ticket)}
                    className={cn(
                      'min-w-[230px] max-w-[260px] shrink-0 text-left p-3 rounded-xl border transition-colors space-y-1',
                      isSelected
                        ? 'bg-indigo-600 text-white border-indigo-600'
                        : 'bg-white text-slate-800 border-slate-200 hover:border-indigo-300'
                    )}
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px] font-bold">
                      <span className="tabular-nums">
                        {dInfo.dayNum} {dInfo.monthShort} · {ticket.pickupTime || 'ไม่ระบุเวลา'}
                      </span>
                      <span className={cn(isSelected ? 'text-indigo-100' : 'text-amber-700')}>
                        {ticket.status === 'driver_rejected' ? 'ปฏิเสธงาน' : 'รอคนขับ'}
                      </span>
                    </div>
                    <p className="text-xs font-bold truncate">{ticket.fullName}</p>
                    <p className={cn('text-[11px] truncate', isSelected ? 'text-indigo-100' : 'text-slate-500')}>
                      {ticket.pickupPoint} → {ticket.destination}
                    </p>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Search & Filters + Horizontal Scroll Buttons */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 flex-1">
          <div className="relative min-w-[220px] flex-1 max-w-xs">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={driverSearch}
              onChange={(e) => setDriverSearch(e.target.value)}
              placeholder="ค้นหาชื่อคนขับ, เบอร์, ทะเบียนรถ..."
              className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 bg-white text-xs text-slate-800 outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {[
              { id: 'all', label: 'ทั้งหมด' },
              { id: 'available', label: 'ว่างวันนี้ที่เลือก' },
              { id: 'assigned', label: 'มีงาน ATC' },
              { id: 'busy', label: 'ไม่ว่าง' },
              { id: 'unset', label: 'รออัปเดต' },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setStatusFilter(item.id as any)}
                className={cn(
                  'px-2.5 py-1.5 rounded-md text-xs font-bold transition-colors whitespace-nowrap shrink-0',
                  statusFilter === item.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                )}
              >
                {item.label}
              </button>
            ))}
          </div>

          {allRoutes.length > 0 && (
            <select
              value={routeFilter}
              onChange={(e) => setRouteFilter(e.target.value)}
              aria-label="กรองตามเส้นทางประจำ"
              className="px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-bold text-slate-700 outline-none focus:ring-2 focus:ring-indigo-500"
            >
              <option value="all">ทุกเส้นทางประจำ</option>
              {allRoutes.map((route) => (
                <option key={route} value={route}>
                  {route}
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => scrollHorizontalBy(-520)}
            className="px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 flex items-center gap-1 whitespace-nowrap shrink-0"
          >
            <ChevronLeft className="w-3.5 h-3.5" /> เลื่อนซ้าย
          </button>
          <button
            type="button"
            onClick={() => scrollHorizontalBy(520)}
            className="px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 flex items-center gap-1 whitespace-nowrap shrink-0"
          >
            เลื่อนขวา <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Horizontal Timeline Matrix Table */}
      <div
        ref={horizontalScrollRef}
        className="overflow-x-auto border border-slate-200 rounded-xl thin-scrollbar"
      >
        <table className="w-full border-collapse text-left">
          <thead>
            <tr className="bg-slate-50 border-b border-slate-200">
              <th className="sticky left-0 z-20 bg-slate-50 border-r border-slate-200 px-4 py-3 min-w-[240px] w-[240px] align-bottom">
                <div className="space-y-0.5">
                  <p className="text-xs font-bold text-slate-900">ไดรเวอร์ ({driverRows.length})</p>
                  <p className="text-[11px] font-medium text-slate-500">รถประจำ · เส้นทาง · สรุปช่วงวัน</p>
                </div>
              </th>
              {dateColumns.map((dk) => {
                const info = formatThaiDayHeader(dk);
                const isTodayCol = dk === todayKey;
                const isFocusCol = dk === focusDate;
                const isAssignTargetCol = dk === activeAssignDateKey;

                let colAvail = 0;
                let colBusy = 0;
                driverRows.forEach((r) => {
                  const s = getDriverAvailabilityForDate(r.driver, dk, availabilitySlots, r.matchedUid);
                  if (s?.status === 'available') colAvail += 1;
                  else if (s?.status === 'busy') colBusy += 1;
                });

                return (
                  <th
                    key={dk}
                    onClick={() => setFocusDate(dk)}
                    className={cn(
                      'min-w-[176px] w-[176px] px-3 py-3 border-r border-slate-200 last:border-r-0 cursor-pointer transition-colors align-top',
                      isAssignTargetCol
                        ? 'bg-indigo-100/80'
                        : isFocusCol
                        ? 'bg-indigo-50/70'
                        : isTodayCol
                        ? 'bg-emerald-50/40'
                        : 'hover:bg-slate-100/70'
                    )}
                  >
                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-1 text-[11px] font-medium text-slate-500">
                        <span>{info.weekdayShort}</span>
                        {isTodayCol && <span className="font-bold text-indigo-700">วันนี้</span>}
                        {isAssignTargetCol && <span className="font-bold text-indigo-800">วันเดินทาง</span>}
                      </div>
                      <p className="text-sm font-bold text-slate-900 tabular-nums">
                        {info.dayNum} {info.monthShort}
                      </p>
                      <p className="text-[11px] font-medium text-slate-600 tabular-nums">
                        <span className="text-emerald-700 font-bold">ว่าง {colAvail}</span>
                        <span aria-hidden="true"> · </span>
                        <span className="text-rose-700 font-bold">ไม่ว่าง {colBusy}</span>
                      </p>
                    </div>
                  </th>
                );
              })}
            </tr>
          </thead>

          <tbody className="divide-y divide-slate-200 bg-white">
            {driverRows.length === 0 ? (
              <tr>
                <td colSpan={dateColumns.length + 1} className="px-6 py-14 text-center">
                  <div className="space-y-2 max-w-sm mx-auto">
                    <Users className="w-8 h-8 text-slate-300 mx-auto" />
                    <p className="text-sm font-bold text-slate-700">ไม่พบไดรเวอร์ตามเงื่อนไขที่กรอง</p>
                    <button
                      type="button"
                      onClick={() => {
                        setDriverSearch('');
                        setStatusFilter('all');
                        setRouteFilter('all');
                      }}
                      className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-700"
                    >
                      แสดงไดรเวอร์ทั้งหมด
                    </button>
                  </div>
                </td>
              </tr>
            ) : (
              driverRows.map((row) => {
                const { driver, matchedUid, vehicle, driverRoutes, regsByDate } = row;
                return (
                  <tr key={driver.id} className="hover:bg-slate-50/40 transition-colors">
                    {/* Sticky Driver Identity Cell */}
                    <td className="sticky left-0 z-10 bg-white border-r border-slate-200 px-4 py-3.5 align-top">
                      <div className="space-y-1.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-slate-900 truncate">{driver.name}</p>
                            <p className="text-xs text-slate-500 tabular-nums flex items-center gap-1 mt-0.5">
                              <Phone className="w-3 h-3 shrink-0 text-slate-400" />
                              <span className="truncate">{driver.phone}</span>
                            </p>
                          </div>
                          <span
                            className={cn(
                              'text-[11px] font-bold shrink-0',
                              driver.status === 'active' ? 'text-emerald-700' : 'text-rose-600'
                            )}
                          >
                            {driver.status === 'active' ? 'Active' : 'Inactive'}
                          </span>
                        </div>

                        {vehicle && (
                          <p className="text-[11px] font-medium text-slate-600 flex items-center gap-1 truncate">
                            <Car className="w-3 h-3 shrink-0 text-slate-400" />
                            <span className="truncate">
                              {vehicle.plateNumber} · {vehicle.type}
                            </span>
                          </p>
                        )}

                        {driverRoutes.length > 0 && (
                          <p className="text-[11px] text-slate-500 truncate" title={driverRoutes.join(' · ')}>
                            <MapPin className="w-3 h-3 inline mr-1 text-slate-400" />
                            {driverRoutes.join(' · ')}
                          </p>
                        )}

                        <p className="text-[11px] font-medium text-slate-600 tabular-nums pt-0.5">
                          <span className="text-emerald-700 font-bold">ว่าง {row.availableCountInWindow}</span>
                          <span aria-hidden="true"> · </span>
                          <span className="text-rose-700">ไม่ว่าง {row.busyCountInWindow}</span>
                          <span aria-hidden="true"> · </span>
                          <span className="text-indigo-700">งาน {row.tripCountInWindow}</span>
                        </p>
                      </div>
                    </td>

                    {/* Day Cells */}
                    {dateColumns.map((dk) => {
                      const slot = getDriverAvailabilityForDate(driver, dk, availabilitySlots, matchedUid);
                      const dayTrips = regsByDate.get(dk) || [];
                      const isTargetAssignDate = dk === activeAssignDateKey;
                      const isAssigningThis =
                        activeAssignTicket?.id &&
                        driver.id &&
                        assigningPairKey === `${activeAssignTicket.id}:${driver.id}`;

                      return (
                        <td
                          key={dk}
                          onClick={() => openCellInspector(driver, matchedUid, dk)}
                          className={cn(
                            'p-2.5 border-r border-slate-200 last:border-r-0 align-top cursor-pointer transition-colors',
                            isTargetAssignDate && 'ring-1 ring-inset ring-indigo-300',
                            slot?.status === 'available'
                              ? 'bg-emerald-50/45 hover:bg-emerald-50/80'
                              : slot?.status === 'busy'
                              ? 'bg-rose-50/45 hover:bg-rose-50/80'
                              : isTargetAssignDate
                              ? 'bg-indigo-50/30 hover:bg-indigo-50/60'
                              : 'bg-white hover:bg-slate-50'
                          )}
                        >
                          <div className="space-y-1.5 min-h-[84px] flex flex-col justify-between">
                            <div className="space-y-1.5">
                              {/* Status Line */}
                              <div className="flex items-center gap-1 text-[11px] font-bold">
                                {slot?.status === 'available' ? (
                                  <>
                                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                                    <span className="text-emerald-800 truncate">พร้อมรับงาน ATC</span>
                                  </>
                                ) : slot?.status === 'busy' ? (
                                  <>
                                    <XCircle className="w-3.5 h-3.5 text-rose-700 shrink-0" />
                                    <span className="text-rose-800 truncate">ไม่ว่าง</span>
                                  </>
                                ) : (
                                  <>
                                    <Clock className="w-3 h-3 text-slate-400 shrink-0" />
                                    <span className="text-slate-500 font-medium truncate">รออัปเดต</span>
                                  </>
                                )}
                              </div>

                              {slot?.note && (
                                <p
                                  className="text-[11px] text-slate-600 line-clamp-2 leading-snug"
                                  title={slot.note}
                                >
                                  {slot.note}
                                </p>
                              )}

                              {/* Assigned ATC trips */}
                              {dayTrips.length > 0 && (
                                <div className="space-y-1">
                                  {dayTrips.slice(0, 2).map((trip) => (
                                    <div
                                      key={trip.id}
                                      className="px-2 py-1 rounded-md bg-indigo-50 border border-indigo-200/80 text-[11px] text-indigo-950 leading-tight"
                                    >
                                      <div className="flex items-center justify-between gap-1 font-bold">
                                        <span className="tabular-nums">{trip.pickupTime || '--:--'}</span>
                                        <span className="truncate">{trip.fullName}</span>
                                      </div>
                                      <p className="text-[10px] text-indigo-700 truncate">{trip.destination}</p>
                                    </div>
                                  ))}
                                  {dayTrips.length > 2 && (
                                    <p className="text-[10px] font-bold text-indigo-700 tabular-nums px-1">
                                      + อีก {dayTrips.length - 2} งาน
                                    </p>
                                  )}
                                </div>
                              )}
                            </div>

                            {/* Quick 1-click Assign button when an unassigned ticket is active on this date */}
                            {isTargetAssignDate && activeAssignTicket && onAssignTicketToDriver && driver.id && (
                              <button
                                type="button"
                                disabled={!!isAssigningThis || isQuotaExceeded}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleAssignWithAvailabilityCheck(activeAssignTicket, driver, slot);
                                }}
                                className={cn(
                                  'w-full py-1.5 px-2 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 transition-colors disabled:opacity-50',
                                  slot?.status === 'available'
                                    ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                                    : slot?.status === 'busy'
                                    ? 'bg-rose-100 hover:bg-rose-200 text-rose-800 border border-rose-300'
                                    : 'bg-indigo-600 hover:bg-indigo-700 text-white'
                                )}
                              >
                                {isAssigningThis ? (
                                  <Loader2 className="w-3 h-3 animate-spin" />
                                ) : (
                                  <UserCheck className="w-3 h-3" />
                                )}
                                <span>
                                  {slot?.status === 'available'
                                    ? 'มอบหมาย (ว่าง)'
                                    : slot?.status === 'busy'
                                    ? 'มอบหมาย (ไม่ว่าง)'
                                    : 'มอบหมายงานนี้'}
                                </span>
                              </button>
                            )}
                          </div>
                        </td>
                      );
                    })}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Admin Cell Detail & Direct Assignment Modal */}
      <Modal
        isOpen={!!inspectedCell}
        onClose={() => setInspectedCell(null)}
        title={
          inspectedCell
            ? `${inspectedCell.driver.name} · ${formatThaiDayHeader(inspectedCell.dateKey).fullLabel}`
            : 'รายละเอียดตารางงาน'
        }
        type="info"
        showCancel={false}
        showFooter={false}
      >
        {inspectedCell && (
          <div className="space-y-4 text-left pt-1">
            {(() => {
              const slot = getDriverAvailabilityForDate(
                inspectedCell.driver,
                inspectedCell.dateKey,
                availabilitySlots,
                inspectedCell.matchedUid
              );
              const dayTrips = registrations
                .filter(
                  (r) =>
                    getRegDateKey(r.travelDate) === inspectedCell.dateKey &&
                    doesRegMatchDriver(r, inspectedCell.driver, inspectedCell.matchedUid)
                )
                .sort((a, b) => (a.pickupTime || '').localeCompare(b.pickupTime || ''));

              const sameDateUnassigned = unassignedTickets.filter(
                (t) => getRegDateKey(t.travelDate) === inspectedCell.dateKey
              );

              return (
                <>
                  {/* Current Availability Status */}
                  <div
                    className={cn(
                      'p-3.5 rounded-xl border space-y-1',
                      slot?.status === 'available'
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                        : slot?.status === 'busy'
                        ? 'bg-rose-50 border-rose-200 text-rose-900'
                        : 'bg-slate-50 border-slate-200 text-slate-700'
                    )}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs font-bold">
                      <span className="flex items-center gap-1.5">
                        {slot?.status === 'available' ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                        ) : slot?.status === 'busy' ? (
                          <XCircle className="w-4 h-4 text-rose-700" />
                        ) : (
                          <Clock className="w-4 h-4 text-slate-500" />
                        )}
                        {slot?.status === 'available'
                          ? 'สถานะ: พร้อมรับงาน ATC'
                          : slot?.status === 'busy'
                          ? 'สถานะ: ไม่ว่าง / ติดงานอื่น'
                          : 'สถานะ: ไดรเวอร์ยังไม่ได้อัปเดตสถานะวันนี้'}
                      </span>
                      {slot?.updatedBy && (
                        <span className="text-[11px] font-medium opacity-75">
                          อัปเดตโดย: {slot.updatedBy}
                        </span>
                      )}
                    </div>
                    {slot?.note && <p className="text-xs font-medium">{slot.note}</p>}
                  </div>

                  {/* Assigned Trips on this date */}
                  <div className="space-y-2">
                    <h4 className="text-xs font-bold text-slate-800">
                      คิวงาน ATC ในวันนี้ ({dayTrips.length} งาน)
                    </h4>
                    {dayTrips.length === 0 ? (
                      <p className="text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-xl p-3">
                        ยังไม่มีงาน ATC ที่มอบหมายให้ {inspectedCell.driver.name} ในวันนี้
                      </p>
                    ) : (
                      <div className="space-y-2 max-h-44 overflow-y-auto">
                        {dayTrips.map((trip) => (
                          <div
                            key={trip.id}
                            className="p-3 rounded-xl border border-slate-200 bg-white flex items-center justify-between gap-2"
                          >
                            <div className="min-w-0 space-y-0.5 text-xs">
                              <p className="font-bold text-slate-900 truncate">
                                <span className="text-indigo-700 tabular-nums">{trip.pickupTime || '--:--'}</span>
                                <span aria-hidden="true"> · </span>
                                {trip.fullName} ({trip.passengerCount ?? 1} Pax)
                              </p>
                              <p className="text-[11px] text-slate-500 truncate">
                                {trip.pickupPoint} → {trip.destination}
                              </p>
                            </div>
                            {onOpenTripPlan && (
                              <button
                                type="button"
                                onClick={() => {
                                  setInspectedCell(null);
                                  onOpenTripPlan(trip);
                                }}
                                className="px-2.5 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-[11px] font-bold flex items-center gap-1 shrink-0"
                              >
                                <RouteIcon className="w-3.5 h-3.5" />
                                แผนงาน
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Direct Assign Unassigned Ticket on this Date */}
                  {onAssignTicketToDriver && inspectedCell.driver.id && (
                    <div className="space-y-2 pt-2 border-t border-slate-100">
                      <h4 className="text-xs font-bold text-slate-800">
                        มอบหมายตั๋วงานวันที่ {inspectedCell.dateKey} ให้คนขับนี้ ({sameDateUnassigned.length} ตั๋วว่าง)
                      </h4>
                      {sameDateUnassigned.length === 0 ? (
                        <p className="text-xs text-slate-500">ไม่มีตั๋วรอมอบหมายในวันที่เลือก</p>
                      ) : (
                        <div className="space-y-2 max-h-40 overflow-y-auto">
                          {sameDateUnassigned.map((ticket) => (
                            <div
                              key={ticket.id}
                              className="p-2.5 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-between gap-2"
                            >
                              <div className="min-w-0 text-xs">
                                <p className="font-bold text-slate-900 truncate">
                                  <span className="tabular-nums">{ticket.pickupTime || '--:--'}</span> · {ticket.fullName}
                                </p>
                                <p className="text-[11px] text-slate-500 truncate">
                                  {ticket.pickupPoint} → {ticket.destination}
                                </p>
                              </div>
                              <button
                                type="button"
                                disabled={isQuotaExceeded || assigningPairKey !== null}
                                onClick={() => {
                                  setInspectedCell(null);
                                  handleAssignWithAvailabilityCheck(ticket, inspectedCell.driver, slot);
                                }}
                                className={cn(
                                  'px-3 py-1.5 rounded-lg text-xs font-bold shrink-0',
                                  slot?.status === 'busy'
                                    ? 'bg-rose-600 hover:bg-rose-700 text-white'
                                    : 'bg-indigo-600 hover:bg-indigo-700 text-white'
                                )}
                              >
                                มอบหมาย
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Admin Availability Override (when driver informed by phone) */}
                  {canEditAvailability && (
                    <form onSubmit={handleSaveInspectedCell} className="space-y-3 pt-3 border-t border-slate-200">
                      <p className="text-xs font-bold text-slate-800">
                        ปรับปรุงสถานะความพร้อมแทนไดรเวอร์ (กรณีแจ้งทางโทรศัพท์)
                      </p>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => setModalStatus('available')}
                          className={cn(
                            'py-2 px-3 rounded-lg border text-xs font-bold flex items-center justify-center gap-1.5',
                            modalStatus === 'available'
                              ? 'bg-emerald-600 text-white border-emerald-600'
                              : 'bg-white text-slate-700 border-slate-200'
                          )}
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" /> พร้อมรับงาน ATC
                        </button>
                        <button
                          type="button"
                          onClick={() => setModalStatus('busy')}
                          className={cn(
                            'py-2 px-3 rounded-lg border text-xs font-bold flex items-center justify-center gap-1.5',
                            modalStatus === 'busy'
                              ? 'bg-rose-600 text-white border-rose-600'
                              : 'bg-white text-slate-700 border-slate-200'
                          )}
                        >
                          <XCircle className="w-3.5 h-3.5" /> ไม่ว่าง
                        </button>
                      </div>
                      <input
                        type="text"
                        maxLength={200}
                        value={modalNote}
                        onChange={(e) => setModalNote(e.target.value)}
                        placeholder="หมายเหตุ เช่น ไดรเวอร์โทรแจ้งว่าติดงานนอก..."
                        className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setInspectedCell(null)}
                          className="px-3.5 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold"
                        >
                          ปิด
                        </button>
                        <button
                          type="submit"
                          disabled={savingCellKey !== null || isQuotaExceeded}
                          className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold disabled:opacity-50"
                        >
                          บันทึกสถานะ
                        </button>
                      </div>
                    </form>
                  )}
                </>
              );
            })()}
          </div>
        )}
      </Modal>

      {/* Busy Warning Confirmation Modal */}
      <Modal
        isOpen={!!busyOverrideConfirm}
        onClose={() => setBusyOverrideConfirm(null)}
        title="คำเตือน: ไดรเวอร์แจ้งไม่ว่างในวันนี้"
        type="warning"
        confirmText="ยืนยันมอบหมายงาน"
        onConfirm={() => {
          if (busyOverrideConfirm) {
            void executeAssignTicket(busyOverrideConfirm.ticket, busyOverrideConfirm.driver);
          }
        }}
      >
        {busyOverrideConfirm && (
          <div className="space-y-3 text-left text-xs text-slate-700">
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="font-bold">
                  {busyOverrideConfirm.driver.name} แจ้งสถานะ "ไม่ว่าง / ติดงานอื่น" ในวันที่{' '}
                  {getRegDateKey(busyOverrideConfirm.ticket.travelDate)}
                </p>
                {busyOverrideConfirm.busyNote && <p>หมายเหตุจากคนขับ: {busyOverrideConfirm.busyNote}</p>}
              </div>
            </div>
            <p>
              คุณยังต้องการมอบหมายงานของผู้โดยสาร <strong>{busyOverrideConfirm.ticket.fullName}</strong> ให้คนขับท่านนี้ใช่หรือไม่?
            </p>
          </div>
        )}
      </Modal>
    </div>
  );
}
