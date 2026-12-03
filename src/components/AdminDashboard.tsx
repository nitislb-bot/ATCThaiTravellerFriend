import React, { useEffect, useState } from 'react';
import { collection, query, orderBy, onSnapshot, deleteDoc, doc as firestoreDoc, updateDoc, serverTimestamp, where, limit, getDocs, writeBatch } from 'firebase/firestore';
import { db, auth } from '../firebase';
import { Registration, PickupPoint, Driver, DriverAvailabilitySlot, DriverAvailabilityStatus, Vehicle, DestinationBase, DriverLocation, DriverApplication, UserProfile, SystemLog, AdminDirectoryEntry, AdminLevel } from '../types';
import { Trash2, MapPin, Phone, User, UserCheck, Calendar, CalendarCheck, Maximize2, Loader2, LogOut, Users, ClipboardList, Car, Map as MapIcon, CheckCircle, XCircle, Clock, AlertCircle, History, Plus, Edit2, Crosshair, Truck, UserPlus, Download, FileText, Share2, Copy, Briefcase, ShieldCheck, Zap, Search, ChevronDown, Sparkles, X, RotateCcw, Radio, MessageSquare, Banknote, Eye, Bell, BellRing, Luggage, Route as RouteIcon, Coffee, KeyRound, Lock, Shield, UserCog, Crown } from 'lucide-react';
import * as XLSX from 'xlsx';
import { motion, AnimatePresence } from 'motion/react';
import { signOut, onAuthStateChanged, User as FirebaseUser } from 'firebase/auth';
import { cn, handleFirestoreError, isQuotaError, isWriteQuotaExceeded, logAction, markWriteQuotaExceeded, OperationType } from '../lib/utils';
import { buildDriverAvailabilitySlotId, getDriverAvailabilityForDate, getRegDateKey } from '../lib/driverAvailability';
import { MapContainer, TileLayer, Marker, Popup, useMap, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import { addDoc, setDoc } from 'firebase/firestore';
import { format, addYears } from 'date-fns';
import { th } from 'date-fns/locale';
import Modal from './Modal';
import PromptModal from './PromptModal';
import FleetAssistant from './FleetAssistant';
import TripChatCostModal from './TripChatCostModal';
import TripPlanModal, { getTripPlanStatusMeta } from './TripPlanModal';
import BookingCalendarModal from './BookingCalendarModal';
import DriverScheduleBoard from './DriverScheduleBoard';

interface DriverSelectorProps {
  drivers: Driver[];
  selectedDriverId?: string;
  onSelect: (driverId: string) => void;
  workload: Record<string, number>;
  placeholder?: string;
  recommendedDriverId?: string;
  targetDestination?: string;
  className?: string;
  availabilitySlots?: DriverAvailabilitySlot[];
  ticketDate?: string;
  userProfiles?: UserProfile[];
}

function DriverSelector({
  drivers,
  selectedDriverId,
  onSelect,
  workload,
  placeholder = "Select Driver",
  recommendedDriverId,
  targetDestination,
  className,
  availabilitySlots = [],
  ticketDate,
  userProfiles = [],
}: DriverSelectorProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState("");

  const dateKey = ticketDate ? getRegDateKey(ticketDate) : '';
  const selectedDriver = drivers.find(d => d.id === selectedDriverId);

  const getSlotForDriver = (driver: Driver): DriverAvailabilitySlot | null => {
    if (!dateKey || availabilitySlots.length === 0) return null;
    const matchedProfile = userProfiles.find(
      (u) =>
        (driver.email && u.email?.toLowerCase() === driver.email.toLowerCase()) ||
        (driver.id && (u.uid === driver.id || u.driverId === driver.id))
    );
    return getDriverAvailabilityForDate(driver, dateKey, availabilitySlots, matchedProfile?.uid);
  };

  const filteredDrivers = drivers
    .filter(d =>
      d.name.toLowerCase().includes(search.toLowerCase()) ||
      d.phone.includes(search)
    )
    .sort((a, b) => {
      if (!dateKey) return 0;
      const slotA = getSlotForDriver(a);
      const slotB = getSlotForDriver(b);
      const rank = (s: DriverAvailabilitySlot | null) =>
        s?.status === 'available' ? 0 : !s ? 1 : 2;
      return rank(slotA) - rank(slotB);
    });

  return (
    <div className={cn("relative", className)}>
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className="w-full flex items-center justify-between gap-2 px-2 py-1 text-[10px] border border-gray-200 rounded bg-white hover:bg-gray-50 transition-all"
      >
        <span className={cn("truncate", !selectedDriver && "text-gray-400")}>
          {selectedDriver ? `${selectedDriver.name} (${workload[selectedDriver.id!] || 0})` : placeholder}
        </span>
        <ChevronDown className={cn("w-3 h-3 text-gray-400 transition-transform", isOpen && "rotate-180")} />
      </button>

      <AnimatePresence>
        {isOpen && (
          <>
            <div 
              className="fixed inset-0 z-[60]" 
              onClick={() => setIsOpen(false)} 
            />
            <motion.div
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="absolute left-0 right-0 mt-1 bg-white border border-gray-200 rounded-xl shadow-xl z-[70] overflow-hidden min-w-[210px]"
            >
              <div className="p-2 border-b border-gray-100 bg-gray-50">
                <div className="relative">
                  <Search className="absolute left-2 top-1/2 -translate-y-1/2 w-3 h-3 text-gray-400" />
                  <input
                    type="text"
                    autoFocus
                    placeholder="Search driver..."
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    className="w-full pl-7 pr-2 py-1 text-[10px] border border-gray-200 rounded-lg focus:ring-1 focus:ring-indigo-500 outline-none"
                  />
                </div>
              </div>
              <div className="max-h-[220px] overflow-y-auto">
                <button
                  onClick={() => {
                    onSelect("");
                    setIsOpen(false);
                  }}
                  className="w-full text-left px-3 py-2 text-[10px] text-gray-500 hover:bg-gray-50 border-b border-gray-50"
                >
                  Clear Assignment
                </button>
                {filteredDrivers.map(driver => {
                  const daySlot = getSlotForDriver(driver);
                  return (
                    <button
                      key={driver.id}
                      onClick={() => {
                        onSelect(driver.id!);
                        setIsOpen(false);
                      }}
                      className={cn(
                        "w-full text-left px-3 py-2 text-[10px] hover:bg-indigo-50 flex items-center justify-between gap-2 transition-colors",
                        selectedDriverId === driver.id && "bg-indigo-50 text-indigo-600 font-bold",
                        recommendedDriverId === driver.id && "border-l-2 border-amber-400 bg-amber-50/30"
                      )}
                    >
                      <div className="flex flex-col min-w-0">
                        <div className="flex items-center flex-wrap gap-1">
                          <span className="font-bold truncate">{driver.name}</span>
                          {recommendedDriverId === driver.id && (
                            <span className="text-[8px] bg-amber-100 text-amber-700 px-1 rounded flex items-center gap-0.5">
                              <ShieldCheck className="w-2 h-2" /> Recommended
                            </span>
                          )}
                          {targetDestination && driver.assignedDestination === targetDestination && (
                            <span className="text-[8px] bg-emerald-100 text-emerald-700 px-1 rounded flex items-center gap-0.5">
                              <MapPin className="w-2 h-2" /> Specialist
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5 mt-0.5">
                          <span className="text-[8px] text-gray-400 tabular-nums">{driver.phone}</span>
                          {daySlot?.status === 'available' && (
                            <span className="text-[8px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-1 rounded">
                              ว่างรับงาน ATC
                            </span>
                          )}
                          {daySlot?.status === 'busy' && (
                            <span className="text-[8px] font-bold text-rose-700 bg-rose-50 border border-rose-200 px-1 rounded">
                              ไม่ว่าง
                            </span>
                          )}
                        </div>
                      </div>
                      <div className={cn(
                        "px-1.5 py-0.5 rounded-full text-[8px] font-black shrink-0 tabular-nums",
                        (workload[driver.id!] || 0) > 10 ? "bg-red-100 text-red-600" : "bg-indigo-100 text-indigo-600"
                      )}>
                        {workload[driver.id!] || 0} Pax
                      </div>
                    </button>
                  );
                })}
                {filteredDrivers.length === 0 && (
                  <div className="px-3 py-4 text-center text-[10px] text-gray-400">
                    No drivers found
                  </div>
                )}
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  );
}

interface AdminOption {
  uid?: string;
  name: string;
  email: string;
  position?: string;
  adminLevel?: AdminLevel;
}

interface AdminOwnerSelectorProps {
  admins: AdminOption[];
  selectedAdminName?: string | null;
  selectedAdminEmail?: string | null;
  currentAdminEmail?: string | null;
  currentAdminName?: string | null;
  openWorkload: Record<string, number>;
  completedWorkload: Record<string, number>;
  onAssign: (admin: { uid?: string | null; name: string; email?: string | null } | null) => void;
  className?: string;
}

function AdminOwnerSelector({
  admins,
  selectedAdminName,
  selectedAdminEmail,
  currentAdminEmail,
  currentAdminName,
  openWorkload,
  completedWorkload,
  onAssign,
  className,
}: AdminOwnerSelectorProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [customName, setCustomName] = useState('');

  const isOwnedByMe = Boolean(
    (selectedAdminEmail &&
      currentAdminEmail &&
      selectedAdminEmail.toLowerCase() === currentAdminEmail.toLowerCase()) ||
      (!selectedAdminEmail &&
        selectedAdminName &&
        currentAdminName &&
        selectedAdminName.toLowerCase() === currentAdminName.toLowerCase())
  );

  const filteredAdmins = admins.filter(
    (a) =>
      a.name.toLowerCase().includes(search.toLowerCase()) ||
      a.email.toLowerCase().includes(search.toLowerCase()) ||
      (a.position || '').toLowerCase().includes(search.toLowerCase())
  );

  const handleAssignCustom = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = customName.trim();
    if (!trimmed) return;
    onAssign({ uid: null, name: trimmed, email: null });
    setCustomName('');
    setIsOpen(false);
  };

  return (
    <div className={cn('relative', className)}>
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className={cn(
          'w-full flex items-center justify-between gap-1.5 px-2.5 py-1.5 text-[11px] rounded-lg border font-bold transition-all text-left',
          selectedAdminName
            ? isOwnedByMe
              ? 'bg-indigo-50 border-indigo-300 text-indigo-800 hover:bg-indigo-100'
              : 'bg-slate-50 border-slate-200 text-slate-800 hover:bg-slate-100'
            : 'bg-amber-50 border-dashed border-amber-300 text-amber-800 hover:bg-amber-100/70'
        )}
      >
        <span className="flex items-center gap-1.5 min-w-0 truncate">
          <UserCheck
            className={cn(
              'w-3.5 h-3.5 shrink-0',
              selectedAdminName ? (isOwnedByMe ? 'text-indigo-600' : 'text-emerald-600') : 'text-amber-600'
            )}
          />
          <span className="truncate">
            {selectedAdminName ? `${selectedAdminName}${isOwnedByMe ? ' (ฉัน)' : ''}` : 'Assign Admin Owner'}
          </span>
        </span>
        <ChevronDown className={cn('w-3 h-3 opacity-60 shrink-0 transition-transform', isOpen && 'rotate-180')} />
      </button>

      <AnimatePresence>
        {isOpen && (
          <>
            <div className="fixed inset-0 z-[60]" onClick={() => setIsOpen(false)} />
            <motion.div
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              className="absolute left-0 right-0 mt-1 bg-white border border-slate-200 rounded-xl shadow-2xl z-[70] overflow-hidden min-w-[240px]"
            >
              <div className="p-2 border-b border-slate-100 bg-slate-50 space-y-1.5">
                {currentAdminEmail && (
                  <button
                    type="button"
                    onClick={() => {
                      onAssign({
                        uid: auth.currentUser?.uid || null,
                        name: currentAdminName || currentAdminEmail.split('@')[0],
                        email: currentAdminEmail,
                      });
                      setIsOpen(false);
                    }}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[10px] font-black flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <UserCheck className="w-3 h-3" />
                    <span>รับผิดชอบงานนี้เอง (Assign to Me)</span>
                  </button>
                )}
                <div className="relative">
                  <Search className="absolute left-2 top-1/2 -translate-y-1/2 w-3 h-3 text-slate-400" />
                  <input
                    type="text"
                    autoFocus
                    placeholder="ค้นหาชื่อหรืออีเมล Admin..."
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    className="w-full pl-7 pr-2 py-1 text-[10px] bg-white border border-slate-200 rounded-lg focus:ring-1 focus:ring-indigo-500 outline-none"
                  />
                </div>
              </div>

              <div className="max-h-[210px] overflow-y-auto divide-y divide-slate-50">
                {selectedAdminName && (
                  <button
                    type="button"
                    onClick={() => {
                      onAssign(null);
                      setIsOpen(false);
                    }}
                    className="w-full text-left px-3 py-2 text-[10px] text-rose-600 hover:bg-rose-50 font-bold"
                  >
                    ยกเลิกผู้รับผิดชอบ (Clear Owner)
                  </button>
                )}

                {filteredAdmins.map((admin) => {
                  const key = admin.email.toLowerCase();
                  const activeCount = openWorkload[key] || 0;
                  const doneCount = completedWorkload[key] || 0;
                  const isCurrentSelected =
                    (selectedAdminEmail && selectedAdminEmail.toLowerCase() === key) ||
                    (!selectedAdminEmail && selectedAdminName?.toLowerCase() === admin.name.toLowerCase());

                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => {
                        onAssign({
                          uid: admin.uid || null,
                          name: admin.name,
                          email: admin.email,
                        });
                        setIsOpen(false);
                      }}
                      className={cn(
                        'w-full text-left px-3 py-2 text-[10px] hover:bg-indigo-50 flex items-center justify-between gap-2 transition-colors',
                        isCurrentSelected && 'bg-indigo-50 text-indigo-700 font-bold'
                      )}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <p className="font-bold text-slate-900 truncate">
                            {admin.name}
                            {currentAdminEmail?.toLowerCase() === key ? ' (ฉัน)' : ''}
                          </p>
                          <span
                            className={cn(
                              'px-1.5 py-0.5 rounded text-[8px] font-black uppercase shrink-0',
                              admin.adminLevel === 'logistic'
                                ? 'bg-sky-100 text-sky-700'
                                : 'bg-amber-100 text-amber-800'
                            )}
                          >
                            {admin.adminLevel === 'logistic' ? 'Logistic' : 'Master'}
                          </span>
                        </div>
                        <p className="text-[9px] text-slate-400 truncate">
                          {admin.email}
                          {admin.position ? ` · ${admin.position}` : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <span className="px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-700 text-[8px] font-black tabular-nums">
                          {activeCount} Open
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-700 text-[8px] font-black tabular-nums">
                          {doneCount} Done
                        </span>
                      </div>
                    </button>
                  );
                })}

                {filteredAdmins.length === 0 && (
                  <div className="px-3 py-3 text-center text-[10px] text-slate-400">
                    ไม่พบรายชื่อ Admin
                  </div>
                )}
              </div>

              <form onSubmit={handleAssignCustom} className="p-2 border-t border-slate-100 bg-slate-50 flex items-center gap-1.5">
                <input
                  type="text"
                  value={customName}
                  onChange={(e) => setCustomName(e.target.value)}
                  placeholder="หรือพิมพ์ชื่อผู้รับผิดชอบ..."
                  className="flex-1 px-2 py-1 text-[10px] bg-white border border-slate-200 rounded-lg outline-none focus:ring-1 focus:ring-indigo-500"
                />
                <button
                  type="submit"
                  className="px-2 py-1 bg-slate-800 hover:bg-slate-900 text-white text-[10px] font-bold rounded-lg shrink-0"
                >
                  กำหนด
                </button>
              </form>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  );
}

import { DESTINATIONS, PRIMARY_MASTER_ADMIN, SUPER_ADMINS, VEHICLE_TYPES } from '../constants';

// Fix Leaflet default icon issue
// @ts-ignore
import icon from 'leaflet/dist/images/marker-icon.png';
// @ts-ignore
import iconShadow from 'leaflet/dist/images/marker-shadow.png';

let DefaultIcon = L.icon({
    iconUrl: icon,
    shadowUrl: iconShadow,
    iconSize: [25, 41],
    iconAnchor: [12, 41]
});

// Custom icon for Pickup Points
const PickupIcon = L.divIcon({
  className: 'custom-div-icon',
  html: `<div style="background-color: #4f46e5; width: 30px; height: 30px; border-radius: 50%; border: 3px solid white; box-shadow: 0 2px 4px rgba(0,0,0,0.3); display: flex; items-center; justify-content: center; color: white;"><svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/></svg></div>`,
  iconSize: [30, 30],
  iconAnchor: [15, 30]
});

const DestinationIcon = L.divIcon({
  className: 'dest-icon',
  html: `<div style="background-color: #ef4444; width: 30px; height: 30px; border-radius: 50%; border: 3px solid white; box-shadow: 0 2px 4px rgba(0,0,0,0.3); display: flex; items-center; justify-content: center; color: white;"><svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"/><line x1="9" y1="3" x2="9" y2="21"/></svg></div>`,
  iconSize: [30, 30],
  iconAnchor: [15, 30]
});

// Function to get color for pickup point
const getPointColor = (pointName: string, pickupPoints: PickupPoint[]) => {
  const index = pickupPoints.findIndex(p => p.name === pointName);
  const colors = ['#4f46e5', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6'];
  return colors[index % colors.length] || '#6366f1';
};

L.Marker.prototype.options.icon = DefaultIcon;

// Helper to center map
function ChangeView({ center, zoom }: { center: [number, number], zoom: number }) {
  const map = useMap();
  useEffect(() => {
    if (map && center) {
      map.setView(center, zoom);
    }
  }, [map, center, zoom]);
  return null;
}

// Map Events for adding points
function MapEvents({ onMapClick, enabled }: { onMapClick: (lat: number, lng: number) => void, enabled: boolean }) {
  useMapEvents({
    click(e) {
      if (enabled) {
        onMapClick(e.latlng.lat, e.latlng.lng);
      }
    },
  });
  return null;
}

const DriverCarIcon = L.divIcon({
  className: 'driver-car-icon',
  html: `<div style="background-color: #3b82f6; width: 30px; height: 30px; border-radius: 50%; border: 2px solid white; box-shadow: 0 4px 6px rgba(0,0,0,0.2); display: flex; align-items: center; justify-content: center; color: white;">
    <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-1.1 0-2 .9-2 2v7c0 1.1.9 2 2 2h10"/><circle cx="7" cy="17" r="2"/><circle cx="17" cy="17" r="2"/></svg>
  </div>`,
  iconSize: [30, 30],
  iconAnchor: [15, 15]
});

const SearchedLocationIcon = L.divIcon({
  className: 'searched-location-icon',
  html: `<div style="background-color: #ef4444; width: 36px; height: 36px; border-radius: 50%; border: 3px solid white; box-shadow: 0 4px 12px rgba(239,68,68,0.5); display: flex; align-items: center; justify-content: center; color: white;">
    <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="22" y1="12" x2="18" y2="12"/><line x1="6" y1="12" x2="2" y2="12"/><line x1="12" y1="6" x2="12" y2="2"/><line x1="12" y1="22" x2="12" y2="18"/></svg>
  </div>`,
  iconSize: [36, 36],
  iconAnchor: [18, 18]
});

const PassengerCallIcon = L.divIcon({
  className: 'passenger-call-icon',
  html: `<div style="background-color: #dc2626; width: 32px; height: 32px; border-radius: 50%; border: 2.5px solid white; box-shadow: 0 4px 10px rgba(220,38,38,0.4); display: flex; align-items: center; justify-content: center; color: white;">
    <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>
  </div>`,
  iconSize: [32, 32],
  iconAnchor: [16, 16]
});

export default function AdminDashboard({
  isQuotaExceeded: isQuotaExceededProp,
  adminLevel = 'master',
  userProfile,
  pendingAlertAction,
  onClearPendingAlertAction,
}: {
  isQuotaExceeded?: boolean;
  adminLevel?: AdminLevel;
  userProfile?: UserProfile | null;
  pendingAlertAction?: { registration?: Registration; action: 'chat' | 'review' | 'drivers' } | null;
  onClearPendingAlertAction?: () => void;
}) {
  const [registrations, setRegistrations] = useState<Registration[]>([]);
  const [pickupPoints, setPickupPoints] = useState<PickupPoint[]>([]);
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [destinations, setDestinations] = useState<DestinationBase[]>([]);
  const [driverLocations, setDriverLocations] = useState<DriverLocation[]>([]);
  const [driverApplications, setDriverApplications] = useState<DriverApplication[]>([]);
  const [driverAvailability, setDriverAvailability] = useState<DriverAvailabilitySlot[]>([]);
  const [loading, setLoading] = useState(true);
  const [isQuotaExceededInternal, setIsQuotaExceededInternal] = useState(false);
  const isQuotaExceeded = isQuotaExceededProp || isQuotaExceededInternal;
  const [selectedDate, setSelectedDate] = useState<string>(new Date().toISOString().split('T')[0]);
  const [showAllDates, setShowAllDates] = useState(false);
  const [showMap, setShowMap] = useState(true);
  const [activeTab, setActiveTab] = useState<'daily' | 'schedules' | 'tracking' | 'history' | 'drivers' | 'vehicles' | 'settings' | 'assignments' | 'users' | 'admins' | 'logs'>('daily');
  const [currentUser, setCurrentUser] = useState<FirebaseUser | null>(auth.currentUser);
  const currentEmailLower = (currentUser?.email || userProfile?.email || '').toLowerCase().trim();
  const isPrimaryMasterAdmin = currentEmailLower === PRIMARY_MASTER_ADMIN;
  const isMasterAdmin = Boolean(
    isPrimaryMasterAdmin ||
      (adminLevel === 'master' && (userProfile?.role === 'admin' || SUPER_ADMINS.includes(currentEmailLower)))
  );
  const isLogisticAdmin = !isMasterAdmin;
  const isSuperAdmin = isMasterAdmin;
  const [isEditingPoints, setIsEditingPoints] = useState(false);
  const [isEditingDestinations, setIsEditingDestinations] = useState(false);
  const [mapCenter, setMapCenter] = useState<[number, number]>([7.0089, 100.4747]);
  const [mapZoom, setMapZoom] = useState(13);
  const [viewingApp, setViewingApp] = useState<DriverApplication | null>(null);
  const [userProfiles, setUserProfiles] = useState<UserProfile[]>([]);
  const [adminDirectory, setAdminDirectory] = useState<AdminDirectoryEntry[]>([]);
  const [systemLogs, setSystemLogs] = useState<SystemLog[]>([]);
  const [adminForm, setAdminForm] = useState<{
    email: string;
    name: string;
    position: string;
    adminLevel: AdminLevel;
    notes: string;
  }>({
    email: '',
    name: '',
    position: '',
    adminLevel: 'logistic',
    notes: '',
  });
  const [isSavingAdmin, setIsSavingAdmin] = useState(false);
  const [adminSearchTerm, setAdminSearchTerm] = useState('');
  const [adminFilterLevel, setAdminFilterLevel] = useState<'all' | 'master' | 'logistic' | 'revoked'>('all');
  const [selectedAdminInspectEmail, setSelectedAdminInspectEmail] = useState<string | null>(null);
  const [localTimes, setLocalTimes] = useState<Record<string, string>>({});
  const [showAddPointForm, setShowAddPointForm] = useState(false);
  const [newPoint, setNewPoint] = useState({ name: '', lat: '', lng: '', defaultDriverId: '' });
  const [showAddDestForm, setShowAddDestForm] = useState(false);
  const [newDest, setNewDest] = useState({ name: '', description: '', lat: '', lng: '' });
  const [showAddDriverForm, setShowAddDriverForm] = useState(false);
  const [newDriver, setNewDriver] = useState({ name: '', phone: '', email: '' });
  const [inviteEmail, setInviteEmail] = useState('');
  const [isInviting, setIsInviting] = useState(false);
  const [showAddVehicleForm, setShowAddVehicleForm] = useState(false);
  const [newVehicle, setNewVehicle] = useState({ plateNumber: '', type: '', capacity: '' });
  const [driverSearchTerm, setDriverSearchTerm] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [adminOwnerFilter, setAdminOwnerFilter] = useState<'all' | 'mine' | 'unassigned' | string>('all');
  const [coordSearch, setCoordSearch] = useState('');
  const [searchedCoord, setSearchedCoord] = useState<[number, number] | null>(null);
  const [currentTime, setCurrentTime] = useState(new Date());

  const handleCoordSearch = () => {
    const [latStr, lngStr] = coordSearch.split(',').map(s => s.trim());
    const lat = parseFloat(latStr);
    const lng = parseFloat(lngStr);
    if (!isNaN(lat) && !isNaN(lng)) {
        setSearchedCoord([lat, lng]);
        setMapCenter([lat, lng]);
        setMapZoom(16);
    } else {
        showAlert('Invalid coordinates', 'Please enter in format: lat, lng (e.g. 7.0135, 100.3685)');
    }
  };
  const [showTripSummary, setShowTripSummary] = useState(false);
  const [showShareModal, setShowShareModal] = useState(false);
  const [showFleetAssistant, setShowFleetAssistant] = useState(false);
  const [copied, setCopied] = useState(false);
  // History review, user history inspection & direct chat/cost state
  const [chatCostReg, setChatCostReg] = useState<Registration | null>(null);
  const [reviewReg, setReviewReg] = useState<Registration | null>(null);
  const [tripPlanReg, setTripPlanReg] = useState<Registration | null>(null);
  const [showBookingCalendar, setShowBookingCalendar] = useState(false);
  const [reviewingUserProfile, setReviewingUserProfile] = useState<UserProfile | null>(null);
  const [alertCounts, setAlertCounts] = useState<{ unreadCount: number; urgentCount: number }>({
    unreadCount: 0,
    urgentCount: 0,
  });
  const [historyScope, setHistoryScope] = useState<'past' | 'all'>('all');
  const [historySearchTerm, setHistorySearchTerm] = useState('');
  const [historyCostFilter, setHistoryCostFilter] = useState<'all' | 'unquoted' | 'quoted' | 'negotiating' | 'confirmed'>('all');
  const [userSearchTerm, setUserSearchTerm] = useState('');
  const [userFilterMode, setUserFilterMode] = useState<'all' | 'has_trips' | 'pending_cost'>('all');
  const [userPriorityFilter, setUserPriorityFilter] = useState<'all' | 'high' | 'medium' | 'low'>('all');
  const [priorityRemarkDrafts, setPriorityRemarkDrafts] = useState<Record<string, string>>({});
  const [promptModal, setPromptModal] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    placeholder?: string;
    initialValue?: string;
    confirmText?: string;
    type?: 'text' | 'textarea';
    icon?: 'message' | 'edit' | 'point';
    onConfirm: (value: string) => void;
  }>({
    isOpen: false,
    title: '',
    message: '',
    onConfirm: () => {},
  });
  const [confirmModal, setConfirmModal] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    confirmText?: string;
    onConfirm: () => void;
    showCancel?: boolean;
    type?: 'danger' | 'info' | 'success' | 'warning';
  }>({
    isOpen: false,
    title: '',
    message: '',
    onConfirm: () => {},
    showCancel: true,
    type: 'info',
  });

  const askConfirmation = (title: string, message: string, onConfirm: () => void) => {
    if (isQuotaExceeded) {
      showAlert('Quota Reached', 'ไม่สามารถบันทึกข้อมูลได้เนื่องจากโควต้าของวันนี้เต็มแล้ว (Quota reached).');
      return;
    }
    setConfirmModal({
      isOpen: true,
      title,
      message,
      confirmText: 'Confirm Delete',
      onConfirm: () => {
        onConfirm();
        setConfirmModal(prev => ({ ...prev, isOpen: false }));
      },
      showCancel: true,
      type: 'danger',
    });
  };

  const showAlert = (title: string, message: string) => {
    setConfirmModal({
      isOpen: true,
      title,
      message,
      confirmText: 'OK',
      onConfirm: () => setConfirmModal(prev => ({ ...prev, isOpen: false })),
      showCancel: false,
      type: 'info',
    });
  };

  // Helper to extract capacity from vehicle string
  const getCapacity = (vehicleStr: string) => {
    // Check if it's a registered vehicle first
    const registeredVehicle = vehicles.find(v => vehicleStr.includes(v.plateNumber));
    if (registeredVehicle) return registeredVehicle.capacity;

    // Check for general types like "Sedan (4)"
    const match = vehicleStr.match(/\((\d+)\)/);
    if (match) return parseInt(match[1]);

    // Defaults
    if (vehicleStr.includes('Sedan')) return 4;
    if (vehicleStr.includes('Van')) return 11;
    if (vehicleStr.includes('Bus')) return 32;
    
    return 32; // Default fallback
  };

  // Memoized Grouping logic for Admin
  const getPriorityLevel = (priority?: number, level?: 'high' | 'medium' | 'low'): 'high' | 'medium' | 'low' => {
    if (level === 'high' || level === 'medium' || level === 'low') return level;
    const num = priority || 0;
    if (num >= 3) return 'high';
    if (num === 2) return 'medium';
    return 'low';
  };

  const priorityLevelToNumber = (level: 'high' | 'medium' | 'low'): number =>
    level === 'high' ? 3 : level === 'medium' ? 2 : 1;

  const userProfileByUid = React.useMemo(() => {
    const map: Record<string, UserProfile> = {};
    userProfiles.forEach((p) => {
      if (p.uid) map[p.uid] = p;
    });
    return map;
  }, [userProfiles]);

  const currentAdminProfile = React.useMemo(
    () =>
      userProfiles.find(
        (p) =>
          (currentUser?.uid && p.uid === currentUser.uid) ||
          (currentUser?.email && p.email?.toLowerCase() === currentUser.email.toLowerCase())
      ),
    [userProfiles, currentUser]
  );

  const currentAdminDisplayName = React.useMemo(
    () =>
      userProfile?.name?.trim() ||
      currentAdminProfile?.name?.trim() ||
      currentUser?.displayName?.trim() ||
      currentUser?.email?.split('@')[0] ||
      'Admin',
    [userProfile, currentAdminProfile, currentUser]
  );

  interface DiscoveredAdminRecord {
    email: string;
    name: string;
    uid?: string | null;
    position?: string;
    notes?: string;
    adminLevel: AdminLevel;
    status: 'active' | 'revoked' | 'removed' | 'legacy_unregistered';
    isProtectedMaster: boolean;
    sources: Array<'admin_directory' | 'user_profile' | 'legacy_super_admin' | 'ticket_history' | 'system_log'>;
    openTicketCount: number;
    completedTicketCount: number;
    logActionCount: number;
    lastSeenMs: number;
  }

  const { discoveredAdmins, legacyUnnamedAdmins } = React.useMemo(() => {
    const map = new Map<string, DiscoveredAdminRecord>();
    const unnamedSet = new Set<string>();

    const ensureRecord = (emailRaw: string, defaultName?: string): DiscoveredAdminRecord => {
      const email = emailRaw.trim().toLowerCase();
      const existing = map.get(email);
      if (existing) {
        if (defaultName && (!existing.name || existing.name === email.split('@')[0])) {
          existing.name = defaultName;
        }
        return existing;
      }
      const created: DiscoveredAdminRecord = {
        email,
        name: (defaultName || email.split('@')[0] || email).trim(),
        adminLevel: email === PRIMARY_MASTER_ADMIN || SUPER_ADMINS.includes(email) ? 'master' : 'logistic',
        status: 'legacy_unregistered',
        isProtectedMaster: email === PRIMARY_MASTER_ADMIN,
        sources: [],
        openTicketCount: 0,
        completedTicketCount: 0,
        logActionCount: 0,
        lastSeenMs: 0,
      };
      map.set(email, created);
      return created;
    };

    const addSource = (
      rec: DiscoveredAdminRecord,
      source: DiscoveredAdminRecord['sources'][number]
    ) => {
      if (!rec.sources.includes(source)) rec.sources.push(source);
    };

    // 1. Legacy constant SUPER_ADMINS
    SUPER_ADMINS.forEach((email) => {
      const rec = ensureRecord(email);
      addSource(rec, 'legacy_super_admin');
      rec.adminLevel = 'master';
      rec.status = 'active';
    });

    // 2. User profiles with admin role
    userProfiles.forEach((p) => {
      const emailLower = (p.email || '').trim().toLowerCase();
      if (!emailLower) return;
      if (p.role === 'admin' || SUPER_ADMINS.includes(emailLower)) {
        const rec = ensureRecord(emailLower, p.name?.trim());
        rec.uid = p.uid || rec.uid;
        if (p.position) rec.position = p.position;
        if (p.role === 'admin') {
          addSource(rec, 'user_profile');
          rec.adminLevel = p.adminLevel || (SUPER_ADMINS.includes(emailLower) ? 'master' : 'logistic');
          rec.status = 'active';
        }
        const activeMs = p.lastActive?.toMillis ? p.lastActive.toMillis() : 0;
        if (activeMs > rec.lastSeenMs) rec.lastSeenMs = activeMs;
      }
    });

    // 3. Explicit adminDirectory records (source of truth for Master vs Logistic & Revoked)
    adminDirectory.forEach((entry) => {
      const emailLower = (entry.email || '').trim().toLowerCase();
      if (!emailLower) return;
      const rec = ensureRecord(emailLower, entry.name?.trim());
      addSource(rec, 'admin_directory');
      if (entry.uid) rec.uid = entry.uid;
      if (entry.position) rec.position = entry.position;
      if (entry.notes) rec.notes = entry.notes;
      rec.adminLevel = rec.isProtectedMaster ? 'master' : entry.adminLevel;
      rec.status = rec.isProtectedMaster ? 'active' : entry.status;
      const updatedMs = entry.updatedAt?.toMillis ? entry.updatedAt.toMillis() : 0;
      if (updatedMs > rec.lastSeenMs) rec.lastSeenMs = updatedMs;
    });

    // 4. Historical tickets (registrations)
    registrations.forEach((r) => {
      const assignedEmail = (r.assignedAdminEmail || '').trim().toLowerCase();
      const completedEmail = (r.completedByAdminEmail || '').trim().toLowerCase();
      const createdMs = r.createdAt?.toMillis ? r.createdAt.toMillis() : 0;

      if (assignedEmail) {
        const rec = ensureRecord(assignedEmail, r.assignedAdminName || undefined);
        addSource(rec, 'ticket_history');
        if (r.assignedAdminUid && !rec.uid) rec.uid = r.assignedAdminUid;
        if (r.status === 'completed') rec.completedTicketCount += 1;
        else if (r.status !== 'rejected' && r.status !== 'cancelled') rec.openTicketCount += 1;
        if (createdMs > rec.lastSeenMs) rec.lastSeenMs = createdMs;
      } else if (r.assignedAdminName?.trim()) {
        unnamedSet.add(r.assignedAdminName.trim());
      }

      if (completedEmail) {
        const rec = ensureRecord(completedEmail, r.completedByAdminName || undefined);
        addSource(rec, 'ticket_history');
        if (completedEmail !== assignedEmail && r.status === 'completed') {
          rec.completedTicketCount += 1;
        }
        const compMs = r.completedAt?.toMillis ? r.completedAt.toMillis() : createdMs;
        if (compMs > rec.lastSeenMs) rec.lastSeenMs = compMs;
      } else if (r.completedByAdminName?.trim()) {
        unnamedSet.add(r.completedByAdminName.trim());
      }
    });

    // 5. Historical System Logs (legacy admin operations)
    const adminLogKeywords = [
      'admin',
      'assign ticket',
      'update user',
      'toggle custom',
      'approve driver',
      'reject driver',
      'database',
      'reset assignments',
      'system wipe',
    ];
    systemLogs.forEach((log) => {
      const actionLower = (log.action || '').toLowerCase();
      const emailLower = (log.userEmail || '').trim().toLowerCase();
      if (!emailLower) return;
      const isAdminAction = adminLogKeywords.some((kw) => actionLower.includes(kw));
      if (isAdminAction || map.has(emailLower)) {
        const rec = ensureRecord(emailLower, log.userName?.trim());
        addSource(rec, 'system_log');
        rec.logActionCount += 1;
        if (log.uid && !rec.uid) rec.uid = log.uid;
        const tsMs = log.timestamp?.toMillis ? log.timestamp.toMillis() : 0;
        if (tsMs > rec.lastSeenMs) rec.lastSeenMs = tsMs;
      }
    });

    // Exclude unnamed strings that already match a discovered admin's name or email prefix
    const knownNamesLower = new Set(
      Array.from(map.values()).flatMap((rec) => [
        rec.name.toLowerCase(),
        rec.email.toLowerCase(),
        rec.email.split('@')[0].toLowerCase(),
      ])
    );
    const legacyUnnamedAdmins = Array.from(unnamedSet).filter(
      (n) => !knownNamesLower.has(n.toLowerCase())
    );

    const list = Array.from(map.values())
      .filter((rec) => rec.isProtectedMaster || rec.status !== 'removed')
      .sort((a, b) => {
      if (a.isProtectedMaster !== b.isProtectedMaster) return a.isProtectedMaster ? -1 : 1;
      if (a.status !== b.status) {
        if (a.status === 'active') return -1;
        if (b.status === 'active') return 1;
      }
      if (a.adminLevel !== b.adminLevel) return a.adminLevel === 'master' ? -1 : 1;
      return a.name.localeCompare(b.name);
    });

    return { discoveredAdmins: list, legacyUnnamedAdmins };
  }, [userProfiles, adminDirectory, registrations, systemLogs]);

  const adminOptions = React.useMemo<AdminOption[]>(() => {
    const byEmail = new Map<string, AdminOption>();

    discoveredAdmins.forEach((adm) => {
      if (adm.status !== 'active') return;
      byEmail.set(adm.email, {
        uid: adm.uid || undefined,
        name: adm.name,
        email: adm.email,
        position: adm.position,
        adminLevel: adm.adminLevel,
      });
    });

    if (currentUser?.email) {
      const myEmail = currentUser.email.toLowerCase().trim();
      if (!byEmail.has(myEmail)) {
        byEmail.set(myEmail, {
          uid: currentUser.uid,
          name: currentUser.displayName?.trim() || myEmail.split('@')[0],
          email: myEmail,
          adminLevel: isMasterAdmin ? 'master' : 'logistic',
        });
      }
    }

    return Array.from(byEmail.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [discoveredAdmins, currentUser, isMasterAdmin]);

  const { adminOpenWorkload, adminCompletedWorkload } = React.useMemo(() => {
    const openMap: Record<string, number> = {};
    const doneMap: Record<string, number> = {};
    registrations.forEach((r) => {
      const key = (r.assignedAdminEmail || r.assignedAdminName || '').trim().toLowerCase();
      if (!key) return;
      if (r.status === 'completed') {
        doneMap[key] = (doneMap[key] || 0) + 1;
      } else if (r.status !== 'rejected' && r.status !== 'cancelled') {
        openMap[key] = (openMap[key] || 0) + 1;
      }
    });
    return { adminOpenWorkload: openMap, adminCompletedWorkload: doneMap };
  }, [registrations]);

  const filteredRegs = React.useMemo(() => 
    registrations
      .filter(r => {
        const matchesDate = showAllDates || r.travelDate.startsWith(selectedDate);
        if (!matchesDate) return false;

        if (isLogisticAdmin) {
          const isAssignedToMe =
            (r.assignedAdminEmail &&
              currentEmailLower &&
              r.assignedAdminEmail.toLowerCase() === currentEmailLower) ||
            (r.assignedAdminUid && currentUser?.uid && r.assignedAdminUid === currentUser.uid);
          if (!isAssignedToMe) return false;
        } else if (adminOwnerFilter === 'mine') {
          const isMine =
            (r.assignedAdminEmail &&
              currentUser?.email &&
              r.assignedAdminEmail.toLowerCase() === currentUser.email.toLowerCase()) ||
            (r.assignedAdminUid && currentUser?.uid && r.assignedAdminUid === currentUser.uid);
          if (!isMine) return false;
        } else if (adminOwnerFilter === 'unassigned') {
          if (r.assignedAdminName) return false;
        } else if (adminOwnerFilter !== 'all') {
          const filterKey = adminOwnerFilter.toLowerCase();
          const matchesAdmin =
            r.assignedAdminEmail?.toLowerCase() === filterKey ||
            r.assignedAdminName?.toLowerCase() === filterKey;
          if (!matchesAdmin) return false;
        }
        
        if (!searchTerm) return true;
        const search = searchTerm.toLowerCase();
        return (
          r.fullName?.toLowerCase().includes(search) ||
          r.phoneNumber?.includes(search) ||
          r.driverName?.toLowerCase().includes(search) ||
          r.assignedAdminName?.toLowerCase().includes(search) ||
          r.assignedAdminEmail?.toLowerCase().includes(search) ||
          r.completedByAdminName?.toLowerCase().includes(search) ||
          r.destination?.toLowerCase().includes(search) ||
          r.pickupPoint?.toLowerCase().includes(search) ||
          r.id?.toLowerCase().includes(search)
        );
      })
      .sort((a, b) => {
        // First sort by priority descending (High=3, Medium=2, Low=1) using live user profile priority if set
        const pA = userProfileByUid[a.uid]?.priority ?? a.priority ?? 1;
        const pB = userProfileByUid[b.uid]?.priority ?? b.priority ?? 1;
        if (pA !== pB) return pB - pA;
        
        // Then by travelDate (if showing all)
        if (a.travelDate !== b.travelDate) return a.travelDate.localeCompare(b.travelDate);
        
        // Then by pickupTime to match driver's schedule
        const timeA = a.pickupTime || '99:99';
        const timeB = b.pickupTime || '99:99';
        if (timeA !== timeB) return timeA.localeCompare(timeB);
        
        // Then by createdAt ascending (who booked first)
        const tA = a.createdAt?.toMillis() || 0;
        const tB = b.createdAt?.toMillis() || 0;
        return tA - tB;
      }),
    [registrations, showAllDates, selectedDate, searchTerm, adminOwnerFilter, isLogisticAdmin, currentEmailLower, currentUser, userProfileByUid]
  );

  const historyRegs = React.useMemo(() => 
    registrations.filter(r => {
      const travelDate = new Date(r.travelDate);
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      return travelDate < today;
    }).sort((a, b) => new Date(b.travelDate).getTime() - new Date(a.travelDate).getTime()),
    [registrations]
  );

  const displayedHistoryRegs = React.useMemo(() => {
    const baseList = historyScope === 'past'
      ? historyRegs
      : [...registrations].sort((a, b) => new Date(b.travelDate).getTime() - new Date(a.travelDate).getTime());

    return baseList.filter(r => {
      const costStatus = r.costStatus || 'unquoted';
      if (historyCostFilter !== 'all' && costStatus !== historyCostFilter) return false;
      if (!historySearchTerm.trim()) return true;
      const q = historySearchTerm.toLowerCase();
      return (
        r.fullName?.toLowerCase().includes(q) ||
        r.phoneNumber?.includes(q) ||
        r.pickupPoint?.toLowerCase().includes(q) ||
        r.destination?.toLowerCase().includes(q) ||
        r.id?.toLowerCase().includes(q)
      );
    });
  }, [registrations, historyRegs, historyScope, historyCostFilter, historySearchTerm]);

  const userTripStats = React.useMemo(() => {
    const map: Record<string, { total: number; pendingCostOrChat: number; confirmedCost: number; latestTrip?: Registration }> = {};
    registrations.forEach(reg => {
      if (!reg.uid) return;
      if (!map[reg.uid]) {
        map[reg.uid] = { total: 0, pendingCostOrChat: 0, confirmedCost: 0 };
      }
      map[reg.uid].total += 1;
      if (reg.costStatus === 'negotiating' || reg.costStatus === 'quoted' || (reg.lastChatMessage && reg.costStatus !== 'confirmed')) {
        map[reg.uid].pendingCostOrChat += 1;
      }
      if (reg.costStatus === 'confirmed') {
        map[reg.uid].confirmedCost += 1;
      }
      if (!map[reg.uid].latestTrip) {
        map[reg.uid].latestTrip = reg;
      }
    });
    return map;
  }, [registrations]);

  const filteredUserProfiles = React.useMemo(() => {
    return userProfiles
      .filter(profile => {
        const stats = userTripStats[profile.uid];
        if (userFilterMode === 'has_trips' && (!stats || stats.total === 0)) return false;
        if (userFilterMode === 'pending_cost' && (!stats || stats.pendingCostOrChat === 0)) return false;
        if (userPriorityFilter !== 'all') {
          const lvl = getPriorityLevel(profile.priority, profile.priorityLevel);
          if (lvl !== userPriorityFilter) return false;
        }
        if (!userSearchTerm.trim()) return true;
        const q = userSearchTerm.toLowerCase();
        return (
          profile.name?.toLowerCase().includes(q) ||
          profile.email?.toLowerCase().includes(q) ||
          profile.position?.toLowerCase().includes(q) ||
          profile.priorityRemark?.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const pA = priorityLevelToNumber(getPriorityLevel(a.priority, a.priorityLevel));
        const pB = priorityLevelToNumber(getPriorityLevel(b.priority, b.priorityLevel));
        if (pA !== pB) return pB - pA;
        const tripsA = userTripStats[a.uid]?.total || 0;
        const tripsB = userTripStats[b.uid]?.total || 0;
        return tripsB - tripsA;
      });
  }, [userProfiles, userTripStats, userFilterMode, userPriorityFilter, userSearchTerm]);

  const activeCostDiscussionCount = React.useMemo(
    () => registrations.filter(r => r.costStatus === 'negotiating' || (r.lastChatMessage && r.costStatus !== 'confirmed')).length,
    [registrations]
  );
  
  const driverWorkload = React.useMemo(() => 
    drivers.reduce((acc, driver) => {
      const count = filteredRegs.filter(r => r.driverName === driver.name).length;
      acc[driver.id!] = count;
      return acc;
    }, {} as Record<string, number>),
    [drivers, filteredRegs]
  );

  const groups = React.useMemo(() => 
    filteredRegs.reduce((acc, reg) => {
      const key = `${reg.pickupPoint}-${reg.destination}`;
      if (!acc[key]) {
        acc[key] = {
          point: reg.pickupPoint,
          destination: reg.destination,
          count: 0,
          regs: [],
          vehicle: reg.vehicleAssigned || 'Pending Assignment',
          driver: reg.driverName || 'No Driver',
          driverPhone: reg.driverPhone || ''
        };
      }
      acc[key].count++;
      acc[key].regs.push(reg);
      
      // If we find a specific vehicle/driver, update it (preferring specific over pending)
      if (reg.vehicleAssigned && reg.vehicleAssigned !== 'Pending Assignment') {
        acc[key].vehicle = reg.vehicleAssigned;
      }
      if (reg.driverName) {
        acc[key].driver = reg.driverName;
        acc[key].driverPhone = reg.driverPhone || '';
      }
      
      return acc;
    }, {} as Record<string, { 
      point: string; 
      destination: string; 
      count: number; 
      regs: Registration[];
      vehicle: string;
      driver: string;
      driverPhone: string;
    }>),
    [filteredRegs]
  );
  
  const destinationStats = React.useMemo(() => {
    return filteredRegs.reduce((acc, reg) => {
      acc[reg.destination] = (acc[reg.destination] || 0) + 1;
      return acc;
    }, {} as Record<string, number>);
  }, [filteredRegs]);

  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    const unsubscribeAuth = onAuthStateChanged(auth, (user) => {
      setCurrentUser(user);
    });
    return () => unsubscribeAuth();
  }, []);

  useEffect(() => {
    const handleAlertCounts = (e: Event) => {
      const custom = e as CustomEvent<{ unreadCount: number; urgentCount: number }>;
      if (custom.detail) {
        setAlertCounts({
          unreadCount: custom.detail.unreadCount || 0,
          urgentCount: custom.detail.urgentCount || 0,
        });
      }
    };
    window.addEventListener('admin-alerts-count', handleAlertCounts);
    return () => window.removeEventListener('admin-alerts-count', handleAlertCounts);
  }, []);

  useEffect(() => {
    const masterOnlyTabs = ['drivers', 'vehicles', 'assignments', 'users', 'logs', 'settings'];
    if (
      (isLogisticAdmin && masterOnlyTabs.includes(activeTab)) ||
      (activeTab === 'admins' && !isPrimaryMasterAdmin)
    ) {
      setActiveTab('daily');
    }
  }, [isLogisticAdmin, isPrimaryMasterAdmin, activeTab]);

  useEffect(() => {
    if (!pendingAlertAction) return;
    if (pendingAlertAction.action === 'chat' && pendingAlertAction.registration) {
      setChatCostReg(pendingAlertAction.registration);
    } else if (pendingAlertAction.action === 'review' && pendingAlertAction.registration) {
      setReviewReg(pendingAlertAction.registration);
    } else if (pendingAlertAction.action === 'drivers' && isMasterAdmin) {
      setActiveTab('drivers');
    }
    onClearPendingAlertAction?.();
  }, [pendingAlertAction, onClearPendingAlertAction, isMasterAdmin]);

  useEffect(() => {
    if (!currentUser) {
      setLoading(false);
      return;
    }

    if (isLogisticAdmin) {
      if (!currentEmailLower) {
        setRegistrations([]);
        setLoading(false);
        return;
      }
      const qAssignedRegs = query(
        collection(db, 'registrations'),
        where('assignedAdminEmail', '==', currentEmailLower),
        limit(500)
      );
      const unsubAssigned = onSnapshot(
        qAssignedRegs,
        (snapshot) => {
          const data = snapshot.docs.map((doc) => ({
            id: doc.id,
            ...doc.data(),
          })) as Registration[];
          setRegistrations(data);
          setLoading(false);
        },
        (err) => {
          console.error('Logistic admin registrations fetch error:', err);
          setLoading(false);
        }
      );
      return () => unsubAssigned();
    }

    // Admin Master: Fetch registrations for selected date range or all dates
    let qRegs;
    if (
      showAllDates ||
      activeTab === 'history' ||
      activeTab === 'users' ||
      activeTab === 'drivers' ||
      activeTab === 'schedules' ||
      (activeTab === 'admins' && isPrimaryMasterAdmin)
    ) {
      qRegs = query(
        collection(db, 'registrations'), 
        orderBy('travelDate', 'desc'),
        limit(500)
      );
    } else {
      // Fetch a wider range by default (Yesterday to +7 days) to ensure upcoming/recent are in memory
      const today = new Date();
      const yesterday = new Date(today);
      yesterday.setDate(today.getDate() - 1);
      const nextWeek = new Date(today);
      nextWeek.setDate(today.getDate() + 7);
      
      const startLimit = yesterday.toISOString().split('T')[0];
      const endLimit = nextWeek.toISOString().split('T')[0];

      // However, if the selectedDate is outside this range, we must expand it
      const finalStart = selectedDate < startLimit ? selectedDate : startLimit;
      const finalEnd = (selectedDate > endLimit ? selectedDate : endLimit) + '\uf8ff';

      qRegs = query(
        collection(db, 'registrations'), 
        where('travelDate', '>=', finalStart),
        where('travelDate', '<=', finalEnd),
        limit(1000)
      );
    }

    const unsubRegs = onSnapshot(qRegs, (snapshot) => {
      const data = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      })) as Registration[];
      setRegistrations(data);
      setLoading(false);
    }, (err) => {
      console.error('Registrations fetch error:', err);
      // Don't crash for background sync errors
      setLoading(false);
    });

    return () => unsubRegs();
  }, [currentUser, selectedDate, showAllDates, activeTab, isLogisticAdmin, isPrimaryMasterAdmin, currentEmailLower]);

  useEffect(() => {
    if (!currentUser) return;

    // Static/Meta data listeners - only set up once per login
    // Fetch Pickup Points
    const qPoints = query(collection(db, 'pickupPoints'));
    const unsubPoints = onSnapshot(qPoints, (snapshot) => {
      const data = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      })) as PickupPoint[];
      setPickupPoints(data);
    }, (err) => {
      console.error('Pickup Points fetch error:', err);
      // Don't crash for background sync errors
    });

    // Fetch Drivers
    const qDrivers = query(collection(db, 'drivers'));
    const unsubDrivers = onSnapshot(qDrivers, (snapshot) => {
      const data = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      })) as Driver[];
      setDrivers(data);
    }, (err) => {
      console.error('Drivers fetch error:', err);
      // Don't crash for background sync errors
    });

    // Fetch Vehicles
    const qVehicles = query(collection(db, 'vehicles'));
    const unsubVehicles = onSnapshot(qVehicles, (snapshot) => {
      const data = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      })) as Vehicle[];
      setVehicles(data);
    }, (err) => {
      console.error('Vehicles fetch error:', err);
      // Don't crash for background sync errors
    });

    // Fetch Destinations
    const qDestinations = query(collection(db, 'destinations'));
    const unsubDestinations = onSnapshot(qDestinations, (snapshot) => {
      if (!snapshot.empty) {
        const data = snapshot.docs.map(doc => ({
          id: doc.id,
          ...doc.data()
        })) as DestinationBase[];
        setDestinations(data);
      }
    }, (err) => {
      console.error('Destinations fetch error:', err);
      // Don't crash for background sync errors
    });

    // Fetch Driver Locations
    const qLocations = query(collection(db, 'driverLocations'));
    const unsubLocations = onSnapshot(qLocations, (snapshot) => {
      const data = snapshot.docs.map(doc => ({
        ...doc.data()
      })) as unknown as DriverLocation[];
      setDriverLocations(data);
    }, (err) => {
      console.error('Driver Locations fetch error:', err);
      // Don't crash for background sync errors
    });

    // Fetch Driver Applications (Master Admin only)
    let unsubApps: (() => void) | null = null;
    if (isMasterAdmin) {
      const qApps = query(collection(db, 'driverApplications'), orderBy('createdAt', 'desc'));
      unsubApps = onSnapshot(qApps, (snapshot) => {
        const data = snapshot.docs.map(doc => ({
          id: doc.id,
          ...doc.data()
        })) as DriverApplication[];
        setDriverApplications(data);
      }, (err) => {
        console.error('Driver Applications fetch error:', err);
      });
    } else {
      setDriverApplications([]);
    }

    // Fetch Driver Availability Schedule Slots (Available to both Master & Logistic admins)
    const unsubAvailability = onSnapshot(
      query(collection(db, 'driverAvailability')),
      (snapshot) => {
        const data = snapshot.docs.map((d) => ({
          id: d.id,
          ...d.data(),
        })) as DriverAvailabilitySlot[];
        setDriverAvailability(data);
      },
      (err) => {
        console.error('Driver availability fetch error:', err);
      }
    );

    return () => {
      unsubPoints();
      unsubDrivers();
      unsubVehicles();
      unsubDestinations();
      unsubLocations();
      unsubApps?.();
      unsubAvailability();
    };
  }, [currentUser, isMasterAdmin]);

  useEffect(() => {
    if (!currentUser || !isMasterAdmin) {
      setUserProfiles([]);
      return;
    }
    const qProfiles = query(collection(db, 'userProfiles'));
    const unsubProfiles = onSnapshot(qProfiles, (snapshot) => {
      const data = snapshot.docs.map(doc => ({
        ...doc.data()
      })) as UserProfile[];
      setUserProfiles(data);
    }, (err) => {
      console.error('User profiles fetch error:', err);
    });
    return () => unsubProfiles();
  }, [currentUser, isMasterAdmin]);

  useEffect(() => {
    if (!currentUser || !isPrimaryMasterAdmin) {
      setAdminDirectory([]);
      return;
    }
    const qDir = query(collection(db, 'adminDirectory'));
    const unsubDir = onSnapshot(qDir, (snapshot) => {
      const data = snapshot.docs.map((d) => ({
        ...(d.data() as AdminDirectoryEntry),
        email: (d.data().email || d.id || '').toLowerCase(),
      }));
      setAdminDirectory(data);
    }, (err) => {
      console.error('Admin directory fetch error:', err);
    });
    return () => unsubDir();
  }, [currentUser, isPrimaryMasterAdmin]);

  useEffect(() => {
    if (!currentUser || !isMasterAdmin || (activeTab !== 'logs' && !(activeTab === 'admins' && isPrimaryMasterAdmin))) return;
    const qLogs = query(collection(db, 'systemLogs'), orderBy('timestamp', 'desc'), limit(200));
    const unsubLogs = onSnapshot(qLogs, (snapshot) => {
      const data = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      })) as SystemLog[];
      setSystemLogs(data);
    }, (err) => {
      console.error('System logs fetch error:', err);
    });
    return () => unsubLogs();
  }, [currentUser, isMasterAdmin, isPrimaryMasterAdmin, activeTab]);

  const handleAddPickupPoint = async (lat: number, lng: number) => {
    if (isQuotaExceeded) return;
    setPromptModal({
      isOpen: true,
      title: 'New Pickup Point',
      message: `Set a name for the point at ${lat.toFixed(4)}, ${lng.toFixed(4)}`,
      placeholder: 'e.g. Building A Entrance',
      icon: 'point',
      onConfirm: async (name) => {
        try {
          await addDoc(collection(db, 'pickupPoints'), { name, lat, lng });
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, 'pickupPoints');
        }
      }
    });
  };

  const handleAddDestination = async (lat: number, lng: number) => {
    if (isQuotaExceeded) return;
    setPromptModal({
      isOpen: true,
      title: 'New Destination',
      message: `Set a name for the destination at ${lat.toFixed(4)}, ${lng.toFixed(4)}`,
      placeholder: 'e.g. SLB HIB Base',
      icon: 'point',
      onConfirm: async (name) => {
        try {
          await addDoc(collection(db, 'destinations'), { name, lat, lng });
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, 'destinations');
        }
      }
    });
  };

  const handleAddPickupPointManual = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isQuotaExceeded) return;
    const lat = parseFloat(newPoint.lat);
    const lng = parseFloat(newPoint.lng);
    
    if (!newPoint.name || isNaN(lat) || isNaN(lng)) {
      showAlert('Invalid Input', 'Please enter a valid name and coordinates.');
      return;
    }

    try {
      await addDoc(collection(db, 'pickupPoints'), { 
        name: newPoint.name, 
        lat, 
        lng,
        defaultDriverId: newPoint.defaultDriverId || null
      });
      setShowAddPointForm(false);
      setNewPoint({ name: '', lat: '', lng: '', defaultDriverId: '' });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'pickupPoints');
    }
  };

  const handleAddDestinationManual = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isQuotaExceeded) return;
    const lat = parseFloat(newDest.lat);
    const lng = parseFloat(newDest.lng);
    
    if (!newDest.name || isNaN(lat) || isNaN(lng)) {
      showAlert('Invalid Input', 'Please enter a valid name and coordinates.');
      return;
    }

    try {
      await addDoc(collection(db, 'destinations'), { 
        name: newDest.name, 
        description: newDest.description,
        lat, 
        lng 
      });
      setShowAddDestForm(false);
      setNewDest({ name: '', description: '', lat: '', lng: '' });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'destinations');
    }
  };

  const handleUpdatePickupPoint = async (id: string, lat: number, lng: number) => {
    if (isQuotaExceeded) return;
    try {
      await updateDoc(firestoreDoc(db, 'pickupPoints', id), { lat, lng });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `pickupPoints/${id}`);
    }
  };


  const handleToggleDriverDestination = async (driverId: string, destName: string) => {
    if (isQuotaExceeded) return;
    try {
      const driver = drivers.find(d => d.id === driverId);
      if (!driver) return;

      const currentDestinations = driver.assignedDestinations || [];
      let newDestinations: string[];
      
      if (currentDestinations.includes(destName)) {
        newDestinations = currentDestinations.filter(d => d !== destName);
      } else {
        newDestinations = [...currentDestinations, destName];
      }

      await updateDoc(firestoreDoc(db, 'drivers', driverId), { 
        assignedDestinations: newDestinations,
        assignedDestination: newDestinations[0] || '' // Fallback for legacy code
      });
      
      if (driver.email) {
        const profileRef = firestoreDoc(db, 'userProfiles', driver.id!);
        await updateDoc(profileRef, { 
          assignedDestinations: newDestinations,
          assignedDestination: newDestinations[0] || ''
        }).catch(() => {});
      }

      // If we added a destination, auto-assign matching pending tickets
      if (newDestinations.includes(destName)) {
        const pendingRegs = registrations.filter(r => 
          r.destination === destName && 
          (r.status === 'pending' || r.status === 'verified') && 
          !r.driverId
        );

        if (pendingRegs.length > 0) {
          const vehicle = vehicles.find(v => v.id === driver?.assignedVehicleId);
          const vehicleStr = vehicle ? `${vehicle.type} (${vehicle.plateNumber})` : 'Pending Assignment';
          
          const promises = pendingRegs.map(reg => 
            updateDoc(firestoreDoc(db, 'registrations', reg.id!), {
              driverId: driverId,
              driverName: driver?.name || '',
              driverPhone: driver?.phone || '',
              vehicleAssigned: vehicleStr,
              updatedAt: serverTimestamp()
            })
          );
          await Promise.all(promises);
          showAlert("Success", `Routes updated and auto-assigned to ${promises.length} matching tickets.`);
        } else {
          showAlert("Success", "Driver routes updated.");
        }
      } else {
        showAlert("Success", "Driver routes updated.");
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `drivers/${driverId}`);
    }
  };

  const handleSetDriverDestination = async (driverId: string, destName: string) => {
    if (isQuotaExceeded) return;
    try {
      await updateDoc(firestoreDoc(db, 'drivers', driverId), { assignedDestination: destName });
      
      const driver = drivers.find(d => d.id === driverId);
      if (driver?.email) {
        const profileRef = firestoreDoc(db, 'userProfiles', driver.id!); // Use driver.id as it's the uid
        await updateDoc(profileRef, { assignedDestination: destName }).catch(() => {});
      }

      // Auto-assign existing pending/verified tickets for this destination to this driver
      // This ensures "Fleet Management" settings are applied immediately
      const pendingRegs = registrations.filter(r => 
        r.destination === destName && 
        (r.status === 'pending' || r.status === 'verified') && 
        !r.driverId
      );

      if (pendingRegs.length > 0) {
        const vehicle = vehicles.find(v => v.id === driver?.assignedVehicleId);
        const vehicleStr = vehicle ? `${vehicle.type} (${vehicle.plateNumber})` : 'Pending Assignment';
        
        const promises = pendingRegs.map(reg => 
          updateDoc(firestoreDoc(db, 'registrations', reg.id!), {
            driverId: driverId,
            driverName: driver?.name || '',
            driverPhone: driver?.phone || '',
            vehicleAssigned: vehicleStr,
            updatedAt: serverTimestamp()
          })
        );
        await Promise.all(promises);
        showAlert("Success", `Driver regular route updated and auto-assigned to ${promises.length} matching tickets.`);
      } else {
        showAlert("Success", "Driver regular route updated.");
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `drivers/${driverId}`);
    }
  };

  const handleSetDriverVehicle = async (driverId: string, vehicleId: string) => {
    if (isQuotaExceeded) return;
    try {
      await updateDoc(firestoreDoc(db, 'drivers', driverId), { assignedVehicleId: vehicleId });
      
      const driver = drivers.find(d => d.id === driverId);
      if (driver?.email) {
        const profileRef = firestoreDoc(db, 'userProfiles', driver.id!);
        await updateDoc(profileRef, { assignedVehicleId: vehicleId }).catch(() => {});
      }

      // Cascade update to all active tickets assigned to this driver
      const vehicle = vehicles.find(v => v.id === vehicleId);
      if (!vehicle) return;

      const vehicleStr = `${vehicle.type} (${vehicle.plateNumber})`;
      const activeRegs = registrations.filter(r => 
        r.driverId === driverId && 
        ['pending', 'verified', 'acknowledged', 'assigned'].includes(r.status)
      );

      if (activeRegs.length > 0) {
        const promises = activeRegs.map(reg => 
          updateDoc(firestoreDoc(db, 'registrations', reg.id!), {
            vehicleAssigned: vehicleStr,
            updatedAt: serverTimestamp()
          })
        );
        await Promise.all(promises);
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `drivers/${driverId}`);
    }
  };

  const handleResetDriverAssignments = async (driverId: string) => {
    if (isQuotaExceeded) return;
    
    const driver = drivers.find(d => d.id === driverId);
    if (!driver) return;

    setConfirmModal({
      isOpen: true,
      title: 'Reset Driver Assignments',
      message: `Are you sure you want to unassign ALL tickets currently linked to ${driver.name}? This will return them to "Pending" status and reset vehicle info.`,
      confirmText: 'Reset All',
      onConfirm: async () => {
        try {
          setConfirmModal(prev => ({ ...prev, isOpen: false }));
          setLoading(true);
          
          const qReset = query(
            collection(db, 'registrations'),
            where('driverId', '==', driverId)
          );
          
          const snapshot = await getDocs(qReset);
          
          if (snapshot.empty) {
            setLoading(false);
            showAlert('No Tickets Found', `No tickets found assigned to ${driver.name}.`);
            return;
          }

          const batch = writeBatch(db);
          snapshot.docs.forEach((regDoc) => {
             batch.update(regDoc.ref, {
               driverId: null,
               driverName: null,
               driverPhone: null,
               vehicleAssigned: 'Pending Assignment',
               status: 'pending',
               updatedAt: serverTimestamp()
             });
          });
          
          await batch.commit();
          setLoading(false);
          showAlert('Success', `Reset ${snapshot.docs.length} tickets for ${driver.name}.`);
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, 'registrations');
          setLoading(false);
        }
      },
      showCancel: true,
      type: 'danger'
    });
  };

  const handleUpdateDestination = async (id: string, lat: number, lng: number) => {
    if (isQuotaExceeded) return;
    try {
      await updateDoc(firestoreDoc(db, 'destinations', id), { lat, lng });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `destinations/${id}`);
    }
  };

  const handleDownloadExcel = () => {
    try {
      // Prepare data for export
      const exportData = registrations.map(reg => ({
        'Full Name': reg.fullName,
        'Phone Number': reg.phoneNumber,
        'Passengers': reg.passengerCount ?? 1,
        'Baggage': reg.baggageCount ?? 0,
        'Destination': reg.destination,
        'Additional Drop Points': (reg.additionalDropPoints || []).map(p => p.name).join(' | ') || '-',
        'Travel Date': reg.travelDate,
        'Pickup Point': reg.pickupPoint,
        'Pickup Time': reg.pickupTime || '-',
        'Vehicle': reg.vehicleAssigned || 'Pending',
        'Driver': reg.driverName || '-',
        'Driver Phone': reg.driverPhone || '-',
        'Admin Owner': reg.assignedAdminName || 'Unassigned',
        'Admin Owner Email': reg.assignedAdminEmail || '-',
        'Completed By Admin': reg.completedByAdminName || '-',
        'Status': reg.status,
        'Created At': reg.createdAt ? format(reg.createdAt.toDate(), 'yyyy-MM-dd HH:mm:ss') : '-'
      }));

      // Create worksheet
      const ws = XLSX.utils.json_to_sheet(exportData);
      
      // Create workbook
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Registrations');

      // Generate filename with current date
      const fileName = `ATC_Transportation_Data_${format(new Date(), 'yyyy-MM-dd_HHmm')}.xlsx`;

      // Download file
      XLSX.writeFile(wb, fileName);
      
      showAlert('Download Success', 'ไฟล์ข้อมูลถูกดาวน์โหลดเรียบร้อยแล้ว (Data downloaded successfully)');
    } catch (error) {
      console.error('Export error:', error);
      showAlert('Download Failed', 'ไม่สามารถดาวน์โหลดข้อมูลได้ (Could not download data)');
    }
  };

  const handleDeletePickupPoint = async (id: string) => {
    askConfirmation(
      'Delete Pickup Point',
      'Are you sure you want to delete this pickup point? This action cannot be undone.',
      async () => {
        try {
          await deleteDoc(firestoreDoc(db, 'pickupPoints', id));
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, `pickupPoints/${id}`);
        }
      }
    );
  };

  const handleDeleteDestination = async (id: string) => {
    askConfirmation(
      'Delete Destination',
      'Are you sure you want to delete this destination? This action cannot be undone.',
      async () => {
        try {
          await deleteDoc(firestoreDoc(db, 'destinations', id));
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, `destinations/${id}`);
        }
      }
    );
  };

  const handleRenamePickupPoint = async (id: string, oldName: string) => {
    if (isQuotaExceeded) return;
    setPromptModal({
      isOpen: true,
      title: 'Rename Pickup Point',
      message: 'Enter a new name for this pickup point.',
      initialValue: oldName,
      icon: 'edit',
      onConfirm: async (newName) => {
        if (!newName || newName === oldName) return;
        try {
          await updateDoc(firestoreDoc(db, 'pickupPoints', id), { name: newName });
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, `pickupPoints/${id}`);
        }
      }
    });
  };

  const handleRenameDestination = async (id: string, oldName: string) => {
    if (isQuotaExceeded) return;
    setPromptModal({
      isOpen: true,
      title: 'Rename Destination',
      message: 'Enter a new name for this destination.',
      initialValue: oldName,
      icon: 'edit',
      onConfirm: async (newName) => {
        if (!newName || newName === oldName) return;
        try {
          await updateDoc(firestoreDoc(db, 'destinations', id), { name: newName });
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, `destinations/${id}`);
        }
      }
    });
  };

  const handleEditDestCoords = (id: string, currentLat: number, currentLng: number) => {
    if (isQuotaExceeded) return;
    setPromptModal({
      isOpen: true,
      title: 'Edit Destination Coordinates',
      message: 'Enter coordinates in format: lat, lng',
      initialValue: `${currentLat}, ${currentLng}`,
      placeholder: 'e.g. 7.0089, 100.4747',
      confirmText: 'Update Coordinates',
      icon: 'point',
      onConfirm: async (value) => {
        const [latStr, lngStr] = value.split(',').map(s => s.trim());
        const lat = parseFloat(latStr);
        const lng = parseFloat(lngStr);
        if (isNaN(lat) || isNaN(lng)) {
          showAlert('Invalid Input', 'Please enter valid coordinates.');
          return;
        }
        try {
          await updateDoc(firestoreDoc(db, 'destinations', id), { lat, lng });
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, `destinations/${id}`);
        }
      }
    });
  };

  const handleVehicleUpdate = async (id: string, vehicle: string) => {
    if (isQuotaExceeded) return;
    if (vehicle !== 'Pending Assignment') {
      const reg = registrations.find(r => r.id === id);
      if (reg) {
        const groupKey = `${reg.pickupPoint}-${reg.destination}`;
        const group = groups[groupKey];
        const capacity = getCapacity(vehicle);
        
        if (group && group.count > capacity) {
          showAlert(
            'Capacity Warning', 
            `จำนวนผู้โดยสารในกลุ่มนี้ (${group.count} คน) เกินความจุของรถ (${capacity} ที่นั่ง) กรุณาเลือกประเภทรถที่เหมาะสม (Group size ${group.count} exceeds vehicle capacity ${capacity}. Please select a larger vehicle.)`
          );
          return;
        }
      }
    }
    try {
      await updateDoc(firestoreDoc(db, 'registrations', id), { 
        vehicleAssigned: vehicle, 
        status: vehicle === 'Pending Assignment' ? 'pending' : 'assigned' 
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `registrations/${id}`);
    }
  };

  const getAutoAssignmentForReg = (reg: Registration, _currentPoint?: string) => {
    let autoVehicle = reg.vehicleAssigned || 'Pending Assignment';
    let autoDriverName = reg.driverName || 'No Driver';
    let autoDriverPhone = reg.driverPhone || '';
    let autoDriverId = reg.driverId || null;

    // 1. Check for Driver Route Specialist (Destination Based)
    const specialist = drivers.find(d => 
      (d.assignedDestination === reg.destination || (d.assignedDestinations && d.assignedDestinations.includes(reg.destination))) && 
      d.status === 'active'
    );
    if (specialist) {
      autoDriverName = specialist.name;
      autoDriverPhone = specialist.phone;
      autoDriverId = specialist.id!;
      if (specialist.assignedVehicleId) {
        const v = vehicles.find(veh => veh.id === specialist.assignedVehicleId);
        if (v) autoVehicle = `${v.plateNumber} (${v.type})`;
      }
      return { autoVehicle, autoDriverName, autoDriverPhone, autoDriverId };
    }

    return { autoVehicle, autoDriverName, autoDriverPhone, autoDriverId };
  };

  const handleVerify = async (id: string, pickupTime: string) => {
    if (isQuotaExceeded) return;
    if (!pickupTime) {
      showAlert('Missing Information', 'กรุณาระบุเวลารถออก (Please specify pickup time)');
      return;
    }
    
    const reg = registrations.find(r => r.id === id);
    if (!reg) return;

    const { autoVehicle, autoDriverName, autoDriverPhone, autoDriverId } = getAutoAssignmentForReg(reg);

    try {
      await updateDoc(firestoreDoc(db, 'registrations', id), { 
        status: 'verified',
        pickupTime: pickupTime,
        vehicleAssigned: autoVehicle as any,
        driverName: autoDriverName,
        driverPhone: autoDriverPhone,
        driverId: autoDriverId
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `registrations/${id}`);
    }
  };

  const handleReject = async (id: string) => {
    if (isQuotaExceeded) return;
    askConfirmation(
      'Reject Registration',
      'คุณแน่ใจหรือไม่ว่าต้องการปฏิเสธคำขอนี้? (Are you sure you want to reject this request?)',
      async () => {
        try {
          await updateDoc(firestoreDoc(db, 'registrations', id), { 
            status: 'rejected'
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, `registrations/${id}`);
        }
      }
    );
  };

  const handlePickupPointUpdate = async (id: string, point: string) => {
    if (isQuotaExceeded) return;
    const reg = registrations.find(r => r.id === id);
    if (!reg) return;

    // Determine auto-assignment based on new point
    const { autoVehicle, autoDriverName, autoDriverPhone, autoDriverId } = getAutoAssignmentForReg(reg, point);

    try {
      await updateDoc(firestoreDoc(db, 'registrations', id), { 
        pickupPoint: point,
        vehicleAssigned: autoVehicle,
        driverName: autoDriverName,
        driverPhone: autoDriverPhone,
        driverId: autoDriverId
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `registrations/${id}`);
    }
  };

  const handleDeleteRegistration = async (id: string) => {
    if (isQuotaExceeded) return;
    askConfirmation(
      'Delete Registration',
      'คุณแน่ใจหรือไม่ว่าต้องการลบข้อมูลการเดินทางนี้? (Are you sure you want to delete this trip record?)',
      async () => {
        try {
          await deleteDoc(firestoreDoc(db, 'registrations', id));
          showAlert('Success', 'Trip record deleted.');
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, `registrations/${id}`);
        }
      }
    );
  };

  const handleAssignTicketAdmin = async (
    id: string,
    admin: { uid?: string | null; name: string; email?: string | null } | null
  ) => {
    if (!isMasterAdmin) {
      showAlert('Permission Restricted', 'เฉพาะ Admin Master เท่านั้นที่สามารถมอบหมายหรือเปลี่ยนผู้รับผิดชอบ Ticket ได้');
      return;
    }
    if (isQuotaExceeded || isWriteQuotaExceeded()) return;
    try {
      if (!admin) {
        await updateDoc(firestoreDoc(db, 'registrations', id), {
          assignedAdminUid: null,
          assignedAdminName: null,
          assignedAdminEmail: null,
          assignedAdminAt: null,
          assignedAdminBy: null,
          updatedAt: serverTimestamp(),
        });
        logAction(
          'Clear Ticket Admin Owner',
          `registrations/${id}`,
          `${currentAdminDisplayName} cleared admin owner on ticket #${id.substring(0, 8)}`
        );
        return;
      }

      const cleanName = admin.name.trim().slice(0, 160);
      const cleanEmail = admin.email ? admin.email.trim().toLowerCase().slice(0, 160) : null;
      const matchedProfileUid =
        admin.uid ||
        (cleanEmail
          ? userProfiles.find((p) => p.email?.toLowerCase().trim() === cleanEmail)?.uid || null
          : null);
      await updateDoc(firestoreDoc(db, 'registrations', id), {
        assignedAdminUid: matchedProfileUid || null,
        assignedAdminName: cleanName,
        assignedAdminEmail: cleanEmail,
        assignedAdminAt: serverTimestamp(),
        assignedAdminBy: currentAdminDisplayName.slice(0, 160),
        updatedAt: serverTimestamp(),
      });
      logAction(
        'Assign Ticket Admin Owner',
        `registrations/${id}`,
        `Assigned ticket #${id.substring(0, 8)} to admin ${cleanName}${cleanEmail ? ` (${cleanEmail})` : ''}`
      );
    } catch (err) {
      if (isQuotaError(err)) {
        markWriteQuotaExceeded(err);
        showAlert('Quota Limit', 'ไม่สามารถบันทึกผู้รับผิดชอบได้เนื่องจากโควต้าการเขียนเต็มแล้ว');
      } else {
        handleFirestoreError(err, OperationType.UPDATE, `registrations/${id}`);
      }
    }
  };

  const handleSaveAdminDirectoryEntry = async (params: {
    email: string;
    name: string;
    adminLevel: AdminLevel;
    status: 'active' | 'revoked';
    position?: string;
    notes?: string;
    source?: AdminDirectoryEntry['source'];
    uid?: string | null;
  }) => {
    if (!isPrimaryMasterAdmin || isQuotaExceeded || isWriteQuotaExceeded()) return;
    const cleanEmail = params.email.trim().toLowerCase().slice(0, 160);
    if (!cleanEmail || !cleanEmail.includes('@')) {
      showAlert('อีเมลไม่ถูกต้อง', 'กรุณาระบุอีเมล Google Account ของผู้ดูแลระบบให้ถูกต้อง');
      return;
    }
    if (cleanEmail === PRIMARY_MASTER_ADMIN && (params.adminLevel !== 'master' || params.status !== 'active')) {
      showAlert('Protected Master', 'บัญชีหลัก (Primary Master Admin) ไม่สามารถลดระดับสิทธิ์หรือระงับสิทธิ์ได้');
      return;
    }

    const cleanName = (params.name || cleanEmail.split('@')[0]).trim().slice(0, 160);
    const matchedProfile = userProfiles.find((p) => p.email?.toLowerCase().trim() === cleanEmail);
    const resolvedUid = params.uid || matchedProfile?.uid || null;
    const existingDir = adminDirectory.find((d) => d.email.toLowerCase() === cleanEmail);

    setIsSavingAdmin(true);
    try {
      await setDoc(
        firestoreDoc(db, 'adminDirectory', cleanEmail),
        {
          email: cleanEmail,
          name: cleanName,
          adminLevel: params.adminLevel,
          status: params.status,
          position: params.position?.trim().slice(0, 120) || null,
          notes: params.notes?.trim().slice(0, 400) || null,
          uid: resolvedUid,
          source: params.source || existingDir?.source || 'manual',
          addedBy: existingDir?.addedBy || currentEmailLower || null,
          updatedBy: currentEmailLower || null,
          createdAt: existingDir?.createdAt || serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );

      // Keep userProfiles doc synchronized only when an active userProfiles document exists
      if (matchedProfile?.uid) {
        const targetProfileUpdate: Record<string, any> = {
          role: params.status === 'active' ? 'admin' : 'user',
          adminLevel: params.status === 'active' ? params.adminLevel : null,
          lastUpdatedBy: currentEmailLower || null,
        };
        if (params.position?.trim()) {
          targetProfileUpdate.position = params.position.trim().slice(0, 120);
        }
        try {
          await updateDoc(firestoreDoc(db, 'userProfiles', matchedProfile.uid), targetProfileUpdate);
        } catch (profileErr: any) {
          const errCode = profileErr?.code;
          const errMsg = String(profileErr?.message || '');
          if (errCode !== 'not-found' && !errMsg.includes('No document to update')) {
            throw profileErr;
          }
        }
      }

      logAction(
        'Update Admin Permission',
        `adminDirectory/${cleanEmail}`,
        `Set ${cleanEmail} -> status=${params.status}, level=${params.adminLevel.toUpperCase()}`
      );
    } catch (err) {
      if (isQuotaError(err)) {
        markWriteQuotaExceeded(err);
        showAlert('Quota Limit', 'ไม่สามารถบันทึกสิทธิ์ผู้ดูแลระบบได้เนื่องจากโควต้าการเขียนเต็มแล้ว');
      } else {
        handleFirestoreError(err, OperationType.WRITE, `adminDirectory/${cleanEmail}`);
      }
    } finally {
      setIsSavingAdmin(false);
    }
  };

  const handleAddAdminFromForm = async (e: React.FormEvent) => {
    e.preventDefault();
    await handleSaveAdminDirectoryEntry({
      email: adminForm.email,
      name: adminForm.name || adminForm.email.split('@')[0],
      position: adminForm.position,
      notes: adminForm.notes,
      adminLevel: adminForm.adminLevel,
      status: 'active',
      source: 'manual',
    });
    setAdminForm({
      email: '',
      name: '',
      position: '',
      adminLevel: 'logistic',
      notes: '',
    });
  };

  const handleSyncLegacyAdminsToDirectory = async () => {
    if (!isPrimaryMasterAdmin || isQuotaExceeded || isWriteQuotaExceeded()) return;
    const missingFromDir = discoveredAdmins.filter(
      (adm) => !adm.sources.includes('admin_directory')
    );
    if (missingFromDir.length === 0) {
      showAlert('ซิงค์ครบถ้วนแล้ว', 'รายชื่อแอดมินทั้งหมดจากประวัติเก่าถูกบันทึกในระบบกำหนดสิทธิ์แล้ว');
      return;
    }
    setIsSavingAdmin(true);
    try {
      for (const adm of missingFromDir) {
        await handleSaveAdminDirectoryEntry({
          email: adm.email,
          name: adm.name,
          position: adm.position,
          adminLevel: adm.adminLevel,
          status: adm.status === 'revoked' ? 'revoked' : 'active',
          uid: adm.uid || null,
          source: adm.sources.includes('legacy_super_admin')
            ? 'legacy_super_admin'
            : adm.sources.includes('user_profile')
            ? 'user_profile'
            : 'ticket_history',
        });
      }
      showAlert('ดึงข้อมูลเก่าสำเร็จ', `นำเข้าและซิงค์รายชื่อแอดมินเดิม ${missingFromDir.length} รายการเข้าสู่ระบบกำหนดสิทธิ์เรียบร้อยแล้ว`);
    } finally {
      setIsSavingAdmin(false);
    }
  };

  const handleDeleteAdmin = async (adm: DiscoveredAdminRecord) => {
    if (!isPrimaryMasterAdmin || isQuotaExceeded || isWriteQuotaExceeded()) return;
    const cleanEmail = adm.email.trim().toLowerCase().slice(0, 160);
    if (!cleanEmail || adm.isProtectedMaster || cleanEmail === PRIMARY_MASTER_ADMIN) {
      showAlert('Protected Master', 'บัญชีหลัก (Primary Master Admin) ไม่สามารถลบออกจากระบบได้');
      return;
    }

    const matchedProfile = userProfiles.find((p) => p.email?.toLowerCase().trim() === cleanEmail);
    const resolvedUid = adm.uid || matchedProfile?.uid || null;
    const hasPersistentLegacyOrHistory =
      SUPER_ADMINS.includes(cleanEmail) ||
      adm.sources.includes('ticket_history') ||
      adm.sources.includes('system_log');

    setIsSavingAdmin(true);
    try {
      if (matchedProfile?.uid) {
        try {
          await updateDoc(firestoreDoc(db, 'userProfiles', matchedProfile.uid), {
            role: 'user',
            adminLevel: null,
            lastUpdatedBy: currentEmailLower || null,
          });
        } catch (profileErr: any) {
          const errCode = profileErr?.code;
          const errMsg = String(profileErr?.message || '');
          if (errCode !== 'not-found' && !errMsg.includes('No document to update')) {
            throw profileErr;
          }
        }
      }

      if (hasPersistentLegacyOrHistory) {
        const existingDir = adminDirectory.find((d) => d.email.toLowerCase() === cleanEmail);
        await setDoc(
          firestoreDoc(db, 'adminDirectory', cleanEmail),
          {
            email: cleanEmail,
            name: (adm.name || cleanEmail.split('@')[0]).trim().slice(0, 160),
            adminLevel: adm.adminLevel,
            status: 'removed',
            position: adm.position?.trim().slice(0, 120) || null,
            notes: adm.notes?.trim().slice(0, 400) || null,
            uid: resolvedUid,
            source: existingDir?.source || 'legacy_super_admin',
            addedBy: existingDir?.addedBy || currentEmailLower || null,
            updatedBy: currentEmailLower || null,
            createdAt: existingDir?.createdAt || serverTimestamp(),
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
      } else {
        await deleteDoc(firestoreDoc(db, 'adminDirectory', cleanEmail));
      }

      if (selectedAdminInspectEmail === cleanEmail) {
        setSelectedAdminInspectEmail(null);
      }

      logAction(
        'Remove Admin',
        `adminDirectory/${cleanEmail}`,
        `Removed admin ${adm.name} (${cleanEmail}) from system`
      );
    } catch (err) {
      if (isQuotaError(err)) {
        markWriteQuotaExceeded(err);
        showAlert('Quota Limit', 'ไม่สามารถลบแอดมินออกจากระบบได้เนื่องจากโควต้าการเขียนเต็มแล้ว');
      } else {
        handleFirestoreError(err, OperationType.DELETE, `adminDirectory/${cleanEmail}`);
      }
    } finally {
      setIsSavingAdmin(false);
    }
  };

  const handleStatusUpdate = async (id: string, status: string) => {
    if (isQuotaExceeded || isWriteQuotaExceeded()) return;
    try {
      const currentReg = registrations.find((r) => r.id === id);
      const updatePayload: Record<string, any> = {
        status,
        updatedAt: serverTimestamp(),
      };

      if (status === 'completed') {
        updatePayload.completedAt = serverTimestamp();
        updatePayload.completedByAdminName = currentAdminDisplayName.slice(0, 160);
        updatePayload.completedByAdminEmail = currentUser?.email ? currentUser.email.toLowerCase().slice(0, 160) : null;
        if (isMasterAdmin && !currentReg?.assignedAdminName) {
          updatePayload.assignedAdminUid = currentUser?.uid || null;
          updatePayload.assignedAdminName = currentAdminDisplayName.slice(0, 160);
          updatePayload.assignedAdminEmail = currentUser?.email ? currentUser.email.toLowerCase().slice(0, 160) : null;
          updatePayload.assignedAdminAt = serverTimestamp();
          updatePayload.assignedAdminBy = currentAdminDisplayName.slice(0, 160);
        }
      }

      await updateDoc(firestoreDoc(db, 'registrations', id), updatePayload);
      if (status === 'completed') {
        logAction(
          'Admin Completed Passenger Task',
          `registrations/${id}`,
          `Ticket #${id.substring(0, 8)} marked completed by ${currentAdminDisplayName} (Owner: ${currentReg?.assignedAdminName || currentAdminDisplayName})`
        );
      }
    } catch (err) {
      if (isQuotaError(err)) {
        markWriteQuotaExceeded(err);
      } else {
        handleFirestoreError(err, OperationType.UPDATE, `registrations/${id}`);
      }
    }
  };

  const handleDestinationUpdate = async (id: string, destination: string) => {
    if (isQuotaExceeded) return;
    const reg = registrations.find(r => r.id === id);
    if (!reg) return;

    // Determine auto-assignment based on new destination
    const { autoVehicle, autoDriverName, autoDriverPhone, autoDriverId } = getAutoAssignmentForReg({ ...reg, destination } as any);

    try {
      await updateDoc(firestoreDoc(db, 'registrations', id), { 
        destination,
        vehicleAssigned: autoVehicle,
        driverName: autoDriverName,
        driverPhone: autoDriverPhone,
        driverId: autoDriverId
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `registrations/${id}`);
    }
  };

  const handleDriverUpdate = async (id: string, field: 'driverName' | 'driverPhone' | 'delayMessage', value: string) => {
    if (isQuotaExceeded || isWriteQuotaExceeded()) return;
    try {
      await updateDoc(firestoreDoc(db, 'registrations', id), { [field]: value });
    } catch (err) {
      if (isQuotaError(err)) {
        markWriteQuotaExceeded(err);
        showAlert('Quota Limit', 'ไม่สามารถบันทึกข้อมูลได้เนื่องจากโควต้าการเขียนของระบบเต็มแล้ว (Daily write quota exceeded).');
      } else {
        handleFirestoreError(err, OperationType.UPDATE, `registrations/${id}`);
      }
    }
  };

  const handleDriverSelect = async (id: string, driverId: string) => {
    if (isQuotaExceeded) return;
    if (!driverId) {
      try {
        await updateDoc(firestoreDoc(db, 'registrations', id), { 
          driverName: 'No Driver',
          driverPhone: '',
          driverId: null,
          driverResponseStatus: null,
          vehicleAssigned: 'Pending Assignment',
          status: 'pending'
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `registrations/${id}`);
      }
      return;
    }

    const driver = drivers.find(d => d.id === driverId);
    if (!driver) return;

    let vehicleUpdate: any = {};
    if (driver.assignedVehicleId) {
      const v = vehicles.find(veh => veh.id === driver.assignedVehicleId);
      if (v) {
        vehicleUpdate = { vehicleAssigned: `${v.type} (${v.plateNumber})` };
      }
    }

    try {
      const currentReg = registrations.find(r => r.id === id);
      const shouldUpdateStatus = !currentReg || currentReg.status === 'pending' || currentReg.status === 'verified' || currentReg.status === 'driver_rejected';

      await updateDoc(firestoreDoc(db, 'registrations', id), { 
        driverName: driver.name,
        driverPhone: driver.phone,
        driverId: driver.id,
        driverResponseStatus: 'pending',
        rejectionReason: null,
        rejectedAt: null,
        ...(shouldUpdateStatus ? { status: 'assigned' } : {}),
        ...vehicleUpdate
      });
      logAction('Admin Assigned Driver', 'registrations', `Admin ordered driver ${driver.name} to pickup passenger for ticket #${id.substring(0, 8)}`);
      showAlert('สั่งการคนขับเรียบร้อย (Driver Ordered)', `สั่งการ ${driver.name} ไปรับผู้โดยสารแล้ว ระบบส่งแจ้งเตือนให้คนขับกดยืนยันรับงานพร้อมระบุเวลา (ETA)`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `registrations/${id}`);
    }
  };

  const handleAssignTicketFromSchedule = async (ticketId: string, driverId: string) => {
    await handleDriverSelect(ticketId, driverId);
  };

  const handleSaveDriverAvailability = async (params: {
    driver: Driver;
    matchedUid?: string | null;
    date: string;
    status: DriverAvailabilityStatus;
    note?: string | null;
  }) => {
    if (isQuotaExceeded || isWriteQuotaExceeded()) return;
    const matchedProfile = userProfiles.find(
      (u) =>
        (params.driver.email && u.email?.toLowerCase() === params.driver.email.toLowerCase()) ||
        (params.driver.id && (u.uid === params.driver.id || u.driverId === params.driver.id))
    );
    const resolvedUid =
      params.matchedUid ||
      matchedProfile?.uid ||
      (params.driver.id && !params.driver.id.includes('@') ? params.driver.id : null);
    const targetEmail = (params.driver.email || matchedProfile?.email || '').trim().toLowerCase() || null;
    const existing = getDriverAvailabilityForDate(params.driver, params.date, driverAvailability, resolvedUid);
    const driverKey = params.driver.id || resolvedUid || targetEmail || 'driver';
    const slotId = existing?.id || buildDriverAvailabilitySlotId(driverKey, params.date);
    const actorName = userProfile?.name || currentUser?.displayName || currentEmailLower || 'Admin';

    try {
      await setDoc(
        firestoreDoc(db, 'driverAvailability', slotId),
        {
          driverId: driverKey,
          driverUid: resolvedUid,
          driverEmail: targetEmail,
          driverName: params.driver.name,
          date: params.date,
          status: params.status,
          note: params.note ? params.note.trim().slice(0, 200) : null,
          updatedBy: actorName.slice(0, 120),
          updatedByRole: 'admin',
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
      logAction(
        'Admin Updated Driver Availability',
        `driverAvailability/${slotId}`,
        `Admin updated ${params.driver.name} (${params.date}) -> ${params.status}`
      );
    } catch (err: any) {
      if (isQuotaError(err)) {
        markWriteQuotaExceeded(err);
        setIsQuotaExceededInternal(true);
        showAlert('Quota Limit', 'ไม่สามารถบันทึกข้อมูลได้เนื่องจากโควต้าการเขียนของระบบเต็มแล้ว (Daily write quota exceeded).');
      } else {
        handleFirestoreError(err, OperationType.WRITE, `driverAvailability/${slotId}`);
      }
    }
  };

  const handleClearDriverAvailability = async (slot: DriverAvailabilitySlot) => {
    if (!slot.id || isQuotaExceeded || isWriteQuotaExceeded()) return;
    try {
      await deleteDoc(firestoreDoc(db, 'driverAvailability', slot.id));
      logAction('Admin Cleared Driver Availability', `driverAvailability/${slot.id}`, `Cleared ${slot.driverName} (${slot.date})`);
    } catch (err: any) {
      if (isQuotaError(err)) {
        markWriteQuotaExceeded(err);
        setIsQuotaExceededInternal(true);
      } else {
        handleFirestoreError(err, OperationType.DELETE, `driverAvailability/${slot.id}`);
      }
    }
  };

  const handleGroupDriverUpdate = async (point: string, destination: string, driverId: string) => {
    if (isQuotaExceeded) return;
    const driver = drivers.find(d => d.id === driverId);
    if (!driver) return;
    
    let vehicleUpdate = {};
    if (driver.assignedVehicleId) {
      const v = vehicles.find(veh => veh.id === driver.assignedVehicleId);
      if (v) {
        vehicleUpdate = { vehicleAssigned: `${v.type} (${v.plateNumber})` };
      }
    }
    
    const groupRegs = filteredRegs.filter(r => r.pickupPoint === point && r.destination === destination);
    
    try {
      const promises = groupRegs.map(reg => 
        updateDoc(firestoreDoc(db, 'registrations', reg.id!), {
          driverName: driver.name,
          driverPhone: driver.phone,
          driverId: driver.id,
          ...vehicleUpdate
        })
      );
      await Promise.all(promises);
    } catch (err) {
      console.error("Error updating group driver:", err);
      showAlert("Error", "Failed to update group driver.");
    }
  };

  const handlePointDriverUpdate = async (pointName: string, driverId: string) => {
    if (isQuotaExceeded) return;
    const driver = drivers.find(d => d.id === driverId);
    if (!driver) return;
    
    const pointRegs = filteredRegs.filter(r => r.pickupPoint === pointName);
    
    try {
      const promises = pointRegs.map(reg => 
        updateDoc(firestoreDoc(db, 'registrations', reg.id!), {
          driverName: driver.name,
          driverPhone: driver.phone,
          driverId: driver.id
        })
      );
      await Promise.all(promises);
    } catch (err) {
      console.error("Error updating point driver:", err);
      showAlert("Error", "Failed to update point driver.");
    }
  };

  const handleDestinationDriverUpdate = async (destName: string, driverId: string) => {
    if (isQuotaExceeded) return;
    const driver = drivers.find(d => d.id === driverId);
    if (!driver) return;
    
    const destRegs = filteredRegs.filter(r => r.destination === destName);
    
    try {
      const promises = destRegs.map(reg => 
        updateDoc(firestoreDoc(db, 'registrations', reg.id!), {
          driverName: driver.name,
          driverPhone: driver.phone,
          driverId: driver.id
        })
      );
      await Promise.all(promises);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, "registrations/bulk");
      showAlert("Error", "Failed to update destination driver.");
    }
  };

  const handleDailyDriverUpdate = async (driverId: string) => {
    if (isQuotaExceeded || !driverId) return;
    const driver = drivers.find(d => d.id === driverId);
    if (!driver) return;

    askConfirmation(
      'Assign Driver to All',
      `Are you sure you want to assign ${driver.name} to ALL registrations for ${selectedDate}?`,
      async () => {
        try {
          const promises = filteredRegs.map(reg => 
            updateDoc(firestoreDoc(db, 'registrations', reg.id!), {
              driverName: driver.name,
              driverPhone: driver.phone,
              driverId: driver.id
            })
          );
          await Promise.all(promises);
          logAction('Assign Daily Driver', `registrations/${selectedDate}`, `Assigned ${driver.name} to all ${promises.length} tickets`);
          showAlert("Success", `Assigned ${driver.name} to all registrations for ${selectedDate}.`);
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, "registrations/bulk");
          showAlert("Error", "Failed to update daily driver.");
        }
      }
    );
  };

  const handleAutoAssignAll = async () => {
    if (isQuotaExceeded) return;
    const pendingRegs = filteredRegs.filter(r => !r.driverId && (r.status === 'pending' || r.status === 'verified'));
    if (pendingRegs.length === 0) {
      showAlert("No Pending Tickets", "There are no pending tickets today that need auto-assignment.");
      return;
    }

    askConfirmation(
      "Auto-Assign Fleet",
      `Are you sure you want to automatically assign drivers and vehicles to ${pendingRegs.length} pending tickets based on Fleet Management settings?`,
      async () => {
        try {
          const promises = pendingRegs.map(reg => {
            const { autoVehicle, autoDriverName, autoDriverPhone, autoDriverId } = getAutoAssignmentForReg(reg);
            if (autoDriverId) {
              return updateDoc(firestoreDoc(db, 'registrations', reg.id!), {
                driverId: autoDriverId,
                driverName: autoDriverName,
                driverPhone: autoDriverPhone,
                vehicleAssigned: autoVehicle as any,
                updatedAt: serverTimestamp()
              });
            }
            return null;
          }).filter(Boolean);

          if (promises.length === 0) {
            showAlert("No Matches", "Could not find any fleet matches for current pending tickets.");
            return;
          }

          await Promise.all(promises);
          logAction('Auto-Assign Fleet', `registrations/${selectedDate}`, `Automatically matched ${promises.length} tickets using Fleet Settings`);
          showAlert("Success", `Automatically assigned fleet to ${promises.length} tickets.`);
        } catch (err) {
          console.error(err);
          handleFirestoreError(err, OperationType.UPDATE, "registrations/bulk");
        }
      }
    );
  };

  const handleApproveApplication = async (app: DriverApplication) => {
    if (isQuotaExceeded) return;
    try {
      const now = new Date();
      const expiryDate = addYears(now, 1);

      // 1. Update Application Status
      await updateDoc(firestoreDoc(db, 'driverApplications', app.id!), {
        status: 'approved',
        approvedAt: serverTimestamp(),
        expiryDate: expiryDate
      });

      // 2. Update User Profile
      await updateDoc(firestoreDoc(db, 'userProfiles', app.uid), {
        role: 'driver',
        driverId: app.uid,
        approvalStatus: 'approved',
        name: app.driverName,
        approvedAt: serverTimestamp(),
        expiryDate: expiryDate
      });

      // 3. Add to Drivers Collection
      await setDoc(firestoreDoc(db, 'drivers', app.uid), {
        name: app.driverName,
        phone: app.phoneNumber,
        email: app.email.trim().toLowerCase(),
        status: 'active',
        approvedAt: serverTimestamp(),
        expiryDate: expiryDate
      });

      // 4. Add to Vehicles Collection
      await addDoc(collection(db, 'vehicles'), {
        plateNumber: app.vehiclePlate,
        type: app.vehicleType,
        capacity: app.vehicleCapacity
      });

      logAction('Approve Driver Application', `driverApplications/${app.id}`, `Approved ${app.driverName} (${app.email})`);
      showAlert("Success", `Approved ${app.driverName} as a driver and registered vehicle ${app.vehiclePlate}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `driverApplications/${app.id}`);
    }
  };

  const handleRejectApplication = async (app: DriverApplication) => {
    if (isQuotaExceeded) return;
    try {
      await updateDoc(firestoreDoc(db, 'driverApplications', app.id!), {
        status: 'rejected'
      });
      await updateDoc(firestoreDoc(db, 'userProfiles', app.uid), {
        approvalStatus: 'rejected'
      });
      showAlert("Rejected", `Application for ${app.driverName} has been rejected.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `driverApplications/${app.id}`);
    }
  };

  const handleAddDriver = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isQuotaExceeded) return;
    if (!newDriver.name || !newDriver.phone || !newDriver.email) {
      showAlert('Invalid Input', 'Please enter name, phone number, and gmail address.');
      return;
    }

    const cleanEmail = newDriver.email.trim().toLowerCase();
    
    try {
      // 1. Add to 'drivers' collection (for assignments)
      await setDoc(firestoreDoc(db, 'drivers', cleanEmail), { 
        name: newDriver.name, 
        phone: newDriver.phone,
        email: cleanEmail,
        status: 'active',
        addedAt: serverTimestamp()
      });

      // 2. Add to 'invitedDrivers' collection (for login auto-approval)
      await setDoc(firestoreDoc(db, 'invitedDrivers', cleanEmail), {
        email: cleanEmail,
        name: newDriver.name,
        phone: newDriver.phone,
        invitedAt: serverTimestamp()
      });

      logAction('Add Driver', `drivers/${cleanEmail}`, `Manually added driver ${newDriver.name}`);
      showAlert('Driver Added', `Success! ${newDriver.name} can now log in using ${cleanEmail}`);
      setShowAddDriverForm(false);
      setNewDriver({ name: '', phone: '', email: '' });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'drivers');
    }
  };

  const handleDeleteDriver = async (id: string) => {
    if (isQuotaExceeded) return;
    askConfirmation(
      'Delete Driver',
      'Are you sure you want to delete this driver? This action cannot be undone.',
      async () => {
        try {
          await deleteDoc(firestoreDoc(db, 'drivers', id));
          logAction('Delete Driver', `drivers/${id}`, `Removed driver assignment record`);
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, `drivers/${id}`);
        }
      }
    );
  };

  const handleAddVehicle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isQuotaExceeded) return;
    const capacity = parseInt(newVehicle.capacity || "0");
    if (!newVehicle.plateNumber || !newVehicle.type || isNaN(capacity)) {
      showAlert('Invalid Input', 'Please enter valid vehicle details.');
      return;
    }
    try {
      await addDoc(collection(db, 'vehicles'), { 
        plateNumber: newVehicle.plateNumber, 
        type: newVehicle.type, 
        capacity 
      });
      logAction('Add Vehicle', 'vehicles', `Registered new vehicle: ${newVehicle.plateNumber}`);
      setShowAddVehicleForm(false);
      setNewVehicle({ plateNumber: '', type: '', capacity: '' });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'vehicles');
    }
  };

  const handleDeleteVehicle = async (id: string) => {
    if (isQuotaExceeded) return;
    askConfirmation(
      'Delete Vehicle',
      'Are you sure you want to delete this vehicle? This action cannot be undone.',
      async () => {
        try {
          await deleteDoc(firestoreDoc(db, 'vehicles', id));
          logAction('Delete Vehicle', `vehicles/${id}`, `Removed vehicle record`);
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, `vehicles/${id}`);
        }
      }
    );
  };

  const handleQuickConfirm = async (reg: Registration) => {
    if (isQuotaExceeded || !reg.id) return;
    const timeToUse = localTimes[reg.id] || reg.pickupTime;
    if (!reg.pickupPoint || reg.pickupPoint === 'Pending Admin Assignment') {
      showAlert('Missing Information', 'กรุณาระบุจุดรับก่อนยืนยัน (Please specify pickup point before confirming)');
      return;
    }
    if (!timeToUse) {
      showAlert('Missing Information', 'กรุณาระบุเวลารถออกก่อนยืนยัน (Please specify pickup time before confirming)');
      return;
    }
    try {
      const payload: Record<string, any> = {
        status: 'verified',
        pickupTime: timeToUse,
        updatedAt: serverTimestamp(),
      };
      if (!reg.assignedAdminName) {
        payload.assignedAdminUid = currentUser?.uid || null;
        payload.assignedAdminName = currentAdminDisplayName.slice(0, 160);
        payload.assignedAdminEmail = currentUser?.email ? currentUser.email.toLowerCase().slice(0, 160) : null;
        payload.assignedAdminAt = serverTimestamp();
        payload.assignedAdminBy = currentAdminDisplayName.slice(0, 160);
      }
      await updateDoc(firestoreDoc(db, 'registrations', reg.id), payload);
      // Clear local time after successful update
      setLocalTimes(prev => {
        const next = { ...prev };
        delete next[reg.id!];
        return next;
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `registrations/${reg.id}`);
    }
  };

  const handleReplyMessage = async (id: string) => {
    if (isQuotaExceeded) return;
    setPromptModal({
      isOpen: true,
      title: 'Reply to Passenger',
      message: 'Send a status update or message to the employee.',
      placeholder: 'e.g. Driver is arriving in 5 minutes...',
      type: 'textarea',
      icon: 'message',
      onConfirm: async (message) => {
        try {
          await updateDoc(firestoreDoc(db, 'registrations', id), { 
            delayMessage: message,
            status: 'verified'
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, `registrations/${id}`);
        }
      }
    });
  };

  const handleDelete = async (id: string) => {
    if (isQuotaExceeded) return;
    askConfirmation(
      'Delete Registration',
      'คุณแน่ใจหรือไม่ว่าต้องการลบข้อมูลการจองนี้? (Are you sure you want to delete this registration?)',
      async () => {
        try {
          await deleteDoc(firestoreDoc(db, 'registrations', id));
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, `registrations/${id}`);
        }
      }
    );
  };

  const handleClearCompletedRegistrations = async () => {
    if (isQuotaExceeded) return;
    askConfirmation(
      'Clear Completed Records',
      'This will delete ALL records with "completed" or "rejected" status. This helps clear the view but keeps pending/scheduled trips. Continue?',
      async () => {
        try {
          setLoading(true);
          let totalDeleted = 0;
          let hasMore = true;

          while (hasMore) {
            const q = query(
              collection(db, 'registrations'),
              where('status', 'in', ['completed', 'rejected']),
              limit(500)
            );
            const snap = await getDocs(q);
            if (snap.empty) {
              hasMore = false;
              break;
            }

            const batch = writeBatch(db);
            snap.docs.forEach(d => batch.delete(d.ref));
            await batch.commit();
            totalDeleted += snap.size;

            if (snap.size < 500) hasMore = false;
          }

          setLoading(false);
          if (totalDeleted === 0) {
            showAlert('No Data', 'No completed or rejected records found.');
          } else {
            showAlert('Success', `Deleted ${totalDeleted} completed/rejected records.`);
            logAction('Manual Cleanup', 'registrations', `Deleted ${totalDeleted} completed/rejected records`);
          }
        } catch (err) {
          setLoading(false);
          handleFirestoreError(err, OperationType.DELETE, 'registrations');
        }
      }
    );
  };

  const handleResetAllAssignments = async () => {
    if (isQuotaExceeded) return;
    askConfirmation(
      'Reset All Assignments',
      'This will remove assigned drivers and vehicles from ALL pending and verified tickets. Continue?',
      async () => {
        try {
          setLoading(true);
          const q = query(
            collection(db, 'registrations'),
            where('status', 'in', ['pending', 'verified', 'acknowledged', 'assigned'])
          );
          const snap = await getDocs(q);
          
          if (snap.empty) {
            setLoading(false);
            showAlert('Done', 'No active assignments found to reset.');
            return;
          }

          const batch = writeBatch(db);
          snap.docs.forEach(d => {
            batch.update(d.ref, {
              driverId: null,
              driverName: null,
              driverPhone: null,
              vehicleAssigned: null,
              updatedAt: serverTimestamp()
            });
          });
          
          await batch.commit();
          setLoading(false);
          showAlert('Reset Complete', `Successfully removed assignments from ${snap.size} tickets.`);
          logAction('Reset Assignments', 'registrations', `User cleared assignments for all ${snap.size} active tickets`);
        } catch (err) {
          setLoading(false);
          handleFirestoreError(err, OperationType.UPDATE, 'registrations/bulk-reset');
        }
      }
    );
  };

  const handleClearOldLogs = async () => {
    if (isQuotaExceeded) return;
    askConfirmation(
      'Clear Old Logs',
      'Clear system logs older than 7 days?',
      async () => {
        try {
          setLoading(true);
          const sevenDaysAgo = new Date();
          sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
          
          let totalDeleted = 0;
          let hasMore = true;

          while (hasMore) {
            const q = query(
              collection(db, 'systemLogs'), 
              where('timestamp', '<', sevenDaysAgo),
              limit(500)
            );
            const snap = await getDocs(q);
            if (snap.empty) {
              hasMore = false;
              break;
            }

            const batch = writeBatch(db);
            snap.docs.forEach(d => batch.delete(d.ref));
            await batch.commit();
            totalDeleted += snap.size;

            if (snap.size < 500) hasMore = false;
          }

          setLoading(false);
          showAlert('Logs Cleared', `Successfully deleted ${totalDeleted} old logic records.`);
          logAction('Log Maintenance', 'systemLogs', `Cleaned up ${totalDeleted} old logs`);
        } catch (err) {
          setLoading(false);
          handleFirestoreError(err, OperationType.DELETE, 'systemLogs');
        }
      }
    );
  };

  const handleWipeAllRegistrations = async () => {
    if (isQuotaExceeded) return;
    confirmModal.onConfirm = () => {}; // Reset
    
    setConfirmModal({
      isOpen: true,
      title: '⚠️ CRITICAL: WIPE ALL DATA',
      message: 'This will PERMANENTLY DELETE EVERY passenger registration record in the system (Today, Tomorrow, and History). This cannot be undone. Are you absolutely sure?',
      confirmText: 'YES, DELETE EVERYTHING',
      onConfirm: async () => {
        try {
          setConfirmModal(prev => ({ ...prev, isOpen: false }));
          setLoading(true);
          
          let totalDeleted = 0;
          let hasMore = true;
          
          while (hasMore) {
            const snap = await getDocs(query(collection(db, 'registrations'), limit(500)));
            if (snap.empty) {
              hasMore = false;
              break;
            }

            const batch = writeBatch(db);
            snap.docs.forEach(d => batch.delete(d.ref));
            await batch.commit();
            totalDeleted += snap.size;
            
            if (snap.size < 500) hasMore = false;
          }

          setLoading(false);
          showAlert('System Wiped', `Successfully deleted ${totalDeleted} records. The system is now fresh.`);
          logAction('System Wipe', 'registrations', `EMERGENCY: User wiped all ${totalDeleted} registration records`);
        } catch (err) {
          setLoading(false);
          handleFirestoreError(err, OperationType.DELETE, 'registrations');
        }
      },
      showCancel: true,
      type: 'danger'
    });
  };

  const handleCleanupHistory = async () => {
    if (isQuotaExceeded) return;
    // 30 days ago
    const dateLimit = new Date();
    dateLimit.setDate(dateLimit.getDate() - 30);
    const dateLimitStr = dateLimit.toISOString().split('T')[0];

    setConfirmModal({
      isOpen: true,
      title: 'Cleanup History Data',
      message: `This will permanently delete all registration records older than ${dateLimitStr} (30 days ago). This helps reduce database usage and improves speed. Are you sure?`,
      confirmText: 'Delete Old Data',
      onConfirm: async () => {
        try {
          setConfirmModal(prev => ({ ...prev, isOpen: false }));
          setLoading(true);
          
          const qCleanup = query(
            collection(db, 'registrations'),
            where('travelDate', '<', dateLimitStr)
          );
          
          const snapshot = await getDocs(qCleanup);
          
          if (snapshot.empty) {
            setLoading(false);
            showAlert('No Data Found', 'No records found older than 30 days.');
            return;
          }

          // Process in batches if there are many records
          const batches = [];
          for (let i = 0; i < snapshot.docs.length; i += 500) {
            const batch = writeBatch(db);
            snapshot.docs.slice(i, i + 500).forEach((doc) => {
              batch.delete(doc.ref);
            });
            batches.push(batch.commit());
          }
          
          await Promise.all(batches);
          
          setLoading(false);
          showAlert('Cleanup Successful', `Successfully removed ${snapshot.size} records older than 30 days.`);
          logAction('Database Cleanup', 'registrations', `Deleted ${snapshot.size} records older than ${dateLimitStr}`);
        } catch (err) {
          setLoading(false);
          handleFirestoreError(err, OperationType.DELETE, 'registrations');
        }
      },
      showCancel: true,
      type: 'danger',
    });
  };

  const handleUpdateUserProfile = async (uid: string, data: Partial<UserProfile>) => {
    if (isQuotaExceeded) return;
    try {
      await updateDoc(firestoreDoc(db, 'userProfiles', uid), {
        ...data,
        lastUpdatedBy: currentUser?.email
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `userProfiles/${uid}`);
    }
  };

  const handleUpdateUserPriority = async (
    uid: string,
    level: 'high' | 'medium' | 'low',
    remark?: string
  ) => {
    if (isQuotaExceeded || isWriteQuotaExceeded()) return;
    const numericPriority = priorityLevelToNumber(level);
    const cleanRemark = remark !== undefined ? remark.trim().slice(0, 300) : undefined;
    const payload: Partial<UserProfile> = {
      priority: numericPriority,
      priorityLevel: level,
      ...(cleanRemark !== undefined ? { priorityRemark: cleanRemark } : {}),
    };
    await handleUpdateUserProfile(uid, payload);

    // Cascade priority update to active registrations for priority service first
    const activeStatuses = ['pending', 'verified', 'acknowledged', 'assigned', 'en_route'];
    const activeRegs = registrations.filter(
      (r) => r.uid === uid && r.id && activeStatuses.includes(r.status)
    );
    for (const reg of activeRegs) {
      updateDoc(firestoreDoc(db, 'registrations', reg.id!), {
        priority: numericPriority,
        priorityLevel: level,
        ...(cleanRemark !== undefined ? { priorityRemark: cleanRemark || null } : {}),
      }).catch((err) => {
        if (isQuotaError(err)) markWriteQuotaExceeded(err);
      });
    }

    logAction(
      'Update User Priority',
      `userProfiles/${uid}`,
      `Priority=${level.toUpperCase()}${cleanRemark ? ` | Remark: ${cleanRemark}` : ''}`
    );
  };

  const handleDeleteUser = async (uid: string) => {
    if (isQuotaExceeded) return;
    try {
      await deleteDoc(firestoreDoc(db, 'userProfiles', uid));
      logAction('Delete User Profile', `userProfiles/${uid}`, `Removed user profile permanently`);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `userProfiles/${uid}`);
    }
  };

  const handleLogout = () => {
    logAction('Admin Logout', 'auth', `Admin ${currentUser?.email} logged out`);
    signOut(auth);
  };

  const handleInviteDriver = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isQuotaExceeded || !inviteEmail) return;
    setIsInviting(true);
    try {
      await setDoc(firestoreDoc(db, 'invitedDrivers', inviteEmail.trim().toLowerCase()), {
        email: inviteEmail.trim().toLowerCase(),
        invitedAt: serverTimestamp(),
        invitedBy: currentUser?.email
      });
      setInviteEmail('');
      showAlert("Success", `Invited ${inviteEmail} as a driver. They will be auto-approved when they login.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'invitedDrivers');
    } finally {
      setIsInviting(false);
    }
  };

  const handleReCenter = () => {
    const employeesWithLocation = filteredRegs.filter(r => r.location);
    if (employeesWithLocation.length > 0) {
      // Use the first employee's location as center or calculate bounds
      // For simplicity, we'll just use the first one or a default
      setMapCenter([
        employeesWithLocation[0].location!.latitude,
        employeesWithLocation[0].location!.longitude
      ]);
    } else {
      setMapCenter([7.0089, 100.4747]);
    }
    setMapZoom(13);
  };

  const handleCopyLink = () => {
    const link = `${window.location.origin}?tab=driver`;
    navigator.clipboard.writeText(link);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const tableRef = React.useRef<HTMLDivElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [startX, setStartX] = useState(0);
  const [scrollLeft, setScrollLeft] = useState(0);
  const [hasMoved, setHasMoved] = useState(false);

  const onMouseDown = (e: React.MouseEvent) => {
    if (!tableRef.current) return;
    // Don't start drag if clicking on buttons, inputs, selects or DriverSelector
    if ((e.target as HTMLElement).closest('button, input, select, .relative')) return;
    
    setHasMoved(false);
    setStartX(e.pageX - tableRef.current.offsetLeft);
    setScrollLeft(tableRef.current.scrollLeft);
  };

  const onMouseLeave = () => {
    setIsDragging(false);
    setHasMoved(false);
  };

  const onMouseUp = () => {
    setIsDragging(false);
    setHasMoved(false);
  };

  const onMouseMove = (e: React.MouseEvent) => {
    if (!tableRef.current || e.buttons !== 1) {
      if (isDragging) setIsDragging(false);
      return;
    }
    
    const x = e.pageX - tableRef.current.offsetLeft;
    const walk = (x - startX) * 1.5;
    
    if (!isDragging && Math.abs(x - startX) > 5) {
      setIsDragging(true);
      setHasMoved(true);
    }

    if (isDragging) {
      e.preventDefault();
      tableRef.current.scrollLeft = scrollLeft - walk;
    }
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center p-20">
        <Loader2 className="w-12 h-12 text-indigo-600 animate-spin mb-4" />
        <p className="text-gray-600 font-medium">กำลังโหลดข้อมูล...</p>
      </div>
    );
  }

  return (
    <div className="w-full max-w-[1800px] mx-auto space-y-6 pb-20 px-6 lg:px-10">
      {isQuotaExceeded && (
        <motion.div 
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          className="p-6 bg-red-600 text-white rounded-3xl flex flex-col md:flex-row items-center gap-6 shadow-2xl shadow-red-200 border-4 border-white/20"
        >
          <div className="w-16 h-16 bg-white/20 rounded-2xl flex items-center justify-center shrink-0 animate-pulse">
            <AlertCircle className="w-10 h-10" />
          </div>
          <div className="flex-1">
            <h3 className="text-xl font-black uppercase tracking-tight">Database Write Quota Exceeded (โควต้าเต็ม)</h3>
            <p className="text-sm font-bold text-red-100 mt-1">
              ปริมาณการใช้งานถึงขีดจำกัดสำหรับวันนี้แล้ว <span className="text-white underline">การ "Clean History" จะไม่ทำงานจนกว่าโควต้าจะรีเซ็ต</span> 
              ข้อมูลเก่าที่คุณเห็นเป็นเพราะระบบไม่สามารถลบข้อมูลออกจากฐานข้อมูลได้ในขณะนี้
            </p>
            <div className="flex flex-wrap gap-2 mt-4 text-[10px] font-black uppercase tracking-widest">
              <span className="bg-black/20 px-2 py-1 rounded">Read: Available</span>
              <span className="bg-white/20 px-2 py-1 rounded">Write: Suspended</span>
              <span className="bg-black/40 px-2 py-1 rounded">Reset: Daily (14:00 Thai Time)</span>
            </div>
          </div>
        </motion.div>
      )}
      <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-6 bg-white p-8 rounded-3xl shadow-sm border border-slate-100">
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 bg-indigo-600 rounded-xl flex items-center justify-center text-white shadow-lg shadow-indigo-100 shrink-0">
            <ShieldCheck className="w-7 h-7" />
          </div>
          <div>
            <h2 className="text-2xl font-black tracking-tight text-slate-900 leading-none">Admin Logistics</h2>
            <div className="flex flex-wrap items-center gap-2 mt-1">
              <p className="text-[10px] font-bold text-indigo-500 uppercase tracking-widest">
                {isMasterAdmin ? 'Admin Master · ควบคุมทั้งหมด' : 'Admin Logistic · เห็นเฉพาะงานที่ได้รับมอบหมาย'}
              </p>
              {isMasterAdmin ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-amber-400 text-amber-950 text-[9px] font-black rounded-full uppercase tracking-tight">
                  <Crown className="w-2.5 h-2.5" />
                  Admin Master
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-sky-100 text-sky-800 text-[9px] font-black rounded-full uppercase tracking-tight border border-sky-200">
                  <Lock className="w-2.5 h-2.5" />
                  Admin Logistic (Scoped)
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap lg:flex-nowrap items-center gap-3">
          <button
            type="button"
            data-alert-bell-trigger="true"
            onClick={() => window.dispatchEvent(new CustomEvent('toggle-admin-alert-bell'))}
            title="เปิดการแจ้งเตือน Admin Logistics (การจองใหม่และข้อความจากผู้โดยสาร)"
            className={cn(
              "relative flex items-center gap-2 px-3.5 py-2 rounded-xl font-bold text-xs transition-all border",
              alertCounts.unreadCount > 0
                ? "bg-amber-50 text-amber-900 border-amber-300 shadow-sm hover:bg-amber-100"
                : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100"
            )}
          >
            {alertCounts.unreadCount > 0 ? (
              <BellRing className="w-4 h-4 text-amber-600 animate-bounce" />
            ) : (
              <Bell className="w-4 h-4 text-slate-500" />
            )}
            <span>Alert Bell</span>
            {alertCounts.unreadCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-red-600 text-white text-[10px] font-black leading-none tabular-nums">
                {alertCounts.unreadCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              setHistoryScope('all');
              setActiveTab('history');
            }}
            title="คลิกเพื่อตรวจสอบและรีวิวประวัติการเดินทาง & ค่าเดินทาง (Click to check & review history)"
            className="flex items-center gap-2 bg-slate-50 hover:bg-indigo-50 px-3 py-2 rounded-xl border border-slate-200 hover:border-indigo-300 transition-all cursor-pointer group"
          >
            <Clock className="w-4 h-4 text-indigo-600 group-hover:scale-110 transition-transform" />
            <span className="text-xs font-black text-slate-700 tabular-nums lowercase">
              {format(currentTime, 'dd MMM | HH:mm:ss', { locale: th })}
            </span>
            <span className="px-2 py-0.5 bg-indigo-100 text-indigo-700 rounded-md text-[10px] font-black flex items-center gap-1">
              <History className="w-3 h-3" /> History ({registrations.length})
            </span>
          </button>
          
          <div className="h-8 w-px bg-slate-100 hidden lg:block" />

          <button 
            onClick={() => setShowTripSummary(true)}
            className="flex items-center gap-2 px-4 py-2 text-indigo-600 bg-indigo-50 hover:bg-indigo-100 rounded-xl font-bold text-xs transition-all border border-indigo-100"
          >
            <ClipboardList className="w-4 h-4" />
            Summary
          </button>

          <button 
            onClick={handleDownloadExcel}
            className="flex items-center gap-2 px-4 py-2 text-emerald-600 bg-emerald-50 hover:bg-emerald-100 rounded-xl font-bold text-xs transition-all border border-emerald-100"
            title="Download all data as Excel"
          >
            <Download className="w-4 h-4" />
            Excel
          </button>

          <button 
            onClick={handleLogout}
            className="p-2 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-xl transition-all"
            title="Log Out"
          >
            <LogOut className="w-5 h-5" />
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-4 bg-white p-2 rounded-2xl shadow-sm border border-slate-100 sticky top-24 z-40">
        <div className="flex flex-wrap gap-1">
          {[
            { id: 'daily', label: 'Daily', icon: ClipboardList, masterOnly: false, primaryMasterOnly: false },
            { id: 'schedules', label: 'Schedules', icon: Clock, masterOnly: false, primaryMasterOnly: false },
            { id: 'tracking', label: 'Tracking', icon: Crosshair, masterOnly: false, primaryMasterOnly: false },
            { id: 'history', label: 'History', icon: History, masterOnly: false, primaryMasterOnly: false },
            { id: 'drivers', label: 'Drivers', icon: Users, masterOnly: true, primaryMasterOnly: false },
            { id: 'vehicles', label: 'Vehicles', icon: Truck, masterOnly: true, primaryMasterOnly: false },
            { id: 'users', label: 'Users', icon: ShieldCheck, masterOnly: true, primaryMasterOnly: false },
            { id: 'admins', label: 'Admins & Permissions', icon: KeyRound, masterOnly: true, primaryMasterOnly: true },
            { id: 'logs', label: 'Logs', icon: FileText, masterOnly: true, primaryMasterOnly: false },
            { id: 'settings', label: 'Settings', icon: MapIcon, masterOnly: true, primaryMasterOnly: false },
          ]
            .filter((tab) => (tab.primaryMasterOnly ? isPrimaryMasterAdmin : isMasterAdmin || !tab.masterOnly))
            .map((tab) => (
            <button 
              key={tab.id}
              onClick={() => setActiveTab(tab.id as any)}
              title={tab.primaryMasterOnly ? 'เฉพาะ Niti Nopmak เท่านั้น' : undefined}
              className={cn(
                "px-4 py-2.5 rounded-xl text-xs font-black uppercase tracking-tight flex items-center gap-2 transition-all",
                activeTab === tab.id ? "bg-indigo-600 text-white shadow-lg shadow-indigo-100" : "text-slate-500 hover:bg-slate-50"
              )}
            >
              <tab.icon className="w-4 h-4" />
              {tab.label}
              {(tab.id === 'history' || tab.id === 'users') && activeCostDiscussionCount > 0 && (
                <span className={cn(
                  "px-1.5 py-0.5 rounded-full text-[9px] font-black",
                  activeTab === tab.id ? "bg-white text-indigo-700" : "bg-amber-100 text-amber-800"
                )}>
                  {activeCostDiscussionCount}
                </span>
              )}
              {tab.id === 'admins' && (
                <span className={cn(
                  "px-1.5 py-0.5 rounded-full text-[9px] font-black",
                  activeTab === tab.id ? "bg-white text-indigo-700" : "bg-indigo-100 text-indigo-700"
                )}>
                  {discoveredAdmins.filter((a) => a.status === 'active').length}
                </span>
              )}
            </button>
          ))}
        </div>

        {activeTab === 'daily' && (
          <div className="flex items-center gap-2 pr-2">
            <button 
              onClick={() => setShowMap(!showMap)}
              className={cn(
                "p-2 rounded-xl border transition-all flex items-center gap-2 font-bold text-xs",
                showMap ? "bg-slate-900 text-white border-slate-900" : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
              )}
            >
              <MapIcon className="w-4 h-4" />
              {showMap ? 'Hide Map' : 'Show Map'}
            </button>
            <div className="flex flex-wrap items-center gap-2 bg-slate-50 px-3 py-1.5 rounded-xl border border-slate-200">
              <input 
                type="checkbox" 
                id="showAll" 
                checked={showAllDates}
                onChange={(e) => setShowAllDates(e.target.checked)}
                className="w-3.5 h-3.5 text-indigo-600 rounded border-gray-300 focus:ring-indigo-500"
              />
              <label htmlFor="showAll" className="text-[10px] font-black text-slate-500 cursor-pointer">ALL</label>
              <div className="h-4 w-px bg-slate-200 mx-0.5" />
              <input 
                type="date" 
                value={selectedDate}
                onChange={(e) => {
                  setSelectedDate(e.target.value);
                  setShowAllDates(false);
                }}
                className="bg-transparent border-none focus:ring-0 outline-none text-[11px] font-black text-indigo-900"
              />
              <div className="h-4 w-px bg-slate-200 mx-0.5" />
              <button
                type="button"
                onClick={() => setShowBookingCalendar(true)}
                title="ขยายปฏิทินดูวันที่มีงานจองรถของลูกค้า เพื่อกดคุยงาน นัดหมาย และเสนอราคา"
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-black shadow-xs transition-all cursor-pointer"
              >
                <CalendarCheck className="w-3.5 h-3.5" />
                <span>ปฏิทินงาน</span>
                <Maximize2 className="w-3 h-3 opacity-80" />
              </button>
            </div>
            {isMasterAdmin && (
              <button
                onClick={handleAutoAssignAll}
                className="flex items-center gap-2 bg-amber-400 text-amber-900 px-3 py-2 rounded-xl font-black text-[11px] uppercase hover:bg-amber-500 transition-all shadow-sm"
              >
                <Sparkles className="w-3.5 h-3.5" />
                Auto-Fleet
              </button>
            )}
          </div>
        )}
      </div>

      {activeTab === 'daily' ? (
        <>
          <AnimatePresence>
            {showMap && (
          <motion.div 
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden"
          >
            <div className="bg-white p-4 rounded-2xl shadow-sm border border-gray-100 h-[500px] relative z-0">
              <div className="absolute top-6 right-6 z-[1000] flex flex-col gap-2">
                <button 
                  onClick={() => {
                    setIsEditingPoints(!isEditingPoints);
                    setIsEditingDestinations(false);
                  }}
                  className={cn(
                    "px-4 py-2 rounded-xl font-bold text-sm shadow-lg flex items-center gap-2 transition-all",
                    isEditingPoints ? "bg-red-500 text-white" : "bg-white text-indigo-600 border border-indigo-100"
                  )}
                >
                  {isEditingPoints ? <XCircle className="w-4 h-4" /> : <Edit2 className="w-4 h-4" />}
                  {isEditingPoints ? 'Stop Editing Points' : 'Edit Pickup Points'}
                </button>
                <button 
                  onClick={() => {
                    setIsEditingDestinations(!isEditingDestinations);
                    setIsEditingPoints(false);
                  }}
                  className={cn(
                    "px-4 py-2 rounded-xl font-bold text-sm shadow-lg flex items-center gap-2 transition-all",
                    isEditingDestinations ? "bg-red-500 text-white" : "bg-white text-indigo-600 border border-indigo-100"
                  )}
                >
                  {isEditingDestinations ? <XCircle className="w-4 h-4" /> : <MapIcon className="w-4 h-4" />}
                  {isEditingDestinations ? 'Stop Editing Destinations' : 'Edit Destination points'}
                </button>
                <button 
                  onClick={handleReCenter}
                  className="px-4 py-2 bg-white text-indigo-600 border border-indigo-100 rounded-xl font-bold text-sm shadow-lg flex items-center gap-2 hover:bg-gray-50 transition-all"
                >
                  <Crosshair className="w-4 h-4" />
                  Re-center
                </button>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={coordSearch}
                    onChange={(e) => setCoordSearch(e.target.value)}
                    placeholder="lat, lng (e.g. 7.013, 100.368)"
                    className="px-3 py-2 border border-gray-200 rounded-xl text-sm w-64 shadow-lg focus:ring-2 focus:ring-indigo-500 outline-none"
                  />
                  <button
                    onClick={handleCoordSearch}
                    className="px-4 py-2 bg-indigo-600 text-white rounded-xl font-bold text-sm shadow-lg hover:bg-indigo-700 transition-all"
                  >
                    Search
                  </button>
                </div>
                {(isEditingPoints || isEditingDestinations) && (
                  <div className="bg-white/90 backdrop-blur p-3 rounded-xl border border-red-100 text-[10px] font-bold text-red-600 shadow-lg">
                    TIP: Click on map to add {isEditingPoints ? 'pickup point' : 'destination'}. Drag any marker to move.
                  </div>
                )}
              </div>
              <MapContainer 
                id="admin-main-map"
                key={`admin-main-map-${activeTab}-${showMap}`}
                center={mapCenter} 
                zoom={mapZoom} 
                style={{ height: '100%', width: '100%', borderRadius: '1rem' }}
              >
                <TileLayer
                  url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                  attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                />
                
                {/* Driver Locations */}
                {driverLocations.filter(l => l.status !== 'offline' && typeof l.lat === 'number' && typeof l.lng === 'number').map(loc => (
                  <Marker key={loc.driverId} position={[loc.lat, loc.lng]} icon={DriverCarIcon}>
                    <Popup>
                      <div className="text-center p-1">
                        <p className="font-bold text-blue-600">{loc.driverName}</p>
                        <p className="text-[10px] uppercase font-black text-slate-400">{loc.status}</p>
                        <p className="text-[9px] text-slate-500">Last update: {loc.lastUpdate?.toDate ? format(loc.lastUpdate.toDate(), 'HH:mm:ss') : 'Just now'}</p>
                      </div>
                    </Popup>
                  </Marker>
                ))}
                
                <MapEvents 
                  onMapClick={isEditingPoints ? handleAddPickupPoint : handleAddDestination} 
                  enabled={isEditingPoints || isEditingDestinations} 
                />
                
                <ChangeView center={mapCenter} zoom={mapZoom} />

                {/* Destinations (Bases) */}
                {destinations.filter(d => typeof d.lat === 'number' && typeof d.lng === 'number').map((dest) => (
                  <Marker 
                    key={dest.id} 
                    position={[dest.lat, dest.lng]} 
                    icon={DestinationIcon}
                    draggable={isEditingPoints || isEditingDestinations}
                    eventHandlers={{
                      dragend: (e) => {
                        const marker = e.target;
                        const position = marker.getLatLng();
                        if (dest.id) {
                          handleUpdateDestination(dest.id, position.lat, position.lng);
                        }
                      },
                    }}
                  >
                    <Popup>
                      <div className="p-2 space-y-3 min-w-[200px]">
                        <p className="text-xs font-bold border-b pb-1">Base: {dest.name}</p>
                        
                        <div className="space-y-1">
                          <label className="text-[9px] font-bold text-gray-400 uppercase">Assign Driver to All</label>
                          <DriverSelector 
                            drivers={drivers}
                            onSelect={(id) => handleDestinationDriverUpdate(dest.name, id)}
                            workload={driverWorkload}
                          />
                          <p className="text-[8px] text-gray-400 italic">Assigns to all passengers going to this base</p>
                        </div>

                        {dest.description && <p className="text-[10px] text-indigo-500 font-medium">{dest.description}</p>}
                        {(isEditingPoints || isEditingDestinations) && <p className="text-[10px] text-gray-500">Drag to move base</p>}
                      </div>
                    </Popup>
                  </Marker>
                ))}

                {/* Pickup Point Markers */}
                {pickupPoints.filter(p => typeof p.lat === 'number' && typeof p.lng === 'number').map((point) => (
                  <Marker 
                    key={point.id} 
                    position={[point.lat, point.lng]}
                    icon={PickupIcon}
                    draggable={isEditingPoints || isEditingDestinations}
                    eventHandlers={{
                      dragend: (e) => {
                        const marker = e.target;
                        const position = marker.getLatLng();
                        if (point.id) handleUpdatePickupPoint(point.id, position.lat, position.lng);
                      },
                    }}
                  >
                    <Popup>
                      <div className="p-2 space-y-3 min-w-[200px]">
                        <div className="border-b pb-1">
                          <p className="text-xs font-bold">Pickup Point: {point.name}</p>
                          <div className="mt-2 space-y-1">
                            <label className="text-[9px] font-bold text-gray-400 uppercase">Assign Driver to All</label>
                            <DriverSelector 
                              drivers={drivers}
                              onSelect={(id) => handlePointDriverUpdate(point.name, id)}
                              workload={driverWorkload}
                              recommendedDriverId={point.defaultDriverId}
                            />
                            <p className="text-[8px] text-gray-400 italic">Assigns to all passengers at this point</p>
                          </div>
                        </div>
                        
                        {/* Group Info in Popup */}
                        {Object.values(groups).filter(g => g.point === point.name).map((g, i) => (
                          <div key={i} className="space-y-1 bg-gray-50 p-2 rounded">
                            <p className="text-[10px] font-bold text-indigo-600">To: {g.destination}</p>
                            <p className="text-[10px] text-gray-500">{g.count} Passengers</p>
                            
                            <div className="space-y-1 mt-1">
                              <label className="text-[9px] font-bold text-gray-400 uppercase">Assign Driver</label>
                              <DriverSelector 
                                drivers={drivers}
                                selectedDriverId={drivers.find(d => d.name === g.driver)?.id}
                                onSelect={(id) => handleGroupDriverUpdate(g.point, g.destination, id)}
                                workload={driverWorkload}
                              recommendedDriverId={
                                (() => {
                                  const assignment = getAutoAssignmentForReg({ pickupPoint: g.point, destination: g.destination } as any);
                                  return assignment.autoDriverId;
                                })()
                              }
                            />
                          </div>
                        </div>
                      ))}

                      {isEditingPoints && (
                        <div className="flex gap-2 pt-1 border-t mt-2">
                            <button 
                              onClick={() => point.id && handleRenamePickupPoint(point.id, point.name)}
                              className="text-[10px] bg-indigo-50 text-indigo-600 px-2 py-1 rounded font-black flex-1"
                            >
                              Rename
                            </button>
                            <button 
                              onClick={() => point.id && handleDeletePickupPoint(point.id)}
                              className="text-[10px] bg-red-50 text-red-600 px-2 py-1 rounded font-black flex-1"
                            >
                              Delete
                            </button>
                          </div>
                      )}
                      </div>
                    </Popup>
                  </Marker>
                ))}

                {/* Searched Coordinate Point Marker */}
                {searchedCoord && (
                  <Marker position={searchedCoord} icon={SearchedLocationIcon}>
                    <Popup>
                      <div className="p-2 text-center space-y-2 min-w-[180px]">
                        <p className="font-black text-red-600 text-xs">🎯 ตำแหน่งที่ค้นหา (Searched Point)</p>
                        <p className="font-mono text-xs text-slate-700 bg-slate-50 py-1 rounded border border-slate-200">
                          {searchedCoord[0].toFixed(5)}, {searchedCoord[1].toFixed(5)}
                        </p>
                        <button
                          onClick={() => {
                            setNewPoint(prev => ({ ...prev, lat: searchedCoord[0].toString(), lng: searchedCoord[1].toString() }));
                            setShowAddPointForm(true);
                          }}
                          className="w-full py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-[10px] font-bold shadow-sm transition-all"
                        >
                          + สร้างจุดรับที่พิกัดนี้ (Add Point)
                        </button>
                      </div>
                    </Popup>
                  </Marker>
                )}

                {/* Real-time Passenger Call / GPS Locations */}
                {filteredRegs.filter(r => r.location?.latitude && r.location?.longitude).map((pReg) => (
                  <Marker 
                    key={`p-loc-${pReg.id}`} 
                    position={[pReg.location!.latitude, pReg.location!.longitude]}
                    icon={PassengerCallIcon}
                  >
                    <Popup>
                      <div className="p-2 space-y-2 min-w-[220px]">
                        <div className="flex items-center gap-1.5 text-xs font-black text-red-600 border-b pb-1">
                          <Radio className="w-3.5 h-3.5" />
                          <span>{pReg.isCallDriver ? '⚡ เรียกรถด่วน (Call Driver)' : 'พิกัดรับผู้โดยสาร'}</span>
                        </div>
                        <div>
                          <p className="font-bold text-slate-900 text-xs">{pReg.fullName}</p>
                          <p className="text-[11px] text-slate-600 font-bold">ไปยัง: {pReg.destination}</p>
                          <p className="text-[10px] font-mono text-slate-500">
                            พิกัด: {pReg.location!.latitude.toFixed(5)}, {pReg.location!.longitude.toFixed(5)}
                          </p>
                          {pReg.passengerLocationNotes && (
                            <p className="text-[10px] text-amber-700 italic mt-0.5">
                              จุดสังเกต: {pReg.passengerLocationNotes}
                            </p>
                          )}
                        </div>
                        <div className="space-y-1">
                          <label className="text-[9px] font-bold text-slate-400 uppercase">สั่งการคนขับ (Assign Driver)</label>
                          <DriverSelector 
                            drivers={drivers}
                            selectedDriverId={drivers.find(d => d.name === pReg.driverName)?.id}
                            onSelect={(id) => pReg.id && handleDriverSelect(pReg.id, id)}
                            workload={driverWorkload}
                            targetDestination={pReg.destination}
                            availabilitySlots={driverAvailability}
                            ticketDate={pReg.travelDate}
                            userProfiles={userProfiles}
                          />
                        </div>
                        <button
                          onClick={() => window.open(`https://www.google.com/maps/dir/?api=1&destination=${pReg.location!.latitude},${pReg.location!.longitude}`, '_blank')}
                          className="w-full py-1.5 bg-red-600 hover:bg-red-700 text-white rounded-lg text-[10px] font-bold text-center"
                        >
                          เปิด Google Maps นำทาง
                        </button>
                      </div>
                    </Popup>
                  </Marker>
                ))}

                {/* Employee Markers removed as per request */}
              </MapContainer>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-4 mb-6">
        <div className="bg-white p-5 rounded-2xl shadow-sm border border-slate-100">
          <p className="text-xs text-slate-400 font-black uppercase tracking-widest mb-2">TOTAL</p>
          <div className="flex items-baseline gap-1">
            <p className="text-2xl font-black text-indigo-600">{filteredRegs.length}</p>
            <span className="text-[10px] font-bold text-slate-300 uppercase tracking-tighter">Bookings</span>
          </div>
        </div>
        
        {Object.entries(destinationStats).map(([dest, count]) => {
          const isHIB = dest.toLowerCase().includes('hib');
          const isSIB = dest.toLowerCase().includes('sib');
          const colorClass = isHIB ? 'text-blue-600' : isSIB ? 'text-emerald-600' : 'text-purple-600';
          
          return (
            <div key={dest} className="bg-white p-5 rounded-2xl shadow-sm border border-slate-100">
              <p className="text-xs text-slate-400 font-black uppercase tracking-widest mb-2 truncate" title={dest}>{dest}</p>
              <div className="flex items-baseline gap-1">
                <p className={cn("text-2xl font-black", colorClass)}>{count}</p>
                <span className="text-[10px] font-bold text-slate-300 uppercase tracking-tighter">Pax</span>
              </div>
            </div>
          );
        })}

        <div className="bg-white p-5 rounded-2xl shadow-sm border border-slate-100">
          <p className="text-xs text-slate-400 font-black uppercase tracking-widest mb-2">PENDING</p>
          <div className="flex items-baseline gap-1">
            <p className="text-2xl font-black text-orange-500">{filteredRegs.filter(r => r.status === 'pending').length}</p>
            <span className="text-[10px] font-bold text-slate-300 uppercase tracking-tighter">New</span>
          </div>
        </div>
        <div className="bg-white p-5 rounded-2xl shadow-sm border border-slate-100">
          <p className="text-xs text-slate-400 font-black uppercase tracking-widest mb-2">DONE</p>
          <div className="flex items-baseline gap-1">
            <p className="text-2xl font-black text-green-600">{filteredRegs.filter(r => r.status === 'acknowledged').length}</p>
            <span className="text-[10px] font-bold text-slate-300 uppercase tracking-tighter">Conf</span>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Groups / Pickup Points Analysis */}
        <div className="space-y-6">
          <h3 className="text-xl font-bold text-gray-800 flex items-center gap-2">
            <Users className="w-6 h-6 text-indigo-500" /> Pickup Groups
          </h3>
          <div className="space-y-4">
            {Object.values(groups).map((group, idx) => (
              <motion.div 
                key={idx}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                className="bg-white p-5 rounded-2xl border border-gray-100 shadow-sm hover:shadow-md transition-all"
              >
                <div className="flex justify-between items-start mb-3">
                  <div>
                    <h4 className="font-bold text-gray-900">{group.point}</h4>
                    <p className="text-xs text-gray-500">To: {group.destination}</p>
                  </div>
                  <span className={cn(
                    "px-3 py-1 rounded-full text-xs font-black",
                    group.count >= 10 ? "bg-red-100 text-red-600" : "bg-indigo-100 text-indigo-600"
                  )}>
                    {group.count} Pax
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <div className="flex-1 h-2 bg-gray-100 rounded-full overflow-hidden">
                    <div 
                      className={cn(
                        "h-full transition-all duration-500",
                        group.count > getCapacity(group.vehicle) ? "bg-red-500" : "bg-indigo-500"
                      )}
                      style={{ width: `${Math.min((group.count / getCapacity(group.vehicle)) * 100, 100)}%` }}
                    />
                  </div>
                  <span className="text-xs text-gray-400 font-bold">Max {getCapacity(group.vehicle)}</span>
                </div>
                <div className="mt-3 flex flex-col gap-2">
                  <div className="flex items-center justify-between text-xs font-bold">
                    <div className="flex items-center gap-1 text-gray-500">
                      <Car className="w-3.5 h-3.5" />
                      <span>{group.vehicle === 'Pending Assignment' ? `Suggest: ${group.count <= 4 ? 'Sedan' : group.count <= 11 ? 'Van' : 'Bus'}` : group.vehicle}</span>
                    </div>
                    <div className="flex items-center gap-1">
                      <User className="w-3.5 h-3.5 text-indigo-500" />
                      <span className={cn(
                        group.driver === 'No Driver' ? "text-gray-400" : "text-indigo-600"
                      )}>
                        {group.driver}
                      </span>
                    </div>
                  </div>
                  {group.driverPhone && (
                    <div className="flex items-center gap-1 text-xs text-gray-400 font-medium">
                      <Phone className="w-3 h-3" />
                      {group.driverPhone}
                    </div>
                  )}
                  <div className="mt-2">
                    <DriverSelector 
                      drivers={drivers}
                      selectedDriverId={drivers.find(d => d.name === group.driver)?.id}
                      onSelect={(id) => handleGroupDriverUpdate(group.point, group.destination, id)}
                      workload={driverWorkload}
                      targetDestination={group.destination}
                      recommendedDriverId={
                        (() => {
                          const assignment = getAutoAssignmentForReg({ pickupPoint: group.point, destination: group.destination } as any);
                          return assignment.autoDriverId;
                        })()
                      }
                      placeholder="Quick Assign Driver"
                    />
                  </div>
                </div>
              </motion.div>
            ))}
            {Object.keys(groups).length === 0 && (
              <div className="p-10 text-center bg-gray-50 rounded-2xl border border-dashed border-gray-200 text-gray-400">
                ไม่มีข้อมูลกลุ่มในวันนี้
              </div>
            )}
          </div>
        </div>

        {/* Detailed List */}
        <div className="lg:col-span-2 space-y-6">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <h3 className="text-xl font-bold text-gray-800 flex items-center gap-2">
              <ClipboardList className="w-6 h-6 text-indigo-500" /> Passenger List
            </h3>
            <div className="flex flex-wrap items-center gap-2.5 flex-1 justify-end">
              {isMasterAdmin ? (
                <select
                  value={adminOwnerFilter}
                  onChange={(e) => setAdminOwnerFilter(e.target.value)}
                  aria-label="Filter by Admin Owner"
                  className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-700 outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  <option value="all">ผู้รับผิดชอบ: ทั้งหมด</option>
                  <option value="mine">งานของฉัน ({currentAdminDisplayName})</option>
                  <option value="unassigned">ยังไม่ระบุ Admin ผู้รับผิดชอบ</option>
                  {adminOptions.map((adm) => (
                    <option key={adm.email} value={adm.email}>
                      {adm.name} [{adm.adminLevel === 'logistic' ? 'Logistic' : 'Master'}] ({adminOpenWorkload[adm.email.toLowerCase()] || 0} Open)
                    </option>
                  ))}
                </select>
              ) : (
                <span className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-sky-50 border border-sky-200 text-sky-800 text-xs font-bold">
                  <Lock className="w-3.5 h-3.5 shrink-0" />
                  <span>แสดงเฉพาะงานที่ได้รับมอบหมาย ({filteredRegs.length})</span>
                </span>
              )}
              <div className="relative flex-1 min-w-[200px] max-w-sm">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                <input 
                  type="text"
                  placeholder="Search passenger, driver, admin or id..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="w-full pl-10 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none text-sm transition-all"
                />
              </div>
            </div>
          </div>

          {/* Urgent Call Driver & Rejected Alerts Banner */}
          {(() => {
            const urgentCalls = filteredRegs.filter(r => (r.isCallDriver || r.bookingType === 'on_demand') && (r.status === 'pending' || !r.driverId));
            const rejectedTickets = filteredRegs.filter(r => r.driverResponseStatus === 'rejected' || r.status === 'driver_rejected');
            
            if (urgentCalls.length === 0 && rejectedTickets.length === 0) return null;

            return (
              <div className="space-y-3">
                {urgentCalls.length > 0 && (
                  <div className="p-4 bg-gradient-to-r from-red-500 to-rose-600 text-white rounded-2xl shadow-lg shadow-red-100 flex items-center justify-between gap-4 animate-pulse">
                    <div className="flex items-center gap-3">
                      <Radio className="w-6 h-6 text-white shrink-0 animate-ping" />
                      <div>
                        <h4 className="font-black text-sm">
                          ⚡ มีคำขอเรียกรถด่วน {urgentCalls.length} รายการ รอสั่งการคนขับ! (Urgent Call Driver)
                        </h4>
                        <p className="text-xs text-red-100 font-medium">
                          ผู้โดยสารกดยืนยันพิกัด GPS รอให้ Admin เลือกคนขับไปรับโดยเร็วที่สุด
                        </p>
                      </div>
                    </div>
                  </div>
                )}
                {rejectedTickets.length > 0 && (
                  <div className="p-4 bg-amber-500 text-white rounded-2xl shadow-lg shadow-amber-100 flex items-center justify-between gap-4">
                    <div className="flex items-center gap-3">
                      <AlertCircle className="w-6 h-6 text-white shrink-0" />
                      <div>
                        <h4 className="font-black text-sm">
                          คนขับปฏิเสธงาน {rejectedTickets.length} รายการ (Driver Rejected Tickets)
                        </h4>
                        <p className="text-xs text-amber-100 font-medium">
                          โปรดตรวจสอบเหตุผลการปฏิเสธในตารางด้านล่าง และเลือกคนขับท่านอื่นแทนทันที
                        </p>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            );
          })()}

          <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
            <div 
              ref={tableRef}
              onMouseDown={onMouseDown}
              onMouseLeave={onMouseLeave}
              onMouseUp={onMouseUp}
              onMouseMove={onMouseMove}
              className={cn(
                "overflow-x-auto selection:bg-indigo-100",
                isDragging ? "cursor-grabbing" : "cursor-grab"
              )}
            >
              <table className="w-full text-left min-w-[1150px]">
                <thead>
                  <tr className="text-xs font-bold text-gray-400 uppercase tracking-wider bg-gray-50">
                    <th className="px-6 py-4">Passenger / Route</th>
                    <th className="px-6 py-4">Vehicle / Driver</th>
                    <th className="px-6 py-4">Admin Owner</th>
                    <th className="px-6 py-4">Status / Delay</th>
                    <th className="px-6 py-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50">
                  {filteredRegs.map((reg) => (
                    <tr key={reg.id} className={cn(
                      "hover:bg-gray-50/50 transition-colors",
                      (reg.isCallDriver && reg.status === 'pending') ? "bg-red-50/30" :
                      reg.driverResponseStatus === 'rejected' ? "bg-red-50/40" : ""
                    )}>
                      <td className="px-6 py-4">
                        <div className="flex flex-col gap-3">
                          <div className="flex flex-col border-b border-gray-100 pb-2 mb-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-bold text-gray-900">{reg.fullName}</span>
                              {(() => {
                                const liveProfile = userProfileByUid[reg.uid];
                                const lvl = getPriorityLevel(
                                  liveProfile?.priority ?? reg.priority,
                                  liveProfile?.priorityLevel ?? reg.priorityLevel
                                );
                                const remark = liveProfile?.priorityRemark ?? reg.priorityRemark;
                                if (lvl === 'high') {
                                  return (
                                    <span
                                      className="px-2 py-0.5 bg-rose-600 text-white rounded-md text-[9px] font-black uppercase tracking-wider shadow-sm"
                                      title={remark || 'ผู้โดยสารใช้บริการประจำ (Priority Service First)'}
                                    >
                                      HIGH PRIORITY · บริการก่อน{remark ? ` (${remark})` : ''}
                                    </span>
                                  );
                                }
                                if (lvl === 'medium') {
                                  return (
                                    <span
                                      className="px-2 py-0.5 bg-amber-100 text-amber-800 border border-amber-200 rounded-md text-[9px] font-black uppercase tracking-wider"
                                      title={remark || 'ผู้โดยสารใช้บริการสม่ำเสมอ'}
                                    >
                                      MEDIUM{remark ? ` · ${remark}` : ''}
                                    </span>
                                  );
                                }
                                return remark ? (
                                  <span className="px-2 py-0.5 bg-slate-100 text-slate-600 rounded-md text-[9px] font-bold">
                                    LOW · {remark}
                                  </span>
                                ) : null;
                              })()}
                              <span className="text-[10px] font-mono bg-indigo-50 text-indigo-600 px-1.5 py-0.5 rounded border border-indigo-100" title="Booking ID">
                                #{reg.id?.substring(0, 8).toUpperCase()}
                              </span>
                              {(reg.isCallDriver || reg.bookingType === 'on_demand') && (
                                <span className="px-2 py-0.5 bg-red-100 text-red-700 rounded-md text-[9px] font-black uppercase tracking-wider flex items-center gap-1 animate-pulse">
                                  <Radio className="w-2.5 h-2.5" /> เรียกรถด่วน (Call Driver)
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-2 text-xs text-gray-500 flex-wrap">
                               <Phone className="w-3 h-3 text-gray-300" />
                               <a href={`tel:${reg.phoneNumber}`} className="text-indigo-600 hover:underline">{reg.phoneNumber}</a>
                            </div>
                            <div className="flex items-center gap-1.5 flex-wrap mt-1.5">
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 border border-indigo-100 text-[10px] font-black">
                                <Users className="w-3 h-3" /> {reg.passengerCount ?? 1} ผู้โดยสาร
                              </span>
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-black">
                                <Luggage className="w-3 h-3" /> {reg.baggageCount ?? 0} สัมภาระ
                              </span>
                              {((reg.passengerCount ?? 1) > 4 || (reg.baggageCount ?? 0) > 4) && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-50 text-rose-700 border border-rose-200 text-[10px] font-black">
                                  {(reg.passengerCount ?? 1) > 11 || (reg.baggageCount ?? 0) > 12 ? 'แนะนำรถบัส' : 'แนะนำรถตู้ (Van)'}
                                </span>
                              )}
                            </div>
                          </div>

                          {/* Confirmed Passenger GPS Coordinates */}
                          {reg.location?.latitude && reg.location?.longitude && (
                            <div className="p-2.5 bg-red-50/70 border border-red-200 rounded-xl text-xs space-y-1">
                              <div className="flex items-center justify-between gap-1">
                                <span className="font-black text-slate-800 flex items-center gap-1">
                                  <MapPin className="w-3.5 h-3.5 text-red-600 shrink-0" />
                                  GPS: {reg.location.latitude.toFixed(5)}, {reg.location.longitude.toFixed(5)}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => window.open(`https://www.google.com/maps/dir/?api=1&destination=${reg.location!.latitude},${reg.location!.longitude}`, '_blank')}
                                  className="px-2 py-0.5 bg-red-600 hover:bg-red-700 text-white rounded-lg text-[10px] font-black transition-all flex items-center gap-1"
                                >
                                  เปิดแผนที่ GPS
                                </button>
                              </div>
                              {reg.passengerLocationNotes && (
                                <p className="text-[10px] text-amber-800 font-medium">
                                  จุดสังเกต: {reg.passengerLocationNotes}
                                </p>
                              )}
                            </div>
                          )}

                          <div className="flex flex-col gap-2">
                            <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest pl-1">Pickup Point</label>
                            <select 
                              value={reg.pickupPoint}
                              onChange={(e) => reg.id && handlePickupPointUpdate(reg.id, e.target.value)}
                              className="text-xs font-bold border border-gray-200 rounded-lg px-2 py-1.5 outline-none focus:ring-2 focus:ring-indigo-100 bg-white"
                            >
                              <option value="Pending Admin Assignment">Assign Pickup Point</option>
                              {reg.pickupPoint && reg.pickupPoint !== 'Pending Admin Assignment' && !pickupPoints.some(p => p.name === reg.pickupPoint) && (
                                <option value={reg.pickupPoint}>{reg.pickupPoint}</option>
                              )}
                              {pickupPoints.map(p => (
                                <option key={p.id} value={p.name}>{p.name}</option>
                              ))}
                            </select>
                            {reg.pickupAddress && (
                              <p className="text-[10px] text-slate-500 pl-1 max-w-xs truncate" title={reg.pickupAddress}>
                                📍 {reg.pickupAddress}
                              </p>
                            )}
                            <div className="flex items-center gap-1.5 pl-1">
                              <MapPin className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                              <div className="flex flex-col gap-1 flex-1 min-w-0">
                                <span className="text-[10px] text-gray-400 font-bold uppercase tracking-widest pl-1">Destination</span>
                                <select 
                                  value={reg.destination}
                                  onChange={(e) => reg.id && handleDestinationUpdate(reg.id, e.target.value)}
                                  className="text-xs font-bold border border-gray-200 rounded-lg px-3 py-1.5 outline-none focus:ring-2 focus:ring-indigo-100 bg-white text-indigo-700"
                                >
                                  {reg.destination && !destinations.some(d => d.name === reg.destination) && (
                                    <option value={reg.destination}>{reg.destination}</option>
                                  )}
                                  {destinations.map(d => (
                                    <option key={d.id} value={d.name}>{d.name}</option>
                                  ))}
                                </select>
                                {reg.destinationAddress && (
                                  <p className="text-[10px] text-slate-500 pl-1 max-w-xs truncate" title={reg.destinationAddress}>
                                    🏁 {reg.destinationAddress}
                                  </p>
                                )}
                                {reg.destinationLocation?.latitude && reg.destinationLocation?.longitude && (
                                  <button
                                    type="button"
                                    onClick={() => window.open(`https://www.google.com/maps/search/?api=1&query=${reg.destinationLocation!.latitude},${reg.destinationLocation!.longitude}`, '_blank')}
                                    className="self-start text-[10px] font-bold text-indigo-600 hover:underline pl-1"
                                  >
                                    เปิดพิกัดปลายทางใน Google Maps
                                  </button>
                                )}
                                {reg.additionalDropPoints && reg.additionalDropPoints.length > 0 && (
                                  <div className="mt-1 space-y-1 pl-1">
                                    {reg.additionalDropPoints.map((dp, idx) => (
                                      <div key={idx} className="text-[10px] bg-amber-50 text-amber-900 px-2 py-1 rounded-lg border border-amber-200 max-w-xs">
                                        <span className="font-black">จุดส่งที่ {idx + 2}:</span> {dp.name}
                                        {typeof dp.lat === 'number' && typeof dp.lng === 'number' && (
                                          <button
                                            type="button"
                                            onClick={() => window.open(`https://www.google.com/maps/search/?api=1&query=${dp.lat},${dp.lng}`, '_blank')}
                                            className="ml-1.5 text-indigo-600 hover:underline font-bold"
                                          >
                                            (แผนที่)
                                          </button>
                                        )}
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </div>
                            </div>
                          </div>
                          
                          {reg.createdAt && (
                            <span className="text-[10px] text-gray-400 font-medium italic pl-1">
                              Booked: {format(reg.createdAt.toDate(), 'dd MMM HH:mm')}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-6 py-4">
                        <div className="flex flex-col gap-2">
                          <select 
                            value={reg.vehicleAssigned || 'Pending Assignment'}
                            onChange={(e) => reg.id && handleVehicleUpdate(reg.id, e.target.value)}
                            className="text-xs border border-gray-200 rounded px-2 py-1 outline-none focus:ring-1 focus:ring-indigo-500 font-bold"
                          >
                            <option value="Pending Assignment">Select Vehicle</option>
                            {vehicles.length > 0 && (
                              <optgroup label="Registered Fleet">
                                {vehicles.map(v => (
                                  <option key={v.id} value={`${v.type} (${v.plateNumber})`}>
                                    {v.type} - {v.plateNumber}
                                  </option>
                                ))}
                              </optgroup>
                            )}
                            <optgroup label="General Types">
                              {VEHICLE_TYPES.map(type => (
                                <option key={type} value={type}>{type}</option>
                              ))}
                            </optgroup>
                          </select>
                          <div className="flex items-center gap-2">
                            <Clock className="w-4 h-4 text-gray-400" />
                            <input 
                              type="time"
                              defaultValue={reg.pickupTime || ""}
                              onChange={(e) => reg.id && setLocalTimes(prev => ({ ...prev, [reg.id!]: e.target.value }))}
                              className="text-xs border border-gray-200 rounded px-2 py-1 w-24 outline-none focus:ring-1 focus:ring-indigo-500 font-black"
                            />
                          </div>
                          <div className="space-y-2">
                            <DriverSelector 
                              drivers={drivers}
                              selectedDriverId={drivers.find(d => d.name === reg.driverName)?.id}
                              onSelect={(id) => reg.id && handleDriverSelect(reg.id, id)}
                              workload={driverWorkload}
                              targetDestination={reg.destination}
                              availabilitySlots={driverAvailability}
                              ticketDate={reg.travelDate}
                              userProfiles={userProfiles}
                              recommendedDriverId={
                                (() => {
                                  const assignment = getAutoAssignmentForReg(reg);
                                  return assignment.autoDriverId;
                                })()
                              }
                            />
                            <input 
                              type="text"
                              placeholder="Driver Name (Manual)"
                              defaultValue={reg.driverName || ""}
                              onBlur={(e) => {
                                const nextVal = e.target.value.trim();
                                if (reg.id && nextVal !== (reg.driverName || '').trim()) {
                                  handleDriverUpdate(reg.id, 'driverName', nextVal);
                                }
                              }}
                              className="w-full text-xs font-medium border border-gray-200 rounded px-2 py-1"
                            />
                          </div>

                          {/* Driver Accept / Reject Status Indicators */}
                          {reg.driverResponseStatus === 'accepted' && (
                            <div className="p-2 bg-emerald-50 border border-emerald-200 rounded-xl text-emerald-800 text-[11px] font-bold space-y-0.5">
                              <div className="flex items-center gap-1 text-emerald-700">
                                <CheckCircle className="w-3.5 h-3.5 shrink-0" />
                                <span>คนขับตอบรับงานแล้ว (Accepted)</span>
                              </div>
                              <p className="text-[10px] text-emerald-600 font-medium">
                                ETA ถึงผู้โดยสาร: ~{reg.etaString || (reg.etaMinutes ? `${reg.etaMinutes} นาที` : '15 นาที')}
                              </p>
                            </div>
                          )}

                          {reg.driverResponseStatus === 'rejected' && (
                            <div className="p-2 bg-red-50 border border-red-300 rounded-xl text-red-800 text-[11px] font-bold space-y-1">
                              <div className="flex items-center gap-1 text-red-700">
                                <X className="w-3.5 h-3.5 shrink-0" />
                                <span>คนขับปฏิเสธงาน (Rejected)</span>
                              </div>
                              <p className="text-[10px] text-red-600 font-medium">
                                เหตุผล: {reg.rejectionReason || 'ติดภารกิจอื่น'}
                              </p>
                              <p className="text-[9px] text-red-500 font-bold">
                                👈 กรุณาเลือกคนขับท่านอื่นในเมนูด้านบนแทน
                              </p>
                            </div>
                          )}

                          {reg.driverId && (!reg.driverResponseStatus || reg.driverResponseStatus === 'pending') && (
                            <div className="p-1.5 bg-amber-50 border border-amber-200 rounded-xl text-amber-800 text-[10px] font-bold flex items-center gap-1 animate-pulse">
                              <Clock className="w-3 h-3 text-amber-600 shrink-0" />
                              <span>รอคนขับกดยืนยันรับงาน (Awaiting Driver)</span>
                            </div>
                          )}
                        </div>
                      </td>
                      <td className="px-6 py-4 align-top min-w-[210px]">
                        <div className="flex flex-col gap-2">
                          {isMasterAdmin ? (
                            <>
                              <AdminOwnerSelector
                                admins={adminOptions}
                                selectedAdminName={reg.assignedAdminName}
                                selectedAdminEmail={reg.assignedAdminEmail}
                                currentAdminEmail={currentUser?.email}
                                currentAdminName={currentAdminDisplayName}
                                openWorkload={adminOpenWorkload}
                                completedWorkload={adminCompletedWorkload}
                                onAssign={(admin) => reg.id && handleAssignTicketAdmin(reg.id, admin)}
                              />
                              {!reg.assignedAdminName && currentUser && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    reg.id &&
                                    handleAssignTicketAdmin(reg.id, {
                                      uid: currentUser.uid,
                                      name: currentAdminDisplayName,
                                      email: currentUser.email,
                                    })
                                  }
                                  className="self-start px-2 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-[10px] font-black flex items-center gap-1 transition-colors"
                                >
                                  <UserCheck className="w-3 h-3" /> รับงานนี้ (Claim)
                                </button>
                              )}
                            </>
                          ) : (
                            <div className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-sky-50 border border-sky-200 text-sky-900 text-[11px] font-bold">
                              <UserCheck className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                              <span className="truncate">{reg.assignedAdminName || currentAdminDisplayName}</span>
                            </div>
                          )}
                          {reg.assignedAdminName && (
                            <div className="text-[10px] text-slate-500 space-y-0.5 pl-0.5">
                              {reg.assignedAdminEmail && (
                                <p className="truncate max-w-[190px]" title={reg.assignedAdminEmail}>
                                  {reg.assignedAdminEmail}
                                </p>
                              )}
                              {reg.assignedAdminBy && (
                                <p>
                                  มอบหมายโดย: <span className="font-bold text-slate-700">{reg.assignedAdminBy}</span>
                                  {reg.assignedAdminAt?.toDate ? ` · ${format(reg.assignedAdminAt.toDate(), 'dd/MM HH:mm')}` : ''}
                                </p>
                              )}
                            </div>
                          )}
                          {reg.status === 'completed' && (
                            <div className="p-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 space-y-0.5">
                              <div className="flex items-center gap-1 text-[10px] font-black text-emerald-700">
                                <CheckCircle className="w-3.5 h-3.5 shrink-0" />
                                <span className="truncate">
                                  Owner: {reg.assignedAdminName || reg.completedByAdminName || 'Admin'}
                                </span>
                              </div>
                              <p className="text-[10px] text-emerald-700 font-semibold">
                                ปิดงานโดย: {reg.completedByAdminName || reg.assignedAdminName || 'Admin'}
                              </p>
                              {reg.completedAt?.toDate && (
                                <p className="text-[9px] text-emerald-600">
                                  {format(reg.completedAt.toDate(), 'dd MMM HH:mm')}
                                </p>
                              )}
                            </div>
                          )}
                        </div>
                      </td>
                      <td className="px-6 py-4">
                        <div className="flex flex-col gap-2">
                          <select 
                            value={reg.status}
                            onChange={(e) => reg.id && handleStatusUpdate(reg.id, e.target.value)}
                            className={cn(
                              "px-3 py-1.5 rounded-full text-xs font-black uppercase border-none outline-none",
                              reg.status === 'pending' ? "bg-orange-100 text-orange-600" :
                              reg.status === 'verified' ? "bg-indigo-100 text-indigo-600" :
                              reg.status === 'acknowledged' ? "bg-green-100 text-green-600" :
                              reg.status === 'assigned' ? "bg-blue-100 text-blue-600" :
                              reg.status === 'en_route' ? "bg-purple-100 text-purple-600" :
                              reg.status === 'completed' ? "bg-emerald-100 text-emerald-700" :
                              reg.status === 'driver_rejected' ? "bg-red-100 text-red-700 font-black ring-1 ring-red-300" :
                              reg.status === 'rejected' ? "bg-red-100 text-red-600" :
                              "bg-gray-100 text-gray-500"
                            )}
                          >
                            {['pending', 'verified', 'acknowledged', 'assigned', 'en_route', 'completed', 'driver_rejected', 'rejected'].map(s => (
                              <option key={s} value={s}>{s}</option>
                            ))}
                          </select>
                          {reg.pickedUpAt && (
                            <div className="mt-1 flex items-center gap-1 text-xs font-bold text-green-600">
                              <CheckCircle className="w-3.5 h-3.5" /> Picked Up: {format(reg.pickedUpAt.toDate(), 'HH:mm')}
                            </div>
                          )}
                          <textarea 
                            placeholder="Delay/Update Message"
                            defaultValue={reg.delayMessage || ""}
                            onBlur={(e) => {
                              const nextVal = e.target.value.trim();
                              if (reg.id && nextVal !== (reg.delayMessage || '').trim()) {
                                handleDriverUpdate(reg.id, 'delayMessage', nextVal);
                              }
                            }}
                            className="w-full text-xs font-medium border border-gray-200 rounded px-2 py-1 resize-none"
                            rows={2}
                          />
                        </div>
                      </td>
                      <td className="px-6 py-4 text-right">
                        <div className="flex flex-col items-end gap-2">
                          <div className="flex items-center justify-end gap-1.5 flex-wrap">
                            <button
                              type="button"
                              onClick={() => setTripPlanReg(reg)}
                              className={cn(
                                "px-2.5 py-1.5 rounded-xl transition-all flex items-center gap-1 font-black text-[11px] border",
                                reg.planStatus === 'driver_recommended'
                                  ? "bg-sky-600 text-white border-sky-700 hover:bg-sky-700 shadow-sm animate-pulse"
                                  : (reg.planStatus === 'admin_approved' || reg.planStatus === 'customer_approved')
                                  ? "bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100"
                                  : reg.planStatus === 'pending_customer_approval'
                                  ? "bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100"
                                  : (reg.planStatus === 'admin_revision_requested' || reg.planStatus === 'customer_revision_requested')
                                  ? "bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100"
                                  : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
                              )}
                              title="ตรวจสอบความพร้อมเส้นทาง จุดแวะพัก รถ และคนขับ เพื่ออนุมัติแผนการเดินทาง"
                            >
                              <RouteIcon className="w-3.5 h-3.5" />
                              {reg.planStatus === 'driver_recommended'
                                ? 'ตรวจ & อนุมัติแผน'
                                : (reg.planStatus === 'admin_approved' || reg.planStatus === 'customer_approved')
                                ? (reg.planDriverAcknowledged ? 'อนุมัติแล้ว · คนขับรับทราบ' : 'อนุมัติแล้ว · รอคนขับรับทราบ')
                                : reg.planStatus === 'pending_customer_approval'
                                ? 'รอ Admin ตรวจอนุมัติ'
                                : (reg.planStatus === 'admin_revision_requested' || reg.planStatus === 'customer_revision_requested')
                                ? 'ส่งกลับแก้แผน'
                                : 'ตรวจ & อนุมัติแผน'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setReviewReg(reg)}
                              className="px-2.5 py-1.5 text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl transition-all flex items-center gap-1 font-bold text-[11px]"
                              title="ตรวจสอบรายละเอียดและประวัติการจอง"
                            >
                              <Eye className="w-3.5 h-3.5" /> Review
                            </button>
                            <button
                              type="button"
                              onClick={() => setChatCostReg(reg)}
                              className={cn(
                                "px-2.5 py-1.5 rounded-xl transition-all flex items-center gap-1 font-black text-[11px]",
                                reg.costStatus === 'confirmed'
                                  ? "bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200"
                                  : reg.costStatus === 'negotiating'
                                  ? "bg-amber-100 text-amber-800 hover:bg-amber-200 border border-amber-300"
                                  : "bg-indigo-50 text-indigo-700 hover:bg-indigo-100 border border-indigo-200"
                              )}
                              title="แชทกับผู้โดยสารและเสนอราคาค่าเดินทาง"
                            >
                              <MessageSquare className="w-3.5 h-3.5" />
                              {reg.estimatedCost !== undefined && reg.estimatedCost !== null
                                ? `฿${reg.estimatedCost.toLocaleString()}`
                                : 'Chat & Cost'}
                            </button>
                          </div>
                          <div className="flex items-center justify-end gap-2 flex-wrap">
                            {(reg.status === 'pending' || reg.status === 'acknowledged') && (
                              <button 
                                onClick={() => handleQuickConfirm(reg)}
                                className="px-3 py-1.5 text-green-600 hover:bg-green-50 rounded-xl transition-all flex items-center gap-1 font-black text-xs uppercase"
                                title="Verify & Set Pickup Time"
                              >
                                <CheckCircle className="w-4 h-4" /> Verify
                              </button>
                            )}
                            {reg.status !== 'completed' && reg.status !== 'rejected' && reg.status !== 'cancelled' && (
                              <button
                                type="button"
                                onClick={() => reg.id && handleStatusUpdate(reg.id, 'completed')}
                                className="px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl transition-all flex items-center gap-1 font-black text-[11px] shadow-sm"
                                title="ปิดงานและบันทึกชื่อ Admin ผู้รับผิดชอบ"
                              >
                                <CheckCircle className="w-3.5 h-3.5" /> ปิดงาน
                              </button>
                            )}
                            <button 
                              onClick={() => reg.id && handleReplyMessage(reg.id)}
                              className="px-3 py-1.5 text-blue-600 hover:bg-blue-50 rounded-xl transition-all flex items-center gap-1 font-black text-xs uppercase"
                              title="Send Quick Status Note"
                            >
                              <AlertCircle className="w-4 h-4" /> Reply
                            </button>
                            {reg.status === 'pending' && (
                              <button 
                                onClick={() => reg.id && handleReject(reg.id)}
                                className="p-1.5 text-red-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-all"
                                title="Reject"
                              >
                                <XCircle className="w-4 h-4" />
                              </button>
                            )}
                            <button 
                              onClick={() => reg.id && handleDelete(reg.id)}
                              className="p-1.5 text-gray-300 hover:text-red-500 hover:bg-red-50 rounded-lg transition-all"
                              title="Delete"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {filteredRegs.length === 0 && (
                    <tr>
                      <td colSpan={5} className="px-6 py-20 text-center text-gray-400 italic">
                        ไม่พบข้อมูลการจองในวันที่เลือก
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </>
  ) : activeTab === 'history' ? (
        <motion.div 
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="space-y-6"
        >
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-white p-5 rounded-2xl border border-slate-100 shadow-sm">
            <div className="flex flex-col gap-1">
              <h3 className="text-2xl font-black text-gray-800 flex items-center gap-2">
                <History className="w-7 h-7 text-indigo-500" /> Booking History & Cost Review
              </h3>
              <p className="text-xs text-gray-500 font-medium ml-9">
                คลิกที่รายการใดก็ได้เพื่อตรวจสอบรายละเอียดประวัติ แชทพูดคุย และยืนยันค่าเดินทาง ({displayedHistoryRegs.length} entries)
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={historySearchTerm}
                  onChange={(e) => setHistorySearchTerm(e.target.value)}
                  placeholder="ค้นหาชื่อ, เบอร์โทร, จุดรับ-ส่ง..."
                  className="pl-9 pr-3 py-2 text-xs font-medium bg-slate-50 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500 w-52"
                />
              </div>
              <select
                value={historyScope}
                onChange={(e) => setHistoryScope(e.target.value as any)}
                className="px-3 py-2 text-xs font-bold bg-slate-50 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500"
              >
                <option value="all">ทุกทริป ({registrations.length})</option>
                <option value="past">เฉพาะทริปที่ผ่านมา ({historyRegs.length})</option>
              </select>
              <select
                value={historyCostFilter}
                onChange={(e) => setHistoryCostFilter(e.target.value as any)}
                className="px-3 py-2 text-xs font-bold bg-slate-50 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500"
              >
                <option value="all">ค่าเดินทาง: ทั้งหมด</option>
                <option value="unquoted">ยังไม่เสนอราคา</option>
                <option value="quoted">รอยืนยันราคา</option>
                <option value="negotiating">กำลังเจรจา / แชท</option>
                <option value="confirmed">ยืนยันราคาแล้ว</option>
              </select>
              {isSuperAdmin && (
                <button
                  onClick={handleCleanupHistory}
                  className="flex items-center gap-2 px-4 py-2 bg-red-50 text-red-600 rounded-xl font-black text-xs hover:bg-red-600 hover:text-white transition-all shadow-sm border border-red-100"
                >
                  <Trash2 className="w-4 h-4" />
                  Cleanup (30+ Days)
                </button>
              )}
            </div>
          </div>

          <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <thead>
                  <tr className="text-xs font-bold text-gray-400 uppercase tracking-wider bg-gray-50">
                    <th className="px-6 py-4 text-sm font-black text-gray-500 uppercase tracking-widest">Date</th>
                    <th className="px-6 py-4 text-sm font-black text-gray-500 uppercase tracking-widest">Employee</th>
                    <th className="px-6 py-4 text-sm font-black text-gray-500 uppercase tracking-widest">Route</th>
                    <th className="px-6 py-4 text-sm font-black text-gray-500 uppercase tracking-widest">Vehicle / Cost</th>
                    <th className="px-6 py-4 text-sm font-black text-gray-500 uppercase tracking-widest">Status</th>
                    <th className="px-6 py-4 text-right text-sm font-black text-gray-500 uppercase tracking-widest">Review & Chat</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50">
                  {displayedHistoryRegs.map((reg) => (
                    <tr
                      key={reg.id}
                      onClick={() => setReviewReg(reg)}
                      className="hover:bg-indigo-50/40 transition-colors cursor-pointer"
                    >
                      <td className="px-6 py-5">
                        <span className="text-sm font-bold text-gray-900">
                          {new Date(reg.travelDate).toLocaleDateString('th-TH', { day: '2-digit', month: 'short', year: '2-digit' })}
                        </span>
                      </td>
                      <td className="px-6 py-5">
                        <div className="flex flex-col">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-bold text-gray-900">{reg.fullName}</span>
                            <span className="text-xs font-mono bg-slate-100 text-slate-500 px-1.5 py-0.5 rounded border border-slate-200" title="Booking ID">
                              #{reg.id?.substring(0, 8).toUpperCase()}
                            </span>
                          </div>
                          <span className="text-sm text-gray-500">{reg.phoneNumber}</span>
                          {reg.createdAt && (
                            <span className="text-xs text-indigo-400 font-bold mt-1 uppercase tracking-tighter">
                              Booked: {format(reg.createdAt.toDate(), 'dd MMM yyyy HH:mm')}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-6 py-5">
                        <div className="flex flex-col">
                          <span className="text-sm font-medium text-gray-700">{reg.pickupPoint}</span>
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-xs text-indigo-500 font-bold">→ {reg.destination}</span>
                            {reg.tripScope === 'outside_city' && (
                              <span className="text-[10px] font-black bg-amber-100 text-amber-800 px-1.5 py-0.5 rounded border border-amber-200">
                                นอกเมือง (24h)
                              </span>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="px-6 py-5">
                        <div className="flex flex-col gap-1">
                          <span className="text-sm text-gray-600">{reg.vehicleAssigned || '-'}</span>
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {reg.estimatedCost !== undefined && reg.estimatedCost !== null ? (
                              <span className="text-xs font-black text-indigo-700">
                                ฿{reg.estimatedCost.toLocaleString()}
                              </span>
                            ) : (
                              <span className="text-[11px] text-slate-400">ยังไม่ระบุราคา</span>
                            )}
                            {reg.costStatus === 'confirmed' && (
                              <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 text-[10px] font-black">
                                Confirmed
                              </span>
                            )}
                            {reg.costStatus === 'quoted' && (
                              <span className="px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-700 text-[10px] font-black">
                                Quoted
                              </span>
                            )}
                            {reg.costStatus === 'negotiating' && (
                              <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-700 text-[10px] font-black">
                                Discussing
                              </span>
                            )}
                          </div>
                          {reg.lastChatMessage && (
                            <span className="text-[11px] text-slate-500 truncate max-w-[200px]">
                              "{reg.lastChatMessage}"
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-6 py-5">
                        <div className="flex flex-col items-start gap-1.5">
                          <span className={cn(
                            "px-3 py-1 rounded-full text-xs font-black uppercase",
                            reg.status === 'completed' ? "bg-green-100 text-green-600" :
                            reg.status === 'rejected' ? "bg-red-100 text-red-600" :
                            "bg-gray-100 text-gray-500"
                          )}>
                            {reg.status}
                          </span>
                          {reg.assignedAdminName && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 border border-indigo-200 text-[10px] font-bold">
                              <UserCheck className="w-3 h-3 shrink-0" /> Owner: {reg.assignedAdminName}
                            </span>
                          )}
                          {reg.status === 'completed' && reg.completedByAdminName && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">
                              <CheckCircle className="w-3 h-3 shrink-0" /> ปิดงานโดย: {reg.completedByAdminName}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-6 py-5 text-right" onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setReviewReg(reg)}
                            className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold flex items-center gap-1 transition-all"
                          >
                            <Eye className="w-3.5 h-3.5" /> ตรวจสอบ
                          </button>
                          <button
                            type="button"
                            onClick={() => setChatCostReg(reg)}
                            className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-black flex items-center gap-1 shadow-sm transition-all"
                          >
                            <MessageSquare className="w-3.5 h-3.5" /> แชท & ค่าเดินทาง
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {displayedHistoryRegs.length === 0 && (
                    <tr>
                      <td colSpan={6} className="px-6 py-20 text-center text-gray-400 italic">
                        ไม่พบประวัติการจองตามเงื่อนไขที่เลือก
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </motion.div>
      ) : activeTab === 'schedules' ? (
        <motion.div 
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="space-y-8"
        >
          <DriverScheduleBoard
            mode="admin"
            drivers={drivers}
            vehicles={vehicles}
            userProfiles={userProfiles}
            availabilitySlots={driverAvailability}
            registrations={registrations}
            onSaveAvailability={handleSaveDriverAvailability}
            onClearAvailability={handleClearDriverAvailability}
            onAssignTicketToDriver={handleAssignTicketFromSchedule}
            onOpenTripPlan={(reg) => setTripPlanReg(reg)}
            canEditAvailability={isMasterAdmin}
            isQuotaExceeded={isQuotaExceeded}
          />

          <div className="flex items-center justify-between pt-2">
            <h3 className="text-xl font-bold text-gray-800 flex items-center gap-2">
              <Clock className="w-6 h-6 text-indigo-500" /> Driver Daily Schedules
            </h3>
            <div className="text-xs text-gray-400 font-medium">
              For Date: {format(new Date(selectedDate), 'dd MMM yyyy', { locale: th })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-white p-8 rounded-3xl border border-gray-100 shadow-sm">
              <p className="text-xs font-black text-gray-400 uppercase tracking-widest mb-2">Active Drivers</p>
              <p className="text-4xl font-black text-indigo-600">
                {drivers.filter(d => filteredRegs.some(r => r.driverName === d.name)).length}
              </p>
            </div>
            <div className="bg-white p-8 rounded-3xl border border-gray-100 shadow-sm">
              <p className="text-xs font-black text-gray-400 uppercase tracking-widest mb-2">Total Passengers</p>
              <p className="text-4xl font-black text-indigo-600">{filteredRegs.length}</p>
            </div>
            <div className="bg-white p-8 rounded-3xl border border-gray-100 shadow-sm">
              <p className="text-xs font-black text-gray-400 uppercase tracking-widest mb-2">Total Assigned Trips</p>
              <p className="text-4xl font-black text-indigo-600">
                {drivers.reduce((acc, driver) => {
                  const driverRegs = filteredRegs.filter(r => r.driverName === driver.name);
                  const uniqueTrips = new Set(driverRegs.map(r => `${r.pickupTime}-${r.pickupPoint}-${r.destination}`)).size;
                  return acc + uniqueTrips;
                }, 0)}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {drivers.map(driver => {
              const driverRegs = filteredRegs.filter(r => r.driverName === driver.name);
              if (driverRegs.length === 0) return null;

              return (
                <div key={driver.id} className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
                  <div className="bg-indigo-600 p-4 text-white flex justify-between items-center">
                    <div>
                      <h4 className="font-bold">{driver.name}</h4>
                      <p className="text-[10px] opacity-80">{driver.phone}</p>
                    </div>
                    <div className="text-right">
                      <p className="text-xs font-bold">{driverRegs.length} Passengers</p>
                    </div>
                  </div>
                  <div className="p-4">
                    <table className="w-full text-left">
                      <thead>
                        <tr className="text-[10px] font-bold text-gray-400 uppercase border-b border-gray-50">
                          <th className="pb-2">Time</th>
                          <th className="pb-2">Passenger</th>
                          <th className="pb-2">Pickup</th>
                          <th className="pb-2">Dest</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-50">
                        {driverRegs.sort((a, b) => (a.pickupTime || "").localeCompare(b.pickupTime || "")).map(reg => (
                          <tr key={reg.id} className="text-[11px]">
                            <td className="py-2 font-bold text-indigo-600">{reg.pickupTime || '--:--'}</td>
                            <td className="py-2">{reg.fullName}</td>
                            <td className="py-2">{reg.pickupPoint}</td>
                            <td className="py-2 font-medium">
                              <div className="flex items-center justify-between gap-2">
                                <span>{reg.destination}</span>
                                <button
                                  type="button"
                                  onClick={() => setTripPlanReg(reg)}
                                  className={cn(
                                    "px-2 py-0.5 rounded-md text-[10px] font-black border shrink-0",
                                    getTripPlanStatusMeta(reg.planStatus).badgeClass
                                  )}
                                >
                                  {reg.planStatus && reg.planStatus !== 'none'
                                    ? (reg.planStatus === 'admin_approved' || reg.planStatus === 'customer_approved')
                                      ? (reg.planDriverAcknowledged ? 'อนุมัติ · คนขับรับทราบแล้ว' : 'อนุมัติ · รอคนขับรับทราบ')
                                      : getTripPlanStatusMeta(reg.planStatus).shortLabel
                                    : 'แผนเส้นทาง'}
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              );
            })}
            {drivers.filter(d => filteredRegs.some(r => r.driverName === d.name)).length === 0 && (
              <div className="col-span-full p-20 text-center bg-gray-50 rounded-2xl border border-dashed border-gray-200 text-gray-400">
                ไม่มีการจัดสรรคนขับสำหรับวันนี้
              </div>
            )}
          </div>
        </motion.div>
      ) : activeTab === 'tracking' ? (
        <motion.div 
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="space-y-6"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-xl font-bold text-gray-800 flex items-center gap-2">
              <Crosshair className="w-6 h-6 text-indigo-500" /> Real-time Driver Tracking
            </h3>
            <div className="flex items-center gap-4">
              <div className="flex items-center gap-2">
                <div className="w-3 h-3 rounded-full bg-green-500 animate-pulse" />
                <span className="text-xs font-bold text-gray-500 uppercase">Live Tracking Active</span>
              </div>
              <button 
                onClick={() => setMapCenter([7.0089, 100.4747])}
                className="px-3 py-1.5 bg-white border border-gray-200 rounded-lg text-xs font-bold text-gray-600 hover:bg-gray-50 transition-all shadow-sm"
              >
                Reset View
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-4 gap-6 h-[600px]">
            {/* Sidebar: Online Drivers List */}
            <div className="lg:col-span-1 bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden flex flex-col">
              <div className="p-4 border-b border-gray-50 bg-gray-50/50">
                <h4 className="text-sm font-bold text-gray-700 flex items-center gap-2">
                  <Users className="w-4 h-4 text-indigo-500" /> Online Drivers
                </h4>
              </div>
              <div className="flex-1 overflow-y-auto p-2 space-y-2">
                {driverLocations.filter(l => l.status !== 'offline').length === 0 ? (
                  <div className="p-8 text-center text-gray-400 italic text-xs">
                    No drivers currently online
                  </div>
                ) : (
                  driverLocations
                    .filter(l => l.status !== 'offline' && typeof l.lat === 'number' && typeof l.lng === 'number')
                    .map(loc => (
                      <button 
                        key={loc.driverId}
                        onClick={() => typeof loc.lat === 'number' && typeof loc.lng === 'number' && setMapCenter([loc.lat, loc.lng])}
                        className="w-full p-3 rounded-xl border border-gray-50 hover:border-indigo-100 hover:bg-indigo-50/30 transition-all text-left group"
                      >
                        <div className="flex justify-between items-start mb-1">
                          <p className="font-bold text-gray-900 text-sm group-hover:text-indigo-600 transition-colors">{loc.driverName}</p>
                          <span className={cn(
                            "px-1.5 py-0.5 rounded text-[8px] font-black uppercase",
                            loc.status === 'on_trip' ? "bg-amber-100 text-amber-600" : "bg-green-100 text-green-600"
                          )}>
                            {loc.status.replace('_', ' ')}
                          </span>
                        </div>
                        <p className="text-[10px] text-gray-400 flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          Updated: {loc.lastUpdate?.toDate ? format(loc.lastUpdate.toDate(), 'HH:mm:ss') : 'Just now'}
                        </p>
                      </button>
                    ))
                )}
              </div>
            </div>

            {/* Main: Map View */}
            <div className="lg:col-span-3 bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden relative">
              <MapContainer 
                id="admin-tracking-map"
                key={`admin-tracking-map-${activeTab}`}
                center={mapCenter} 
                zoom={mapZoom} 
                style={{ height: '100%', width: '100%' }}
              >
                <TileLayer
                  url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                  attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                />
                
                {driverLocations.filter(l => l.status !== 'offline' && typeof l.lat === 'number' && typeof l.lng === 'number').map(loc => (
                  <Marker key={loc.driverId} position={[loc.lat, loc.lng]} icon={DriverCarIcon}>
                    <Popup>
                      <div className="text-center p-1">
                        <p className="font-bold text-blue-600">{loc.driverName}</p>
                        <p className="text-[10px] uppercase font-black text-slate-400">{loc.status.replace('_', ' ')}</p>
                        <p className="text-[9px] text-slate-500">Last update: {loc.lastUpdate?.toDate ? format(loc.lastUpdate.toDate(), 'HH:mm:ss') : 'Just now'}</p>
                      </div>
                    </Popup>
                  </Marker>
                ))}

                {/* Also show pickup points and destinations for context */}
                {pickupPoints.filter(p => typeof p.lat === 'number' && typeof p.lng === 'number').map(p => (
                  <Marker key={p.id} position={[p.lat, p.lng]} icon={PickupIcon} opacity={0.6}>
                    <Popup><p className="text-xs font-bold">{p.name}</p></Popup>
                  </Marker>
                ))}
                {destinations.filter(d => typeof d.lat === 'number' && typeof d.lng === 'number').map(d => (
                  <Marker key={d.id} position={[d.lat, d.lng]} icon={DestinationIcon} opacity={0.6}>
                    <Popup><p className="text-xs font-bold">{d.name}</p></Popup>
                  </Marker>
                ))}
                
                <ChangeView center={mapCenter} zoom={mapZoom} />
              </MapContainer>
            </div>
          </div>
        </motion.div>
      ) : activeTab === 'assignments' ? (
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-black text-slate-800 flex items-center gap-2">
              <Briefcase className="w-5 h-5 text-indigo-600" />
              Route Driver Assignments
            </h2>
          </div>

          <div className="bg-white rounded-3xl shadow-sm border border-slate-100 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-100">
                    <th className="px-6 py-4 text-xs font-black text-slate-400 uppercase tracking-wider">Destination Name</th>
                    <th className="px-6 py-4 text-xs font-black text-slate-400 uppercase tracking-wider min-w-[320px]">Designated Specialist (Auto-Assign)</th>
                    <th className="px-6 py-4 text-xs font-black text-slate-400 uppercase tracking-wider">All Assigned Route Specialists</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-50">
                  {destinations.map(dest => {
                    const assignedSpecialists = drivers.filter(d => 
                      (d.assignedDestinations && d.assignedDestinations.includes(dest.name)) || 
                      d.assignedDestination === dest.name
                    );
                    const primarySpecialist = assignedSpecialists[0];

                    return (
                      <tr key={dest.id} className="hover:bg-slate-50/50 transition-colors">
                        <td className="px-6 py-4">
                          <div className="flex flex-col">
                            <span className="font-bold text-slate-900">{dest.name}</span>
                            <span className="text-[10px] text-indigo-500 font-bold uppercase tracking-widest">Route Group</span>
                          </div>
                        </td>
                        <td className="px-6 py-4">
                          <div className="space-y-1">
                            <label className="text-[10px] font-black text-slate-400 uppercase block">Assign Specialist for this Route</label>
                            <DriverSelector 
                              drivers={drivers}
                              selectedDriverId={primarySpecialist?.id || ''}
                              onSelect={(id) => id && handleToggleDriverDestination(id, dest.name)}
                              workload={driverWorkload}
                              targetDestination={dest.name}
                              placeholder="Choose Specialist"
                            />
                          </div>
                        </td>
                        <td className="px-6 py-4">
                          <div className="flex flex-wrap gap-2">
                            {assignedSpecialists.map(specialist => (
                              <div key={specialist.id} className="inline-flex items-center gap-1.5 px-2 py-1 bg-indigo-50 text-indigo-700 rounded-lg text-[9px] font-black uppercase border border-indigo-100">
                                <User className="w-3 h-3" />
                                {specialist.name}
                                <button 
                                  onClick={() => specialist.id && handleToggleDriverDestination(specialist.id, dest.name)}
                                  className="hover:bg-indigo-200 rounded-full p-0.5 transition-colors ml-1"
                                >
                                  <X className="w-2.5 h-2.5 text-indigo-400" />
                                </button>
                              </div>
                            ))}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          <div className="bg-indigo-50 p-6 rounded-3xl border border-indigo-100">
            <h3 className="text-sm font-black text-indigo-900 flex items-center gap-2 mb-2">
              <Zap className="w-4 h-4" />
              How it works
            </h3>
            <p className="text-xs text-indigo-700 leading-relaxed">
              When a passenger books a trip, the system evaluates the <strong>Pickup → Destination</strong> pair. 
              If a specific driver is assigned in the table above, they will be auto-assigned to the passenger's ticket 
              immediately upon booking verification. This allows you to scale by pre-allocating drivers to common routes.
            </p>
          </div>
        </div>
      ) : activeTab === 'drivers' ? (
        <motion.div 
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="w-full max-w-[1600px] mx-auto"
        >
          {/* Drivers Availability Timeline & Management */}
          <div className="space-y-6">
            <DriverScheduleBoard
              mode="admin"
              drivers={drivers}
              vehicles={vehicles}
              userProfiles={userProfiles}
              availabilitySlots={driverAvailability}
              registrations={registrations}
              onSaveAvailability={handleSaveDriverAvailability}
              onClearAvailability={handleClearDriverAvailability}
              onAssignTicketToDriver={handleAssignTicketFromSchedule}
              onOpenTripPlan={(reg) => setTripPlanReg(reg)}
              canEditAvailability={isMasterAdmin}
              isQuotaExceeded={isQuotaExceeded}
            />

            {/* Pending Driver Training & Assessment Applications */}
            {driverApplications.filter((a) => a.status === 'pending').length > 0 && (
              <div className="bg-amber-50/80 p-6 rounded-3xl border border-amber-200 shadow-sm space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-amber-900">
                    <ShieldCheck className="w-5 h-5 text-amber-700" />
                    <h4 className="font-black text-sm uppercase tracking-wider">
                      Pending Driver Training Applications ({driverApplications.filter((a) => a.status === 'pending').length})
                    </h4>
                  </div>
                  <span className="text-[11px] font-bold text-amber-800">
                    Defensive Driving · F.L.O.W.E.R.S · 16-Hr Rule
                  </span>
                </div>

                <div className="space-y-3">
                  {driverApplications
                    .filter((a) => a.status === 'pending')
                    .map((app) => (
                      <div
                        key={app.id}
                        className="bg-white p-4 rounded-2xl border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="font-black text-slate-900 text-sm">{app.driverName}</p>
                            <span className="text-xs text-slate-500">· {app.phoneNumber}</span>
                            <span className="text-xs text-slate-500">· {app.vehiclePlate} ({app.vehicleType})</span>
                          </div>
                          <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
                            {typeof app.assessmentScore === 'number' ? (
                              <span
                                className={cn(
                                  app.assessmentPassed ? 'text-emerald-700' : 'text-amber-700'
                                )}
                              >
                                คะแนนประเมิน {app.assessmentScore}% ({app.assessmentCorrectCount}/{app.assessmentTotalCount})
                              </span>
                            ) : (
                              <span className="text-slate-500">ใบสมัครทั่วไป</span>
                            )}
                            {app.flowersInspectionMastered && (
                              <span className="text-indigo-700">· F.L.O.W.E.R.S ✓</span>
                            )}
                            {app.sixteenHourRuleAcknowledged && (
                              <span className="text-emerald-700">· 16-Hr Rule ✓</span>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => setViewingApp(app)}
                            className="px-3 py-1.5 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs font-bold"
                          >
                            รายละเอียด
                          </button>
                          <button
                            type="button"
                            onClick={() => handleApproveApplication(app)}
                            className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
                          >
                            อนุมัติคนขับ
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRejectApplication(app)}
                            className="px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold"
                          >
                            ปฏิเสธ
                          </button>
                        </div>
                      </div>
                    ))}
                </div>
              </div>
            )}

            <div className="flex flex-col gap-4">
              <div className="bg-white p-6 rounded-3xl border border-slate-100 shadow-sm space-y-4">
                <div className="flex items-center gap-2 text-indigo-600">
                  <ShieldCheck className="w-5 h-5" />
                  <h4 className="font-black text-sm uppercase tracking-wider">Invite Official Driver</h4>
                </div>
                <p className="text-xs text-slate-500">
                  Enter the Gmail address of the driver. When they log in, they will be auto-approved and granted driver access immediately.
                </p>
                <form onSubmit={handleInviteDriver} className="flex gap-2">
                  <input 
                    type="email"
                    required
                    placeholder="e.g. driver@gmail.com"
                    value={inviteEmail}
                    onChange={(e) => setInviteEmail(e.target.value)}
                    className="flex-1 px-4 py-2 text-sm border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none transition-all"
                  />
                  <button 
                    type="submit"
                    disabled={isInviting || !inviteEmail}
                    className="px-6 py-2 bg-indigo-600 text-white rounded-xl text-xs font-black hover:bg-indigo-700 transition-all disabled:opacity-50 flex items-center gap-2"
                  >
                    {isInviting ? <Loader2 className="w-4 h-4 animate-spin" /> : <UserPlus className="w-4 h-4" />}
                    Invite
                  </button>
                </form>
              </div>

              <div className="flex items-center justify-between">
                <h3 className="text-xl font-bold text-gray-800 flex items-center gap-2">
                  <UserPlus className="w-6 h-6 text-indigo-500" /> Manual Driver Entry
                </h3>
                <div className="flex gap-2">
                  <button 
                    onClick={() => setShowAddDriverForm(!showAddDriverForm)}
                    className={cn(
                      "p-2 rounded-xl transition-all shadow-lg",
                      showAddDriverForm 
                        ? "bg-gray-100 text-gray-600 hover:bg-gray-200 shadow-none" 
                        : "bg-indigo-600 text-white hover:bg-indigo-700 shadow-indigo-100"
                    )}
                    title={showAddDriverForm ? "Cancel" : "Add Driver"}
                  >
                    {showAddDriverForm ? <XCircle className="w-5 h-5" /> : <Plus className="w-5 h-5" />}
                  </button>
                </div>
              </div>
            </div>

            <AnimatePresence>
              {showAddDriverForm && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  className="overflow-hidden"
                >
                  <form onSubmit={handleAddDriver} className="bg-indigo-50 p-4 rounded-2xl border border-indigo-100 space-y-3">
                    <div className="space-y-1">
                      <label className="text-[10px] font-bold text-indigo-600 uppercase px-1">Driver Name</label>
                      <input 
                        type="text"
                        placeholder="e.g. Somchai"
                        value={newDriver.name}
                        onChange={e => setNewDriver(prev => ({ ...prev, name: e.target.value }))}
                        className="w-full px-3 py-2 bg-white rounded-xl border border-indigo-200 text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
                        required
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[10px] font-bold text-indigo-600 uppercase px-1">Phone Number</label>
                      <input 
                        type="tel"
                        placeholder="081-234-5678"
                        value={newDriver.phone}
                        onChange={e => setNewDriver(prev => ({ ...prev, phone: e.target.value }))}
                        className="w-full px-3 py-2 bg-white rounded-xl border border-indigo-200 text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
                        required
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[10px] font-bold text-indigo-600 uppercase px-1">Gmail Address</label>
                      <input 
                        type="email"
                        placeholder="driver@gmail.com"
                        value={newDriver.email}
                        onChange={e => setNewDriver(prev => ({ ...prev, email: e.target.value }))}
                        className="w-full px-3 py-2 bg-white rounded-xl border border-indigo-200 text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
                        required
                      />
                    </div>
                    <button 
                      type="submit"
                      className="w-full py-2 bg-indigo-600 text-white rounded-xl font-bold text-sm hover:bg-indigo-700 transition-colors shadow-md shadow-indigo-100"
                    >
                      Save & Approve Driver
                    </button>
                  </form>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Driver Search Bar */}
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
              <input
                type="text"
                placeholder="Search drivers by name, phone or email..."
                value={driverSearchTerm}
                onChange={(e) => setDriverSearchTerm(e.target.value)}
                className="w-full pl-10 pr-4 py-2.5 bg-white border border-slate-200 rounded-2xl focus:ring-2 focus:ring-indigo-500 outline-none transition-all shadow-sm text-sm"
              />
            </div>

            <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
              <table className="w-full text-left">
                <thead className="bg-gray-50 text-xs font-bold text-gray-400 uppercase">
                  <tr>
                    <th className="px-6 py-4">Name</th>
                    <th className="px-6 py-4">Phone</th>
                    <th className="px-6 py-4">Specialist Routes</th>
                    <th className="px-6 py-4">Vehicle</th>
                    <th className="px-6 py-4">Status / Expiry</th>
                    <th className="px-6 py-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50">
                  {drivers.filter(driver => {
                    const search = driverSearchTerm.toLowerCase();
                    return (
                      driver.name.toLowerCase().includes(search) ||
                      driver.phone.includes(search) ||
                      driver.email?.toLowerCase().includes(search)
                    );
                  }).map(driver => {
                    const app = driverApplications.find(a => a.uid === driver.id);
                    const expiryDate = driver.expiryDate || app?.expiryDate;
                    const isExpired = expiryDate && new Date(expiryDate.toDate()) < new Date();
                    const joiningDate = driver.joiningDate || app?.approvedAt;
                    
                    return (
                      <tr key={driver.id} className="hover:bg-gray-50/50 transition-colors">
                        <td className="px-6 py-4">
                          <div className="flex items-center gap-3">
                            <div className="flex flex-col">
                              <p className="font-bold text-gray-900">{driver.name}</p>
                              {joiningDate && (
                                <p className="text-[9px] text-gray-400">Joined: {format(joiningDate.toDate(), 'dd MMM yyyy')}</p>
                              )}
                              {app && (
                                <button 
                                  onClick={() => setViewingApp(app)}
                                  className="text-[10px] text-indigo-600 font-bold hover:underline flex items-center gap-1 mt-0.5"
                                >
                                  <FileText className="w-3 h-3" /> View Registration
                                </button>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="px-6 py-4">
                          <p className="text-sm text-gray-600">{driver.phone}</p>
                          <p className="text-[10px] text-gray-400">{driver.email}</p>
                        </td>
                        <td className="px-6 py-4">
                          <div className="flex flex-col gap-2 min-w-[140px]">
                            <select
                              value=""
                              onChange={(e) => {
                                if (e.target.value && driver.id) {
                                  handleToggleDriverDestination(driver.id, e.target.value);
                                }
                              }}
                              className="text-[10px] font-bold bg-indigo-50 text-indigo-700 border-none rounded-lg py-1 px-2 focus:ring-0 outline-none w-full"
                            >
                              <option value="">+ Add More Route</option>
                              {destinations.filter(d => !(driver.assignedDestinations || []).includes(d.name)).map(d => (
                                <option key={d.id} value={d.name}>{d.name}</option>
                              ))}
                            </select>
                            
                            <div className="flex flex-wrap gap-1 max-w-[180px]">
                              {(driver.assignedDestinations || (driver.assignedDestination ? [driver.assignedDestination] : [])).map((dest, idx) => (
                                <span 
                                  key={idx} 
                                  className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-indigo-100 text-indigo-700 rounded-md text-[9px] font-bold animate-in fade-in zoom-in duration-300"
                                >
                                  {dest}
                                  <button 
                                    onClick={() => driver.id && handleToggleDriverDestination(driver.id, dest)}
                                    className="hover:bg-indigo-200 rounded-full p-0.5 transition-colors"
                                  >
                                    <X className="w-2 h-2" />
                                  </button>
                                </span>
                              ))}
                              {(!driver.assignedDestinations || driver.assignedDestinations.length === 0) && !driver.assignedDestination && (
                                <span className="text-[9px] text-slate-400 italic">No specialist routes</span>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="px-6 py-4">
                          <div className="flex flex-col gap-1">
                            <select
                              value={driver.assignedVehicleId || ''}
                              onChange={(e) => driver.id && handleSetDriverVehicle(driver.id, e.target.value)}
                              className="text-[10px] font-bold bg-emerald-50 text-emerald-700 border-none rounded-lg py-1 px-2 focus:ring-0 outline-none w-32"
                            >
                              <option value="">No Vehicle</option>
                              {vehicles.map(v => (
                                <option key={v.id} value={v.id}>{v.plateNumber} ({v.type})</option>
                              ))}
                            </select>
                            {driver.assignedVehicleId && (
                                <span className="text-[9px] text-emerald-600 font-bold flex items-center gap-1">
                                    <ShieldCheck className="w-2.5 h-2.5" /> Logged
                                </span>
                            )}
                          </div>
                        </td>
                        <td className="px-6 py-4">
                          <div className="flex flex-col gap-2">
                            <div className="flex items-center gap-2">
                              <span className={cn(
                                "px-2 py-0.5 rounded-full text-[8px] font-black uppercase tracking-widest",
                                driver.status === 'active' ? "bg-emerald-100 text-emerald-700" : "bg-red-100 text-red-700"
                              )}>
                                {driver.status || 'Active'}
                              </span>
                              {driver.status === 'inactive' && driver.deactivationReason && (
                                <span className="text-[9px] text-red-400 italic">"{driver.deactivationReason}"</span>
                              )}
                            </div>
                            {expiryDate ? (
                              <div className="flex flex-col">
                                <span className={cn(
                                  "text-[10px] font-black uppercase",
                                  isExpired ? "text-red-500" : "text-green-600"
                                )}>
                                  {isExpired ? "Expired" : "Active License"}
                                </span>
                                <span className="text-[9px] text-gray-400">
                                  Valid until: {format(expiryDate.toDate(), 'dd MMM yyyy')}
                                </span>
                              </div>
                            ) : (
                              <span className="text-[10px] text-gray-400 italic">No expiry data</span>
                            )}
                          </div>
                        </td>
                        <td className="px-6 py-4 text-right">
                          <div className="flex items-center justify-end gap-2">
                            <button 
                              onClick={() => driver.id && handleResetDriverAssignments(driver.id)}
                              className="p-2 text-gray-300 hover:text-orange-500 hover:bg-orange-50 rounded-lg transition-all"
                              title="Reset All Tickets for this Driver"
                            >
                              <RotateCcw className="w-4 h-4" />
                            </button>
                            <button 
                              onClick={() => driver.id && handleDeleteDriver(driver.id)}
                              className="p-2 text-gray-300 hover:text-red-500 hover:bg-red-50 rounded-lg transition-all"
                              title="Delete Driver"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {drivers.length === 0 && (
                    <tr>
                      <td colSpan={3} className="px-6 py-10 text-center text-gray-400 italic">No drivers registered</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </motion.div>
      ) : activeTab === 'vehicles' ? (
        <motion.div 
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="max-w-4xl mx-auto"
        >
          {/* Vehicles Management */}
          <div className="space-y-6">
            <div className="flex items-center justify-between">
              <h3 className="text-xl font-bold text-gray-800 flex items-center gap-2">
                <Truck className="w-6 h-6 text-indigo-500" /> Vehicles
              </h3>
              <div className="flex gap-2">
                <button 
                  onClick={() => setShowAddVehicleForm(!showAddVehicleForm)}
                  className={cn(
                    "p-2 rounded-xl transition-all shadow-lg",
                    showAddVehicleForm 
                      ? "bg-gray-100 text-gray-600 hover:bg-gray-200 shadow-none" 
                      : "bg-indigo-600 text-white hover:bg-indigo-700 shadow-indigo-100"
                  )}
                  title={showAddVehicleForm ? "Cancel" : "Add Vehicle"}
                >
                  {showAddVehicleForm ? <XCircle className="w-5 h-5" /> : <Plus className="w-5 h-5" />}
                </button>
              </div>
            </div>

            <AnimatePresence>
              {showAddVehicleForm && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  className="overflow-hidden"
                >
                  <form onSubmit={handleAddVehicle} className="bg-indigo-50 p-4 rounded-2xl border border-indigo-100 space-y-3">
                    <div className="space-y-1">
                      <label className="text-[10px] font-bold text-indigo-600 uppercase px-1">Plate Number</label>
                      <input 
                        type="text"
                        placeholder="กข 1234"
                        value={newVehicle.plateNumber}
                        onChange={e => setNewVehicle(prev => ({ ...prev, plateNumber: e.target.value }))}
                        className="w-full px-3 py-2 bg-white rounded-xl border border-indigo-200 text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
                        required
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <label className="text-[10px] font-bold text-indigo-600 uppercase px-1">Type</label>
                        <input 
                          type="text"
                          placeholder="e.g. Van"
                          value={newVehicle.type}
                          onChange={e => setNewVehicle(prev => ({ ...prev, type: e.target.value }))}
                          className="w-full px-3 py-2 bg-white rounded-xl border border-indigo-200 text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
                          required
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="text-[10px] font-bold text-indigo-600 uppercase px-1">Capacity</label>
                        <input 
                          type="number"
                          placeholder="10"
                          value={newVehicle.capacity}
                          onChange={e => setNewVehicle(prev => ({ ...prev, capacity: e.target.value }))}
                          className="w-full px-3 py-2 bg-white rounded-xl border border-indigo-200 text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
                          required
                        />
                      </div>
                    </div>
                    <button 
                      type="submit"
                      className="w-full py-2 bg-indigo-600 text-white rounded-xl font-bold text-sm hover:bg-indigo-700 transition-colors shadow-md shadow-indigo-100"
                    >
                      Save Vehicle
                    </button>
                  </form>
                </motion.div>
              )}
            </AnimatePresence>

            <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
              <table className="w-full text-left">
                <thead className="bg-gray-50 text-xs font-bold text-gray-400 uppercase">
                  <tr>
                    <th className="px-6 py-4">Plate Number</th>
                    <th className="px-6 py-4">Type / Cap</th>
                    <th className="px-6 py-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50">
                  {vehicles.map(vehicle => (
                    <tr key={vehicle.id} className="hover:bg-gray-50/50 transition-colors">
                      <td className="px-6 py-4 font-bold text-gray-900">{vehicle.plateNumber}</td>
                      <td className="px-6 py-4 text-sm text-gray-600">{vehicle.type} ({vehicle.capacity})</td>
                      <td className="px-6 py-4 text-right">
                        <button 
                          onClick={() => vehicle.id && handleDeleteVehicle(vehicle.id)}
                          className="p-2 text-gray-300 hover:text-red-500 transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                  {vehicles.length === 0 && (
                    <tr>
                      <td colSpan={3} className="px-6 py-10 text-center text-gray-400 italic">No vehicles registered</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </motion.div>
      ) : activeTab === 'users' ? (
        <motion.div 
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="space-y-6"
        >
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-white p-5 rounded-2xl border border-slate-100 shadow-sm">
            <div>
              <h3 className="text-xl font-bold text-gray-800 flex items-center gap-2">
                <ShieldCheck className="w-6 h-6 text-indigo-500" /> User Management & History Review
              </h3>
              <p className="text-xs text-gray-500 mt-0.5">
                กำหนดสิทธิ์ Google Maps Route และคลิกที่ชื่อผู้ใช้งานเพื่อตรวจสอบประวัติการเดินทาง แชทสอบถาม และยืนยันค่าเดินทาง
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={userSearchTerm}
                  onChange={(e) => setUserSearchTerm(e.target.value)}
                  placeholder="ค้นหาชื่อ, อีเมล, ตำแหน่ง..."
                  className="pl-9 pr-3 py-2 text-xs font-medium bg-slate-50 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500 w-52"
                />
              </div>
              <div className="flex bg-slate-100 p-1 rounded-xl border border-slate-200">
                {[
                  { id: 'all', label: `ทั้งหมด (${userProfiles.length})` },
                  { id: 'has_trips', label: 'มีประวัติทริป' },
                  { id: 'pending_cost', label: `รอคุยค่าเดินทาง (${activeCostDiscussionCount})` },
                ].map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setUserFilterMode(f.id as any)}
                    className={cn(
                      "px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all",
                      userFilterMode === f.id ? "bg-white text-indigo-700 shadow-sm" : "text-slate-500 hover:text-slate-800"
                    )}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
              <select
                value={userPriorityFilter}
                onChange={(e) => setUserPriorityFilter(e.target.value as any)}
                className="px-3 py-2 text-xs font-bold bg-slate-50 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500 text-slate-700"
                title="กรองตามระดับ Priority"
              >
                <option value="all">Priority: ทั้งหมด</option>
                <option value="high">High (บริการด่วนก่อน)</option>
                <option value="medium">Medium (ใช้ประจำ)</option>
                <option value="low">Low (ทั่วไป)</option>
              </select>
              <button
                type="button"
                onClick={() => {
                  setHistoryScope('all');
                  setActiveTab('history');
                }}
                className="px-3 py-2 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded-xl text-xs font-black flex items-center gap-1.5 transition-all"
              >
                <History className="w-3.5 h-3.5" /> ดูประวัติทั้งหมด
              </button>
            </div>
          </div>

          <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <thead className="bg-gray-50 text-xs font-bold text-gray-400 uppercase">
                  <tr>
                    <th className="px-6 py-4">User (คลิกดูประวัติ)</th>
                    <th className="px-6 py-4">Role/Position</th>
                    <th className="px-6 py-4">Google Maps Route Access</th>
                    <th className="px-6 py-4">Trip History & Cost Chat</th>
                    <th className="px-6 py-4">
                      <div>Priority Level & Remark</div>
                      <span className="block text-[9px] font-medium normal-case text-slate-400 mt-0.5">
                        เลือกระดับความถี่ (High / Medium / Low) เพื่อบริการก่อน
                      </span>
                    </th>
                    <th className="px-6 py-4">Last Activity</th>
                    <th className="px-6 py-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50">
                  {filteredUserProfiles.map(profile => {
                    const stats = userTripStats[profile.uid] || { total: 0, pendingCostOrChat: 0, confirmedCost: 0 };
                    return (
                    <tr key={profile.uid} className="hover:bg-indigo-50/30 transition-colors">
                      <td className="px-6 py-4">
                        <button
                          type="button"
                          onClick={() => setReviewingUserProfile(profile)}
                          className="flex items-center gap-3 text-left group"
                          title="คลิกเพื่อตรวจสอบประวัติการจองและแชทของผู้ใช้นี้"
                        >
                          <div className="w-9 h-9 bg-indigo-100 group-hover:bg-indigo-600 group-hover:text-white rounded-full flex items-center justify-center text-indigo-600 font-bold text-xs uppercase transition-colors">
                            {profile.name?.[0] || profile.email[0]}
                          </div>
                          <div>
                            <p className="font-bold text-gray-900 group-hover:text-indigo-700 text-sm transition-colors">
                              {profile.name || 'Unnamed'}
                            </p>
                            <p className="text-[10px] text-gray-500">{profile.email}</p>
                          </div>
                        </button>
                      </td>
                      <td className="px-6 py-4">
                        <div className="space-y-2">
                          <select
                            value={profile.role}
                            onChange={(e) => handleUpdateUserProfile(profile.uid, { role: e.target.value as any })}
                            className="bg-gray-50 border border-gray-200 rounded px-2 py-1 text-[10px] font-bold focus:ring-1 focus:ring-indigo-500 outline-none block w-full"
                          >
                            <option value="user">Passenger</option>
                            <option value="driver">Driver</option>
                            <option value="admin">Admin</option>
                          </select>
                          <input
                            type="text"
                            placeholder="Position (e.g. Manager)"
                            value={profile.position || ''}
                            onChange={(e) => handleUpdateUserProfile(profile.uid, { position: e.target.value })}
                            onBlur={(e) => logAction('Update User Position', `userProfiles/${profile.uid}`, e.target.value, profile.name)}
                            className="bg-gray-50 border border-gray-200 rounded px-2 py-1 text-[10px] font-bold focus:ring-1 focus:ring-indigo-500 outline-none block w-full"
                          />
                        </div>
                      </td>
                      <td className="px-6 py-4">
                        <button
                          type="button"
                          onClick={async () => {
                            const nextVal = !profile.allowCustomBooking;
                            await handleUpdateUserProfile(profile.uid, { allowCustomBooking: nextVal });
                            logAction(
                              'Toggle Custom Route Access',
                              `userProfiles/${profile.uid}`,
                              `${nextVal ? 'Enabled' : 'Disabled'} Google Maps pickup/destination booking for ${profile.email}`,
                              profile.name
                            );
                          }}
                          className={cn(
                            "px-3 py-1.5 rounded-xl text-[11px] font-bold border transition-all flex items-center gap-1.5",
                            profile.allowCustomBooking || profile.role === 'admin'
                              ? "bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100"
                              : "bg-slate-50 text-slate-500 border-slate-200 hover:bg-slate-100"
                          )}
                          disabled={profile.role === 'admin'}
                          title={profile.role === 'admin' ? 'Admin มีสิทธิ์ใช้งานอยู่แล้ว' : 'คลิกเพื่อเปิด/ปิดสิทธิ์เลือกที่อยู่รับ-ส่งด้วย Google Maps'}
                        >
                          <MapPin className="w-3.5 h-3.5" />
                          {profile.role === 'admin'
                            ? 'Admin (เปิดใช้งานอัตโนมัติ)'
                            : profile.allowCustomBooking
                            ? 'อนุญาต (Google Maps Route)'
                            : 'ปิดใช้งาน (Admin Assign)'}
                        </button>
                      </td>
                      <td className="px-6 py-4">
                        <button
                          type="button"
                          onClick={() => setReviewingUserProfile(profile)}
                          className={cn(
                            "px-3 py-1.5 rounded-xl text-xs font-bold border flex items-center gap-1.5 transition-all",
                            stats.pendingCostOrChat > 0
                              ? "bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100"
                              : "bg-indigo-50 text-indigo-700 border-indigo-200 hover:bg-indigo-100"
                          )}
                        >
                          <History className="w-3.5 h-3.5" />
                          <span>ประวัติ ({stats.total})</span>
                          {stats.pendingCostOrChat > 0 && (
                            <span className="px-1.5 py-0.5 bg-amber-500 text-white rounded-full text-[9px] font-black">
                              {stats.pendingCostOrChat} แชท/ราคา
                            </span>
                          )}
                        </button>
                      </td>
                      <td className="px-6 py-4 min-w-[230px]">
                        {(() => {
                          const currentLevel = getPriorityLevel(profile.priority, profile.priorityLevel);
                          const remarkVal =
                            priorityRemarkDrafts[profile.uid] !== undefined
                              ? priorityRemarkDrafts[profile.uid]
                              : profile.priorityRemark || '';
                          return (
                            <div className="space-y-1.5">
                              <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl border border-slate-200">
                                {(
                                  [
                                    { id: 'high', label: 'High', activeClass: 'bg-rose-600 text-white shadow-sm' },
                                    { id: 'medium', label: 'Medium', activeClass: 'bg-amber-500 text-white shadow-sm' },
                                    { id: 'low', label: 'Low', activeClass: 'bg-slate-600 text-white shadow-sm' },
                                  ] as const
                                ).map((opt) => (
                                  <button
                                    key={opt.id}
                                    type="button"
                                    onClick={() => handleUpdateUserPriority(profile.uid, opt.id, remarkVal)}
                                    className={cn(
                                      "flex-1 px-2 py-1 rounded-lg text-[10px] font-black transition-all",
                                      currentLevel === opt.id
                                        ? opt.activeClass
                                        : "text-slate-500 hover:text-slate-800 hover:bg-white/60"
                                    )}
                                    title={`ตั้งระดับ ${opt.label}${opt.id === 'high' ? ' (บริการด่วนก่อน)' : ''}`}
                                  >
                                    {opt.label}
                                  </button>
                                ))}
                              </div>
                              <input
                                type="text"
                                placeholder="หมายเหตุบริการก่อน (เช่น ใช้รถประจำ)"
                                value={remarkVal}
                                onChange={(e) =>
                                  setPriorityRemarkDrafts((prev) => ({ ...prev, [profile.uid]: e.target.value }))
                                }
                                onBlur={() => {
                                  if (
                                    priorityRemarkDrafts[profile.uid] !== undefined &&
                                    priorityRemarkDrafts[profile.uid].trim() !== (profile.priorityRemark || '')
                                  ) {
                                    handleUpdateUserPriority(profile.uid, currentLevel, priorityRemarkDrafts[profile.uid]);
                                  }
                                }}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.currentTarget.blur();
                                  }
                                }}
                                className="w-full bg-gray-50 border border-gray-200 rounded-lg px-2.5 py-1 text-[10px] font-medium text-slate-700 placeholder:text-slate-400 focus:ring-1 focus:ring-indigo-500 outline-none"
                              />
                              <p className="text-[9px] font-bold text-slate-400">
                                {currentLevel === 'high'
                                  ? '★ บริการลำดับแรก (Priority First)'
                                  : currentLevel === 'medium'
                                  ? '● ผู้โดยสารใช้บริการสม่ำเสมอ'
                                  : '○ ลำดับบริการปกติ'}{' '}
                                · {stats.total} ทริป
                              </p>
                            </div>
                          );
                        })()}
                      </td>
                      <td className="px-6 py-4 text-xs text-gray-500">
                        {profile.lastActive ? format(profile.lastActive.toDate(), 'dd MMM HH:mm', { locale: th }) : 'Never'}
                      </td>
                      <td className="px-6 py-4 text-right">
                        <button 
                          onClick={() => askConfirmation('Deactivate User', `Are you sure you want to remove ${profile.email}?`, () => handleDeleteUser(profile.uid))}
                          className="p-2 text-gray-300 hover:text-red-500 transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                    );
                  })}
                  {filteredUserProfiles.length === 0 && (
                    <tr>
                      <td colSpan={7} className="px-6 py-12 text-center text-gray-400 italic text-sm">
                        ไม่พบข้อมูลผู้ใช้งานตามเงื่อนไขที่ค้นหา
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </motion.div>
      ) : activeTab === 'logs' ? (
        <motion.div 
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="space-y-6"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-xl font-bold text-gray-800 flex items-center gap-2">
              <FileText className="w-6 h-6 text-indigo-500" /> System Logs
            </h3>
            <span className="text-xs text-gray-500 italic">Showing last 200 actions</span>
          </div>

          <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <thead className="bg-gray-50 text-xs font-bold text-gray-400 uppercase">
                  <tr>
                    <th className="px-6 py-4">Timestamp</th>
                    <th className="px-6 py-4">User</th>
                    <th className="px-6 py-4">Action</th>
                    <th className="px-6 py-4">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50">
                  {systemLogs.map(log => (
                    <tr key={log.id} className="hover:bg-gray-50/50 transition-colors">
                      <td className="px-6 py-4 text-xs font-mono text-gray-500">
                        {log.timestamp ? format(log.timestamp.toDate(), 'dd/MM HH:mm:ss') : 'Just now'}
                      </td>
                      <td className="px-6 py-4">
                        <p className="text-xs font-bold text-gray-900">{log.userName}</p>
                        <p className="text-[9px] text-gray-500">{log.userEmail}</p>
                      </td>
                      <td className="px-6 py-4">
                        <span className="px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider bg-indigo-100 text-indigo-700">
                          {log.action}
                        </span>
                      </td>
                      <td className="px-6 py-4">
                        <p className="text-[10px] text-gray-600 line-clamp-1" title={log.details || ''}>
                          {log.path && <span className="font-mono text-gray-400 mr-2">[{log.path}]</span>}
                          {log.details || '-'}
                        </p>
                      </td>
                    </tr>
                  ))}
                  {systemLogs.length === 0 && (
                    <tr>
                      <td colSpan={4} className="px-6 py-10 text-center text-gray-400 italic">No logs available</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </motion.div>
      ) : activeTab === 'settings' ? (
        <motion.div 
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="grid grid-cols-1 md:grid-cols-2 gap-8"
        >
          {/* Pickup Points Management */}
          <div className="space-y-6">
            <div className="flex items-center justify-between">
              <h3 className="text-xl font-bold text-gray-800 flex items-center gap-2">
                <MapPin className="w-6 h-6 text-indigo-500" /> Pickup Points
              </h3>
              <div className="flex gap-2">
                <button 
                  onClick={() => setShowAddPointForm(!showAddPointForm)}
                  className={cn(
                    "p-2 rounded-xl transition-all shadow-lg",
                    showAddPointForm 
                      ? "bg-gray-100 text-gray-600 hover:bg-gray-200 shadow-none" 
                      : "bg-indigo-600 text-white hover:bg-indigo-700 shadow-indigo-100"
                  )}
                  title={showAddPointForm ? "Cancel" : "Add Point Manually"}
                >
                  {showAddPointForm ? <XCircle className="w-5 h-5" /> : <Plus className="w-5 h-5" />}
                </button>
              </div>
            </div>

            <AnimatePresence>
              {showAddPointForm && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  className="overflow-hidden"
                >
                  <form onSubmit={handleAddPickupPointManual} className="bg-indigo-50 p-4 rounded-2xl border border-indigo-100 space-y-3">
                    <div className="space-y-1">
                      <label className="text-[10px] font-bold text-indigo-600 uppercase px-1">Point Name</label>
                      <input 
                        type="text"
                        placeholder="e.g. Main Gate"
                        value={newPoint.name}
                        onChange={e => setNewPoint(prev => ({ ...prev, name: e.target.value }))}
                        className="w-full px-3 py-2 bg-white rounded-xl border border-indigo-200 text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
                        required
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <label className="text-[10px] font-bold text-indigo-600 uppercase px-1">Latitude</label>
                        <input 
                          type="number"
                          step="any"
                          placeholder="7.0089"
                          value={newPoint.lat}
                          onChange={e => setNewPoint(prev => ({ ...prev, lat: e.target.value }))}
                          className="w-full px-3 py-2 bg-white rounded-xl border border-indigo-200 text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
                          required
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="text-[10px] font-bold text-indigo-600 uppercase px-1">Longitude</label>
                        <input 
                          type="number"
                          step="any"
                          placeholder="100.4747"
                          value={newPoint.lng}
                          onChange={e => setNewPoint(prev => ({ ...prev, lng: e.target.value }))}
                          className="w-full px-3 py-2 bg-white rounded-xl border border-indigo-200 text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
                          required
                        />
                      </div>
                    </div>
                    <button 
                      type="submit"
                      className="w-full py-2 bg-indigo-600 text-white rounded-xl font-bold text-sm hover:bg-indigo-700 transition-colors shadow-md shadow-indigo-100"
                    >
                      Save Pickup Point
                    </button>
                  </form>
                </motion.div>
              )}
            </AnimatePresence>

            <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
              <div className="max-h-[400px] overflow-y-auto">
                <table className="w-full text-left">
                  <thead className="bg-gray-50 text-xs font-bold text-gray-400 uppercase sticky top-0 z-10">
                    <tr>
                      <th className="px-6 py-4">Name</th>
                      <th className="px-6 py-4 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-50">
                    {pickupPoints.map(point => (
                      <tr key={point.id} className="hover:bg-gray-50/50 transition-colors">
                        <td className="px-6 py-4">
                          <p className="font-bold text-gray-900 text-sm">{point.name}</p>
                          <p className="text-[10px] text-gray-400">{point.lat.toFixed(4)}, {point.lng.toFixed(4)}</p>
                        </td>
                        <td className="px-6 py-4 text-right space-x-1">
                          <button 
                            onClick={() => point.id && handleRenamePickupPoint(point.id, point.name)}
                            className="p-1.5 text-gray-400 hover:text-indigo-600 transition-colors"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          <button 
                            onClick={() => point.id && handleDeletePickupPoint(point.id)}
                            className="p-1.5 text-gray-400 hover:text-red-500 transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                    {pickupPoints.length === 0 && (
                      <tr>
                        <td colSpan={2} className="px-6 py-10 text-center text-gray-400 italic">No pickup points registered</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* Destinations Management */}
          <div className="space-y-6">
            <div className="flex items-center justify-between">
              <h3 className="text-xl font-bold text-gray-800 flex items-center gap-2">
                <MapIcon className="w-6 h-6 text-indigo-500" /> Destinations
              </h3>
              <div className="flex gap-2">
                <button 
                  onClick={() => setShowAddDestForm(!showAddDestForm)}
                  className={cn(
                    "p-2 rounded-xl transition-all shadow-lg",
                    showAddDestForm 
                      ? "bg-gray-100 text-gray-600 hover:bg-gray-200 shadow-none" 
                      : "bg-indigo-600 text-white hover:bg-indigo-700 shadow-indigo-100"
                  )}
                  title={showAddDestForm ? "Cancel" : "Add Destination Manually"}
                >
                  {showAddDestForm ? <XCircle className="w-5 h-5" /> : <Plus className="w-5 h-5" />}
                </button>
              </div>
            </div>

            <AnimatePresence>
              {showAddDestForm && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  className="overflow-hidden"
                >
                  <form onSubmit={handleAddDestinationManual} className="bg-indigo-50 p-4 rounded-2xl border border-indigo-100 space-y-3">
                    <div className="space-y-1">
                      <label className="text-[10px] font-bold text-indigo-600 uppercase px-1">Destination Name</label>
                      <input 
                        type="text"
                        placeholder="e.g. SLB HIB base"
                        value={newDest.name}
                        onChange={e => setNewDest(prev => ({ ...prev, name: e.target.value }))}
                        className="w-full px-3 py-2 bg-white rounded-xl border border-indigo-200 text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
                        required
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[10px] font-bold text-indigo-600 uppercase px-1">Description (Optional)</label>
                      <input 
                        type="text"
                        placeholder="e.g. Main Office"
                        value={newDest.description}
                        onChange={e => setNewDest(prev => ({ ...prev, description: e.target.value }))}
                        className="w-full px-3 py-2 bg-white rounded-xl border border-indigo-200 text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <label className="text-[10px] font-bold text-indigo-600 uppercase px-1">Latitude</label>
                        <input 
                          type="number"
                          step="any"
                          placeholder="7.0089"
                          value={newDest.lat}
                          onChange={e => setNewDest(prev => ({ ...prev, lat: e.target.value }))}
                          className="w-full px-3 py-2 bg-white rounded-xl border border-indigo-200 text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
                          required
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="text-[10px] font-bold text-indigo-600 uppercase px-1">Longitude</label>
                        <input 
                          type="number"
                          step="any"
                          placeholder="100.4747"
                          value={newDest.lng}
                          onChange={e => setNewDest(prev => ({ ...prev, lng: e.target.value }))}
                          className="w-full px-3 py-2 bg-white rounded-xl border border-indigo-200 text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
                          required
                        />
                      </div>
                    </div>
                    <button 
                      type="submit"
                      className="w-full py-2 bg-indigo-600 text-white rounded-xl font-bold text-sm hover:bg-indigo-700 transition-colors shadow-md shadow-indigo-100"
                    >
                      Save Destination
                    </button>
                  </form>
                </motion.div>
              )}
            </AnimatePresence>

            <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
              <div className="max-h-[400px] overflow-y-auto">
                <table className="w-full text-left">
                  <thead className="bg-gray-50 text-xs font-bold text-gray-400 uppercase sticky top-0 z-10">
                    <tr>
                      <th className="px-6 py-4">Name</th>
                      <th className="px-6 py-4 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-50">
                    {destinations.map(dest => (
                      <tr key={dest.id} className="hover:bg-gray-50/50 transition-colors">
                        <td className="px-6 py-4">
                          <p className="font-bold text-gray-900 text-sm">{dest.name}</p>
                          {dest.description && <p className="text-[10px] text-indigo-500 font-medium">{dest.description}</p>}
                          <p className="text-[10px] text-gray-400">{dest.lat.toFixed(4)}, {dest.lng.toFixed(4)}</p>
                        </td>
                        <td className="px-6 py-4 text-right space-x-1">
                          <button 
                            onClick={() => dest.id && handleEditDestCoords(dest.id, dest.lat, dest.lng)}
                            className="p-1.5 text-gray-400 hover:text-indigo-600 transition-colors"
                            title="Edit Coordinates"
                          >
                            <MapPin className="w-3.5 h-3.5" />
                          </button>
                          <button 
                            onClick={() => dest.id && handleRenameDestination(dest.id, dest.name)}
                            className="p-1.5 text-gray-400 hover:text-indigo-600 transition-colors"
                            title="Rename Destination"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          <button 
                            onClick={() => dest.id && handleDeleteDestination(dest.id)}
                            className="p-1.5 text-gray-400 hover:text-red-500 transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                    {destinations.length === 0 && (
                      <tr>
                        <td colSpan={2} className="px-6 py-10 text-center text-gray-400 italic">No destinations registered</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
          
          {/* Database Maintenance Section */}
          {isSuperAdmin && (
            <div className="space-y-4 pt-6 border-t border-gray-100">
              <h3 className="text-xl font-bold text-gray-800 flex items-center gap-2">
                <ShieldCheck className="w-6 h-6 text-red-500" /> Database Maintenance
              </h3>
              <div className="bg-red-50 p-6 rounded-2xl border border-red-100 space-y-4">
                <div>
                  <h4 className="text-sm font-bold text-red-700">Storage Optimization</h4>
                  <p className="text-xs text-red-600 mt-1">
                    Delete older records to keep the system fast and avoid storage quota issues. 
                    <span className="block mt-1 font-bold italic text-red-700">
                      * หมายเหตุ: ปุ่ม "Clean History" จะลบเฉพาะข้อมูลที่เก่ากว่า 30 วันเท่านั้น ข้อมูล "Today" และ "Tomorrow" จะไม่ถูกลบ
                    </span>
                  </p>
                </div>
                <div className="flex flex-wrap gap-3">
                  {isQuotaExceeded && (
                    <div className="w-full p-3 bg-red-100 border border-red-200 rounded-xl text-red-700 text-xs font-bold mb-2 flex items-center gap-2">
                       <AlertCircle className="w-4 h-4" />
                       โควต้าเต็ม: ไม่สามารถใช้ปุ่มล้างข้อมูลได้ในขณะนี้ การลบข้อมูลถือเป็นการ "เขียน" ลงฐานข้อมูล (Quota full: Maintenance disabled)
                    </div>
                  )}
                  <button
                    onClick={handleCleanupHistory}
                    disabled={isQuotaExceeded}
                    className="flex items-center gap-2 px-4 py-2 bg-red-600 text-white rounded-xl font-bold text-sm shadow-lg shadow-red-100 hover:bg-red-700 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    <Trash2 className="w-4 h-4" />
                    Clean History (30+ Days)
                  </button>
                  <button
                    onClick={handleResetAllAssignments}
                    disabled={isQuotaExceeded}
                    className="flex items-center gap-2 px-4 py-2 bg-indigo-600 text-white rounded-xl font-bold text-sm shadow-lg shadow-indigo-100 hover:bg-indigo-700 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    <Users className="w-4 h-4" />
                    Unassign All Drivers
                  </button>
                  <button
                    onClick={handleClearCompletedRegistrations}
                    disabled={isQuotaExceeded}
                    className="flex items-center gap-2 px-4 py-2 bg-amber-600 text-white rounded-xl font-bold text-sm shadow-lg shadow-amber-100 hover:bg-amber-700 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    <CheckCircle className="w-4 h-4" />
                    Clear Completed
                  </button>
                  <button
                    onClick={handleWipeAllRegistrations}
                    disabled={isQuotaExceeded}
                    className="flex items-center gap-2 px-4 py-2 bg-red-900 text-white rounded-xl font-bold text-sm shadow-lg shadow-red-900/20 hover:bg-black transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    <AlertCircle className="w-4 h-4" />
                    Wipe All Tickets (System Reset)
                  </button>
                  <button
                    disabled={isQuotaExceeded}
                    onClick={handleClearOldLogs}
                    className="flex items-center gap-2 px-4 py-2 bg-slate-600 text-white rounded-xl font-bold text-sm shadow-lg shadow-slate-100 hover:bg-slate-700 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    <FileText className="w-4 h-4" />
                    Clear Old Logs
                  </button>
                </div>
              </div>
            </div>
          )}
        </motion.div>
      ) : activeTab === 'admins' && isPrimaryMasterAdmin ? (
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="space-y-6"
        >
          {/* Header & Legacy Sync Banner */}
          <div className="bg-white p-6 rounded-3xl border border-slate-100 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2.5 flex-wrap">
                <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center shrink-0">
                  <KeyRound className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-xl font-black text-slate-900">
                    Admin Directory &amp; Permission Control
                  </h3>
                  <p className="text-xs text-slate-500">
                    ดึงรายชื่อแอดมินเดิมจากประวัติระบบ และกำหนดสิทธิ์การเข้าถึงระหว่าง Admin Master กับ Admin Logistic
                  </p>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={isSavingAdmin || isQuotaExceeded}
                onClick={handleSyncLegacyAdminsToDirectory}
                className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black flex items-center gap-2 shadow-sm transition-all disabled:opacity-50 cursor-pointer"
              >
                {isSavingAdmin ? <Loader2 className="w-4 h-4 animate-spin" /> : <RotateCcw className="w-4 h-4" />}
                <span>ซิงค์ข้อมูลแอดมินเก่าลงฐานข้อมูล ({discoveredAdmins.filter((a) => !a.sources.includes('admin_directory')).length} รายการใหม่)</span>
              </button>
            </div>
          </div>

          {/* Permission Level Guide Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-5 rounded-2xl bg-gradient-to-br from-amber-50 to-orange-50/60 border border-amber-200 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-400 text-amber-950 text-xs font-black">
                  <Crown className="w-3.5 h-3.5" /> Admin Master
                </span>
                <span className="text-xs font-black text-amber-900 tabular-nums">
                  {discoveredAdmins.filter((a) => a.status === 'active' && a.adminLevel === 'master').length} คน
                </span>
              </div>
              <p className="text-xs font-bold text-slate-800">ควบคุมระบบทั้งหมด (Full System Access)</p>
              <ul className="text-[11px] text-slate-600 space-y-1 list-disc pl-4">
                <li>เห็น Ticket ลูกค้าทุกคนทุกงาน และมอบหมาย/โอนงานให้ Admin Logistic ได้</li>
                <li>จัดการสิทธิ์ Admin, ผู้ใช้งาน, คนขับรถ, รถ, จุดรับ-ส่ง, System Logs และ Settings</li>
                <li>ใช้งานระบบ Auto-Fleet และลบ/ล้างประวัติข้อมูลได้</li>
              </ul>
            </div>

            <div className="p-5 rounded-2xl bg-gradient-to-br from-sky-50 to-indigo-50/60 border border-sky-200 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-sky-600 text-white text-xs font-black">
                  <Lock className="w-3.5 h-3.5" /> Admin Logistic
                </span>
                <span className="text-xs font-black text-sky-900 tabular-nums">
                  {discoveredAdmins.filter((a) => a.status === 'active' && a.adminLevel === 'logistic').length} คน
                </span>
              </div>
              <p className="text-xs font-bold text-slate-800">เห็นเฉพาะงาน Ticket ที่ได้รับมอบหมาย (Ticket-Scoped)</p>
              <ul className="text-[11px] text-slate-600 space-y-1 list-disc pl-4">
                <li>เห็นเฉพาะ Ticket ของลูกค้าที่ Admin Master มอบหมาย (Assign) ให้ดูแลเท่านั้น</li>
                <li>ไม่เห็น Ticket ทั้งหมดของลูกค้าคนอื่น หรืองานที่ยังไม่ได้มอบหมาย</li>
                <li>สามารถจัดรถ/คนขับ, แชทเสนอราคา, อนุมัติแผน และปิดงานเฉพาะ Ticket ที่รับผิดชอบได้</li>
              </ul>
            </div>
          </div>

          {/* Add / Update Admin Permission Form */}
          <form
            onSubmit={handleAddAdminFromForm}
            className="bg-white p-5 sm:p-6 rounded-2xl border border-slate-200 shadow-sm space-y-4"
          >
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <h4 className="text-sm font-black text-slate-900 flex items-center gap-2">
                <UserPlus className="w-4 h-4 text-indigo-600" />
                เพิ่มหรือกำหนดสิทธิ์ผู้ดูแลระบบ (Add / Configure Admin)
              </h4>
              <span className="text-[11px] text-slate-500">
                สิทธิ์จะมีผลทันทีเมื่อผู้ดูแลเข้าสู่ระบบด้วย Google Account อีเมลที่ระบุ
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
              <div className="md:col-span-3 space-y-1">
                <label className="text-[10px] font-bold text-slate-500 uppercase">Google Email *</label>
                <input
                  type="email"
                  required
                  value={adminForm.email}
                  onChange={(e) => setAdminForm((prev) => ({ ...prev, email: e.target.value }))}
                  placeholder="name@gmail.com"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-900 focus:ring-2 focus:ring-indigo-500 outline-none"
                />
              </div>
              <div className="md:col-span-2 space-y-1">
                <label className="text-[10px] font-bold text-slate-500 uppercase">ชื่อผู้ดูแล</label>
                <input
                  type="text"
                  value={adminForm.name}
                  onChange={(e) => setAdminForm((prev) => ({ ...prev, name: e.target.value }))}
                  placeholder="เช่น คุณเอ / Admin A"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-900 focus:ring-2 focus:ring-indigo-500 outline-none"
                />
              </div>
              <div className="md:col-span-2 space-y-1">
                <label className="text-[10px] font-bold text-slate-500 uppercase">ตำแหน่ง / ฝ่าย</label>
                <input
                  type="text"
                  value={adminForm.position}
                  onChange={(e) => setAdminForm((prev) => ({ ...prev, position: e.target.value }))}
                  placeholder="Logistics / Ops"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-medium text-slate-800 focus:ring-2 focus:ring-indigo-500 outline-none"
                />
              </div>
              <div className="md:col-span-3 space-y-1">
                <label className="text-[10px] font-bold text-slate-500 uppercase">ระดับสิทธิ์ (Permission Level)</label>
                <select
                  value={adminForm.adminLevel}
                  onChange={(e) => setAdminForm((prev) => ({ ...prev, adminLevel: e.target.value as AdminLevel }))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-black text-slate-900 focus:ring-2 focus:ring-indigo-500 outline-none"
                >
                  <option value="logistic">Admin Logistic (เห็นเฉพาะ Ticket ที่รับผิดชอบ)</option>
                  <option value="master">Admin Master (ควบคุมระบบทั้งหมด)</option>
                </select>
              </div>
              <div className="md:col-span-2 flex items-end">
                <button
                  type="submit"
                  disabled={isSavingAdmin || isQuotaExceeded}
                  className="w-full py-2 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black flex items-center justify-center gap-1.5 shadow-sm disabled:opacity-50 cursor-pointer"
                >
                  {isSavingAdmin ? <Loader2 className="w-4 h-4 animate-spin" /> : <UserCheck className="w-4 h-4" />}
                  <span>บันทึกสิทธิ์</span>
                </button>
              </div>
            </div>
          </form>

          {/* Discovered Legacy & Active Admins Directory */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="p-4 sm:p-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50/60">
              <div>
                <h4 className="text-sm font-black text-slate-900 flex items-center gap-2">
                  <UserCog className="w-4 h-4 text-indigo-600" />
                  รายชื่อแอดมินทั้งหมดที่ดึงจากระบบและประวัติเก่า ({discoveredAdmins.length})
                </h4>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  รวมรายชื่อจาก Super Admins เดิม, User Profiles, ประวัติการ Assign / ปิดงาน Ticket และ System Logs
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={adminSearchTerm}
                    onChange={(e) => setAdminSearchTerm(e.target.value)}
                    placeholder="ค้นหาชื่อ, อีเมล..."
                    className="pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-medium outline-none focus:ring-2 focus:ring-indigo-500 w-48"
                  />
                </div>
                <select
                  value={adminFilterLevel}
                  onChange={(e) => setAdminFilterLevel(e.target.value as any)}
                  className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-700 outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  <option value="all">ทั้งหมด ({discoveredAdmins.length})</option>
                  <option value="master">Admin Master</option>
                  <option value="logistic">Admin Logistic</option>
                  <option value="revoked">ระงับสิทธิ์แล้ว</option>
                </select>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <thead className="bg-slate-50 text-[11px] font-black text-slate-400 uppercase border-b border-slate-100">
                  <tr>
                    <th className="px-5 py-3.5">Admin / Email</th>
                    <th className="px-5 py-3.5">แหล่งข้อมูลที่พบ (Legacy &amp; System)</th>
                    <th className="px-5 py-3.5">ประวัติ Ticket &amp; Logs</th>
                    <th className="px-5 py-3.5">ระดับสิทธิ์ (Permission)</th>
                    <th className="px-5 py-3.5 text-right">จัดการสิทธิ์ / ดูงาน</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {discoveredAdmins
                    .filter((adm) => {
                      if (adminFilterLevel === 'master' && (adm.status !== 'active' || adm.adminLevel !== 'master')) return false;
                      if (adminFilterLevel === 'logistic' && (adm.status !== 'active' || adm.adminLevel !== 'logistic')) return false;
                      if (adminFilterLevel === 'revoked' && adm.status !== 'revoked') return false;
                      if (!adminSearchTerm.trim()) return true;
                      const q = adminSearchTerm.toLowerCase();
                      return (
                        adm.name.toLowerCase().includes(q) ||
                        adm.email.toLowerCase().includes(q) ||
                        (adm.position || '').toLowerCase().includes(q)
                      );
                    })
                    .map((adm) => {
                      const assignedTickets = registrations.filter(
                        (r) => r.assignedAdminEmail?.toLowerCase() === adm.email.toLowerCase()
                      );
                      const isInspecting = selectedAdminInspectEmail === adm.email;
                      return (
                        <React.Fragment key={adm.email}>
                          <tr className={cn('hover:bg-slate-50/70 transition-colors', adm.status === 'revoked' && 'opacity-60 bg-slate-50')}>
                            <td className="px-5 py-4 align-top">
                              <div className="flex items-start gap-2.5">
                                <div
                                  className={cn(
                                    'w-9 h-9 rounded-full flex items-center justify-center font-black text-xs uppercase shrink-0',
                                    adm.isProtectedMaster
                                      ? 'bg-amber-400 text-amber-950'
                                      : adm.status === 'revoked'
                                      ? 'bg-slate-200 text-slate-500'
                                      : adm.adminLevel === 'master'
                                      ? 'bg-indigo-600 text-white'
                                      : 'bg-sky-100 text-sky-800'
                                  )}
                                >
                                  {adm.name[0] || adm.email[0]}
                                </div>
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <span className="font-black text-slate-900 text-sm">{adm.name}</span>
                                    {adm.isProtectedMaster && (
                                      <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-300 text-[9px] font-black">
                                        Primary Owner
                                      </span>
                                    )}
                                    {adm.email === currentEmailLower && (
                                      <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-700 text-[9px] font-black">
                                        คุณ
                                      </span>
                                    )}
                                  </div>
                                  <p className="text-[11px] text-slate-500">{adm.email}</p>
                                  {adm.position && (
                                    <p className="text-[10px] font-bold text-indigo-600 mt-0.5">{adm.position}</p>
                                  )}
                                </div>
                              </div>
                            </td>

                            <td className="px-5 py-4 align-top">
                              <div className="flex flex-wrap gap-1 max-w-[230px]">
                                {adm.sources.includes('legacy_super_admin') && (
                                  <span className="px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-bold">
                                    Legacy Super Admin
                                  </span>
                                )}
                                {adm.sources.includes('admin_directory') && (
                                  <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">
                                    กำหนดสิทธิ์แล้ว
                                  </span>
                                )}
                                {adm.sources.includes('user_profile') && (
                                  <span className="px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 border border-indigo-200 text-[10px] font-bold">
                                    User Profile
                                  </span>
                                )}
                                {adm.sources.includes('ticket_history') && (
                                  <span className="px-2 py-0.5 rounded-md bg-purple-50 text-purple-700 border border-purple-200 text-[10px] font-bold">
                                    ประวัติ Ticket เก่า
                                  </span>
                                )}
                                {adm.sources.includes('system_log') && (
                                  <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200 text-[10px] font-bold">
                                    System Log
                                  </span>
                                )}
                              </div>
                            </td>

                            <td className="px-5 py-4 align-top">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 text-[10px] font-black tabular-nums">
                                  Open: {adm.openTicketCount}
                                </span>
                                <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 text-[10px] font-black tabular-nums">
                                  Done: {adm.completedTicketCount}
                                </span>
                                {adm.logActionCount > 0 && (
                                  <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-bold tabular-nums">
                                    Logs: {adm.logActionCount}
                                  </span>
                                )}
                              </div>
                              {adm.lastSeenMs > 0 && (
                                <p className="text-[10px] text-slate-400 mt-1">
                                  อัปเดตล่าสุด: {format(new Date(adm.lastSeenMs), 'dd MMM yyyy HH:mm', { locale: th })}
                                </p>
                              )}
                            </td>

                            <td className="px-5 py-4 align-top">
                              {adm.isProtectedMaster ? (
                                <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-400 text-amber-950 text-[11px] font-black">
                                  <Crown className="w-3.5 h-3.5" /> Admin Master (ถาวร)
                                </span>
                              ) : adm.status === 'revoked' ? (
                                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-rose-100 text-rose-700 text-[11px] font-black">
                                  ระงับสิทธิ์ Admin แล้ว
                                </span>
                              ) : (
                                <div className="inline-flex items-center bg-slate-100 p-1 rounded-xl border border-slate-200">
                                  <button
                                    type="button"
                                    disabled={isSavingAdmin || isQuotaExceeded}
                                    onClick={() =>
                                      handleSaveAdminDirectoryEntry({
                                        email: adm.email,
                                        name: adm.name,
                                        position: adm.position,
                                        notes: adm.notes,
                                        uid: adm.uid,
                                        adminLevel: 'master',
                                        status: 'active',
                                      })
                                    }
                                    className={cn(
                                      'px-2.5 py-1 rounded-lg text-[10px] font-black transition-all cursor-pointer',
                                      adm.adminLevel === 'master'
                                        ? 'bg-amber-400 text-amber-950 shadow-xs'
                                        : 'text-slate-500 hover:text-slate-900'
                                    )}
                                  >
                                    Admin Master
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isSavingAdmin || isQuotaExceeded}
                                    onClick={() =>
                                      handleSaveAdminDirectoryEntry({
                                        email: adm.email,
                                        name: adm.name,
                                        position: adm.position,
                                        notes: adm.notes,
                                        uid: adm.uid,
                                        adminLevel: 'logistic',
                                        status: 'active',
                                      })
                                    }
                                    className={cn(
                                      'px-2.5 py-1 rounded-lg text-[10px] font-black transition-all cursor-pointer',
                                      adm.adminLevel === 'logistic'
                                        ? 'bg-sky-600 text-white shadow-xs'
                                        : 'text-slate-500 hover:text-slate-900'
                                    )}
                                  >
                                    Admin Logistic
                                  </button>
                                </div>
                              )}
                            </td>

                            <td className="px-5 py-4 align-top text-right">
                              <div className="flex flex-wrap items-center justify-end gap-1.5">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setSelectedAdminInspectEmail(isInspecting ? null : adm.email)
                                  }
                                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-indigo-50 text-slate-700 hover:text-indigo-700 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <Eye className="w-3.5 h-3.5" />
                                  <span>ดู Ticket ({assignedTickets.length})</span>
                                </button>
                                {!adm.isProtectedMaster && (
                                  <>
                                    {adm.status === 'revoked' ? (
                                      <button
                                        type="button"
                                        disabled={isSavingAdmin || isQuotaExceeded}
                                        onClick={() =>
                                          handleSaveAdminDirectoryEntry({
                                            email: adm.email,
                                            name: adm.name,
                                            position: adm.position,
                                            uid: adm.uid,
                                            adminLevel: adm.adminLevel,
                                            status: 'active',
                                          })
                                        }
                                        className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-black cursor-pointer"
                                      >
                                        เปิดสิทธิ์อีกครั้ง
                                      </button>
                                    ) : (
                                      <button
                                        type="button"
                                        disabled={isSavingAdmin || isQuotaExceeded}
                                        onClick={() =>
                                          askConfirmation(
                                            'ระงับสิทธิ์ Admin',
                                            `ยืนยันการระงับสิทธิ์ Admin ของ ${adm.name} (${adm.email})? ผู้ใช้จะไม่สามารถเข้าหน้า Admin Dashboard ได้อีก`,
                                            () =>
                                              handleSaveAdminDirectoryEntry({
                                                email: adm.email,
                                                name: adm.name,
                                                position: adm.position,
                                                uid: adm.uid,
                                                adminLevel: adm.adminLevel,
                                                status: 'revoked',
                                              })
                                          )
                                        }
                                        className="px-2.5 py-1.5 rounded-lg border border-rose-200 bg-white hover:bg-rose-50 text-rose-600 text-[11px] font-bold cursor-pointer"
                                      >
                                        ระงับสิทธิ์
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      disabled={isSavingAdmin || isQuotaExceeded}
                                      onClick={() =>
                                        askConfirmation(
                                          'ลบแอดมินออกจากระบบ',
                                          `ยืนยันการลบ ${adm.name} (${adm.email}) ออกจากระบบแอดมิน? บัญชีนี้จะถูกถอดสิทธิ์ Admin ทั้งหมดและถูกลบออกจากรายชื่อทันที`,
                                          () => handleDeleteAdmin(adm)
                                        )
                                      }
                                      title="ลบแอดมินออกจากระบบ"
                                      className="px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-bold inline-flex items-center gap-1 shadow-xs transition-all disabled:opacity-50 cursor-pointer"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                      <span>ลบแอดมิน</span>
                                    </button>
                                  </>
                                )}
                              </div>
                            </td>
                          </tr>

                          {isInspecting && (
                            <tr className="bg-indigo-50/40">
                              <td colSpan={5} className="px-5 py-4">
                                <div className="rounded-xl bg-white border border-indigo-200 p-4 space-y-2">
                                  <div className="flex items-center justify-between gap-2">
                                    <p className="text-xs font-black text-indigo-900">
                                      รายการ Ticket ที่มอบหมายให้ {adm.name} ({assignedTickets.length} รายการ)
                                    </p>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setAdminOwnerFilter(adm.email);
                                        setShowAllDates(true);
                                        setActiveTab('daily');
                                      }}
                                      className="px-2.5 py-1 rounded-lg bg-indigo-600 text-white text-[10px] font-black cursor-pointer"
                                    >
                                      เปิดกรองในหน้า Daily
                                    </button>
                                  </div>
                                  {assignedTickets.length === 0 ? (
                                    <p className="text-xs text-slate-400 italic">
                                      ยังไม่มี Ticket ที่มอบหมายให้ Admin ท่านนี้ — สามารถเลือก Assign งานให้จากแท็บ Daily ได้
                                    </p>
                                  ) : (
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                                      {assignedTickets.slice(0, 10).map((t) => (
                                        <div
                                          key={t.id}
                                          className="p-2.5 rounded-lg border border-slate-200 bg-slate-50 flex items-center justify-between gap-2"
                                        >
                                          <div className="min-w-0">
                                            <p className="font-bold text-slate-900 truncate">
                                              #{t.id?.substring(0, 8).toUpperCase()} · {t.fullName}
                                            </p>
                                            <p className="text-[10px] text-slate-500 truncate">
                                              {t.pickupPoint} → {t.destination} ({t.status})
                                            </p>
                                          </div>
                                          <button
                                            type="button"
                                            onClick={() => setReviewReg(t)}
                                            className="px-2 py-1 rounded bg-white border border-slate-200 text-[10px] font-bold text-indigo-700 hover:bg-indigo-50 shrink-0 cursor-pointer"
                                          >
                                            ตรวจสอบ
                                          </button>
                                        </div>
                                      ))}
                                    </div>
                                  )}
                                </div>
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      );
                    })}
                </tbody>
              </table>
            </div>
          </div>

          {legacyUnnamedAdmins.length > 0 && (
            <div className="bg-amber-50/70 p-4 rounded-2xl border border-amber-200 space-y-2">
              <p className="text-xs font-black text-amber-900">
                ชื่อผู้รับผิดชอบจาก Ticket เก่าที่ยังไม่ได้ผูกอีเมล ({legacyUnnamedAdmins.length} ชื่อ)
              </p>
              <div className="flex flex-wrap gap-2">
                {legacyUnnamedAdmins.map((legacyName) => (
                  <button
                    key={legacyName}
                    type="button"
                    onClick={() =>
                      setAdminForm((prev) => ({ ...prev, name: legacyName, adminLevel: 'logistic' }))
                    }
                    className="px-3 py-1 rounded-lg bg-white border border-amber-300 text-xs font-bold text-amber-900 hover:bg-amber-100 cursor-pointer"
                  >
                    + ผูกอีเมลให้ "{legacyName}"
                  </button>
                ))}
              </div>
            </div>
          )}
        </motion.div>
      ) : (
        <div />
      )}
      <PromptModal 
        isOpen={promptModal.isOpen}
        onClose={() => setPromptModal(prev => ({ ...prev, isOpen: false }))}
        onConfirm={promptModal.onConfirm}
        title={promptModal.title}
        message={promptModal.message}
        placeholder={promptModal.placeholder}
        initialValue={promptModal.initialValue}
        confirmText={promptModal.confirmText}
        type={promptModal.type}
        icon={promptModal.icon}
      />

      {/* Fleet Assistant Trigger */}
      <button
        onClick={() => setShowFleetAssistant(true)}
        className="fixed bottom-24 right-6 w-14 h-14 bg-slate-900 text-white rounded-2xl shadow-2xl flex items-center justify-center hover:scale-110 active:scale-95 transition-all z-40 group border border-slate-700"
      >
        <Sparkles className="w-6 h-6 text-indigo-400 group-hover:animate-pulse" />
        <div className="absolute right-full mr-3 px-3 py-1 bg-slate-900 text-white text-[10px] font-bold rounded-lg opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap hidden md:block border border-slate-700">
          Fleet Assistant
        </div>
      </button>

      <AnimatePresence>
        {showFleetAssistant && (
          <FleetAssistant onClose={() => setShowFleetAssistant(false)} />
        )}
      </AnimatePresence>

      {/* Registration Details Modal */}
      <Modal
        isOpen={!!viewingApp}
        onClose={() => setViewingApp(null)}
        title="Driver Registration Details"
        message=""
        type="info"
        showCancel={false}
      >
        {viewingApp && (
          <div className="space-y-6">
            <div className="flex items-center gap-4 p-4 bg-indigo-50 rounded-2xl border border-indigo-100">
              <div className="w-12 h-12 bg-white rounded-xl flex items-center justify-center text-indigo-600 shadow-sm">
                <User className="w-6 h-6" />
              </div>
              <div>
                <h4 className="font-black text-slate-900">{viewingApp.driverName}</h4>
                <p className="text-xs text-slate-500">{viewingApp.email}</p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1">
                <p className="text-[10px] font-black text-slate-400 uppercase">Phone Number</p>
                <p className="text-sm font-bold text-slate-700">{viewingApp.phoneNumber}</p>
              </div>
              <div className="space-y-1">
                <p className="text-[10px] font-black text-slate-400 uppercase">Status</p>
                <span className={cn(
                  "px-2 py-0.5 rounded-full text-[10px] font-black uppercase",
                  viewingApp.status === 'approved' ? "bg-green-100 text-green-600" : "bg-orange-100 text-orange-600"
                )}>
                  {viewingApp.status}
                </span>
              </div>
              {viewingApp.approvedAt && (
                <div className="space-y-1">
                  <p className="text-[10px] font-black text-slate-400 uppercase">Approved At</p>
                  <p className="text-sm font-bold text-slate-700">
                    {format(viewingApp.approvedAt.toDate(), 'dd MMM yyyy HH:mm')}
                  </p>
                </div>
              )}
              {viewingApp.expiryDate && (
                <div className="space-y-1">
                  <p className="text-[10px] font-black text-slate-400 uppercase">Expiry Date</p>
                  <p className="text-sm font-bold text-red-600">
                    {format(viewingApp.expiryDate.toDate(), 'dd MMM yyyy')}
                  </p>
                </div>
              )}
            </div>

            <div className="space-y-2">
              <p className="text-[10px] font-black text-slate-400 uppercase">Driving Experience</p>
              <div className="p-4 bg-slate-50 rounded-2xl border border-slate-100 italic text-sm text-slate-600 leading-relaxed">
                "{viewingApp.experience}"
              </div>
            </div>

            <div className="space-y-3">
              <p className="text-[10px] font-black text-slate-400 uppercase flex items-center gap-2">
                <Car className="w-3 h-3" /> Vehicle Information
              </p>
              <div className="grid grid-cols-2 gap-4 p-4 bg-slate-50 rounded-2xl border border-slate-100">
                <div>
                  <p className="text-[9px] font-bold text-slate-400 uppercase">Plate Number</p>
                  <p className="text-xs font-black text-slate-700">{viewingApp.vehiclePlate}</p>
                </div>
                <div>
                  <p className="text-[9px] font-bold text-slate-400 uppercase">Type & Capacity</p>
                  <p className="text-xs font-bold text-slate-700">{viewingApp.vehicleType} ({viewingApp.vehicleCapacity} Seats)</p>
                </div>
              </div>
            </div>

            {(typeof viewingApp.assessmentScore === 'number' || viewingApp.licenseType) && (
              <div className="space-y-3">
                <p className="text-[10px] font-black text-slate-400 uppercase flex items-center gap-2">
                  <ShieldCheck className="w-3 h-3" /> Defensive Driving &amp; Safety Certification
                </p>
                <div className="p-4 bg-emerald-50/70 rounded-2xl border border-emerald-200 space-y-2 text-xs">
                  {viewingApp.licenseType && (
                    <p className="text-slate-700">
                      <strong>ใบขับขี่:</strong> {viewingApp.licenseType}{' '}
                      {viewingApp.nationalIdOrLicense ? `(${viewingApp.nationalIdOrLicense})` : ''}
                    </p>
                  )}
                  {typeof viewingApp.assessmentScore === 'number' && (
                    <p className="text-slate-800 font-bold tabular-nums">
                      คะแนนทดสอบหลักสูตร: {viewingApp.assessmentScore}% ({viewingApp.assessmentCorrectCount}/{viewingApp.assessmentTotalCount})
                    </p>
                  )}
                  <p className="text-slate-700">
                    เทคนิค Defensive Driving: {viewingApp.defensiveDrivingModulesCompleted?.length || 0}/5 เทคนิค ·{' '}
                    F.L.O.W.E.R.S: {viewingApp.flowersInspectionMastered ? 'ผ่านการฝึก' : '-'} ·{' '}
                    กฎ 16 ชม.: {viewingApp.sixteenHourRuleAcknowledged ? 'ยืนยันรับทราบแล้ว' : '-'}
                  </p>
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>
      <Modal 
        isOpen={confirmModal.isOpen}
        onClose={() => setConfirmModal(prev => ({ ...prev, isOpen: false }))}
        onConfirm={confirmModal.onConfirm}
        title={confirmModal.title}
        message={confirmModal.message}
        confirmText={confirmModal.confirmText}
        type={confirmModal.type}
        showCancel={confirmModal.showCancel}
      />

      {/* Trip Summary Modal */}
      <Modal
        isOpen={showTripSummary}
        onClose={() => setShowTripSummary(false)}
        title={`Trip Summary - ${format(new Date(selectedDate), 'dd MMM yyyy', { locale: th })}`}
        message=""
        showCancel={false}
        confirmText="Close"
        onConfirm={() => setShowTripSummary(false)}
      >
        <div className="space-y-6 max-h-[70vh] overflow-y-auto p-1">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {Object.values(groups).map((group, idx) => (
              <div key={idx} className="bg-gray-50 p-4 rounded-2xl border border-gray-100">
                <div className="flex justify-between items-start mb-2">
                  <div>
                    <h4 className="font-bold text-gray-900">{group.point}</h4>
                    <p className="text-xs text-indigo-600 font-medium">→ {group.destination}</p>
                  </div>
                  <span className="bg-indigo-100 text-indigo-600 px-2 py-1 rounded-lg text-[10px] font-black">
                    {group.count} Pax
                  </span>
                </div>
                <div className="space-y-1 text-[11px]">
                  <div className="flex justify-between">
                    <span className="text-gray-400">Vehicle:</span>
                    <span className="font-bold">{group.vehicle}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-400">Driver:</span>
                    <span className="font-bold">{group.driver}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
          {Object.keys(groups).length === 0 && (
            <p className="text-center text-gray-400 py-10">No trips scheduled for this date.</p>
          )}
        </div>
      </Modal>

      <Modal
        isOpen={showShareModal}
        onClose={() => setShowShareModal(false)}
        title="Share Driver Registration Link"
        message="Copy the link below and send it to potential drivers. They can sign in and complete their registration."
        confirmText={copied ? "Copied!" : "Copy Link"}
        onConfirm={handleCopyLink}
        showCancel={true}
        cancelText="Close"
      >
        <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 mt-4">
          <div className="flex items-center justify-between gap-4">
            <code className="text-xs font-mono text-slate-600 break-all">
              {window.location.origin}?tab=driver
            </code>
            <button 
              onClick={handleCopyLink}
              className={cn(
                "p-2 rounded-lg transition-all",
                copied ? "bg-green-100 text-green-600" : "bg-white text-slate-400 hover:text-indigo-600 border border-slate-200"
              )}
            >
              {copied ? <CheckCircle className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
            </button>
          </div>
        </div>
        <div className="mt-6 space-y-3">
          <p className="text-[10px] font-black text-slate-400 uppercase tracking-wider">Instructions for Drivers:</p>
          <ol className="text-xs text-slate-600 space-y-2 list-decimal pl-4">
            <li>Open the link in a mobile or desktop browser.</li>
            <li>Click on the <strong>Driver</strong> tab.</li>
            <li>Sign in with a Google account.</li>
            <li>Fill out the registration form and submit.</li>
            <li>Wait for your approval in the Admin Dashboard.</li>
          </ol>
        </div>
      </Modal>
      {/* Admin Trip History Review Modal */}
      <AnimatePresence>
        {reviewReg && (() => {
          const liveReviewReg = registrations.find((r) => r.id === reviewReg.id) || reviewReg;
          return (
          <div className="fixed inset-0 z-[9997] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 16 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 16 }}
              className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-2xl max-h-[90vh] overflow-y-auto"
            >
              <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between sticky top-0 z-10">
                <div className="flex items-center gap-2.5">
                  <History className="w-5 h-5 text-indigo-400" />
                  <div>
                    <h3 className="text-base font-black">
                      ตรวจสอบประวัติการเดินทาง #{liveReviewReg.id?.substring(0, 8).toUpperCase()}
                    </h3>
                    <p className="text-[11px] text-slate-300">
                      {liveReviewReg.fullName} • {liveReviewReg.phoneNumber}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setReviewReg(null)}
                  className="p-1.5 rounded-xl hover:bg-white/10"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="p-6 space-y-5 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-1.5">
                    <p className="text-[10px] font-black text-slate-400 uppercase">Route, Capacity & Addresses</p>
                    <div className="flex flex-wrap gap-1.5 pb-1">
                      <span className="px-2 py-0.5 rounded-md bg-indigo-100 text-indigo-800 text-[10px] font-black">
                        ผู้โดยสาร {liveReviewReg.passengerCount ?? 1} คน
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-amber-100 text-amber-900 text-[10px] font-black">
                        สัมภาระ {liveReviewReg.baggageCount ?? 0} ใบ
                      </span>
                    </div>
                    <p className="font-bold text-slate-900">จุดรับ: {liveReviewReg.pickupPoint}</p>
                    {liveReviewReg.pickupAddress && <p className="text-slate-500">{liveReviewReg.pickupAddress}</p>}
                    <p className="font-bold text-indigo-700 pt-1">ปลายทาง: {liveReviewReg.destination}</p>
                    {liveReviewReg.destinationAddress && <p className="text-slate-500">{liveReviewReg.destinationAddress}</p>}
                    {liveReviewReg.additionalDropPoints && liveReviewReg.additionalDropPoints.length > 0 && (
                      <div className="pt-1 space-y-1">
                        {liveReviewReg.additionalDropPoints.map((dp, idx) => (
                          <p key={idx} className="text-[11px] font-bold text-amber-900 bg-amber-50 px-2 py-1 rounded-lg border border-amber-200">
                            จุดส่งที่ {idx + 2}: {dp.name}
                          </p>
                        ))}
                      </div>
                    )}
                    {liveReviewReg.passengerLocationNotes && (
                      <p className="text-amber-800 font-medium pt-1">หมายเหตุ: {liveReviewReg.passengerLocationNotes}</p>
                    )}
                  </div>
                  <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-1.5">
                    <p className="text-[10px] font-black text-slate-400 uppercase">Status & Timeline</p>
                    <p><span className="font-bold">สถานะ:</span> <span className="uppercase font-black text-indigo-700">{liveReviewReg.status}</span></p>
                    <p><span className="font-bold">วันเดินทาง:</span> {liveReviewReg.travelDate ? format(new Date(liveReviewReg.travelDate), 'dd MMM yyyy HH:mm', { locale: th }) : '-'}</p>
                    <p><span className="font-bold">รถ / คนขับ:</span> {liveReviewReg.vehicleAssigned || '-'} / {liveReviewReg.driverName || '-'}</p>
                    {liveReviewReg.createdAt?.toDate && <p><span className="font-bold">สร้างเมื่อ:</span> {format(liveReviewReg.createdAt.toDate(), 'dd MMM yyyy HH:mm')}</p>}
                    {liveReviewReg.pickedUpAt?.toDate && <p className="text-blue-700"><span className="font-bold">รับผู้โดยสาร:</span> {format(liveReviewReg.pickedUpAt.toDate(), 'dd MMM yyyy HH:mm')}</p>}
                    {liveReviewReg.completedAt?.toDate && <p className="text-emerald-700"><span className="font-bold">เสร็จสิ้นทริป:</span> {format(liveReviewReg.completedAt.toDate(), 'dd MMM yyyy HH:mm')}</p>}
                  </div>
                </div>

                {/* Ticket Admin Ownership & Completion Attribution */}
                <div className="p-4 bg-indigo-50/70 rounded-2xl border border-indigo-200 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <p className="text-[10px] font-black text-indigo-700 uppercase">Ticket Admin Ownership & Task Completion</p>
                      <p className="text-slate-600 text-[11px]">
                        ระบุชื่อ Admin ผู้รับผิดชอบ Ticket เพื่อติดตามความคืบหน้าและผู้ปิดงานของผู้โดยสารรายนี้
                      </p>
                    </div>
                    {isMasterAdmin && !liveReviewReg.assignedAdminName && currentUser && (
                      <button
                        type="button"
                        onClick={() =>
                          liveReviewReg.id &&
                          handleAssignTicketAdmin(liveReviewReg.id, {
                            uid: currentUser.uid,
                            name: currentAdminDisplayName,
                            email: currentUser.email,
                          })
                        }
                        className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-[11px] font-black flex items-center gap-1.5 shrink-0"
                      >
                        <UserCheck className="w-3.5 h-3.5" /> รับผิดชอบงานนี้เอง
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-start">
                    {isMasterAdmin ? (
                      <AdminOwnerSelector
                        admins={adminOptions}
                        selectedAdminName={liveReviewReg.assignedAdminName}
                        selectedAdminEmail={liveReviewReg.assignedAdminEmail}
                        currentAdminEmail={currentUser?.email}
                        currentAdminName={currentAdminDisplayName}
                        openWorkload={adminOpenWorkload}
                        completedWorkload={adminCompletedWorkload}
                        onAssign={(admin) => liveReviewReg.id && handleAssignTicketAdmin(liveReviewReg.id, admin)}
                      />
                    ) : (
                      <div className="p-2.5 bg-sky-50 rounded-xl border border-sky-200 text-[11px] text-sky-900 font-bold flex items-center gap-1.5">
                        <Lock className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                        <span>มอบหมายให้คุณโดย Admin Master (Admin Logistic)</span>
                      </div>
                    )}
                    <div className="p-2.5 bg-white rounded-xl border border-indigo-100 space-y-1 text-[11px]">
                      <p>
                        <span className="font-bold text-slate-600">ผู้รับผิดชอบ Ticket:</span>{' '}
                        <span className="font-black text-indigo-700">{liveReviewReg.assignedAdminName || 'ยังไม่ระบุ'}</span>
                        {liveReviewReg.assignedAdminEmail ? ` (${liveReviewReg.assignedAdminEmail})` : ''}
                      </p>
                      {liveReviewReg.assignedAdminBy && (
                        <p className="text-slate-500">
                          มอบหมายโดย {liveReviewReg.assignedAdminBy}
                          {liveReviewReg.assignedAdminAt?.toDate ? ` เมื่อ ${format(liveReviewReg.assignedAdminAt.toDate(), 'dd MMM yyyy HH:mm')}` : ''}
                        </p>
                      )}
                      {liveReviewReg.status === 'completed' && (
                        <p className="text-emerald-700 font-bold">
                          ปิดงานสำเร็จโดย: {liveReviewReg.completedByAdminName || liveReviewReg.assignedAdminName || 'Admin'}
                          {liveReviewReg.completedAt?.toDate ? ` (${format(liveReviewReg.completedAt.toDate(), 'dd MMM yyyy HH:mm')})` : ''}
                        </p>
                      )}
                    </div>
                  </div>
                </div>

                <div className="p-4 bg-sky-50/70 rounded-2xl border border-sky-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="text-[10px] font-black text-sky-700 uppercase">Driver Trip Plan & Approval</p>
                      <span className={cn("px-2 py-0.5 rounded-full text-[10px] font-black border", getTripPlanStatusMeta(liveReviewReg.planStatus).badgeClass)}>
                        {getTripPlanStatusMeta(liveReviewReg.planStatus).shortLabel}
                      </span>
                    </div>
                    {liveReviewReg.planRecommendedRoute ? (
                      <>
                        <p className="font-bold text-slate-900">เส้นทาง: {liveReviewReg.planRecommendedRoute}</p>
                        {liveReviewReg.planRecommendedTime && (
                          <p className="text-slate-700">ช่วงเวลาเหมาะสม: {liveReviewReg.planRecommendedTime}</p>
                        )}
                        {liveReviewReg.planRestStops && liveReviewReg.planRestStops.length > 0 && (
                          <p className="text-amber-800 font-semibold flex items-center gap-1">
                            <Coffee className="w-3.5 h-3.5" />
                            จุดแวะพัก: {liveReviewReg.planRestStops.map((s) => s.name).join(' • ')}
                          </p>
                        )}
                      </>
                    ) : (
                      <p className="text-slate-500">ยังไม่มีข้อเสนอแนะเส้นทางจากคนขับ</p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const target = liveReviewReg;
                      setReviewReg(null);
                      setTripPlanReg(target);
                    }}
                    className="px-4 py-2.5 bg-sky-600 hover:bg-sky-700 text-white rounded-xl text-xs font-black flex items-center gap-1.5 shadow-md shrink-0"
                  >
                    <RouteIcon className="w-4 h-4" /> ตรวจสอบความพร้อม & อนุมัติแผน
                  </button>
                </div>

                <div className="p-4 bg-indigo-50/60 rounded-2xl border border-indigo-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <p className="text-[10px] font-black text-indigo-500 uppercase">Transportation Cost & Direct Chat</p>
                    <p className="text-base font-black text-slate-900 mt-0.5">
                      {liveReviewReg.estimatedCost !== undefined && liveReviewReg.estimatedCost !== null
                        ? `฿${liveReviewReg.estimatedCost.toLocaleString()}`
                        : 'ยังไม่ได้เสนอราคา'}
                      <span className="ml-2 text-xs font-bold text-indigo-700 uppercase">
                        ({liveReviewReg.costStatus || 'unquoted'})
                      </span>
                    </p>
                    {liveReviewReg.costNotes && <p className="text-slate-600 mt-0.5">{liveReviewReg.costNotes}</p>}
                    {liveReviewReg.lastChatMessage && (
                      <p className="text-indigo-700 font-medium mt-1">แชทล่าสุด: "{liveReviewReg.lastChatMessage}"</p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const target = liveReviewReg;
                      setReviewReg(null);
                      setChatCostReg(target);
                    }}
                    className="px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-black flex items-center gap-1.5 shadow-md shrink-0"
                  >
                    <MessageSquare className="w-4 h-4" /> เปิดแชท & เสนอราคาค่าเดินทาง
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
          );
        })()}
      </AnimatePresence>

      {/* Per-User Trip History & Chat Review Modal (from Users Tab) */}
      <AnimatePresence>
        {reviewingUserProfile && (
          <div className="fixed inset-0 z-[9996] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 16 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 16 }}
              className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden"
            >
              <div className="px-6 py-4 bg-gradient-to-r from-slate-900 to-indigo-900 text-white flex items-center justify-between shrink-0">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full bg-white/15 flex items-center justify-center font-black text-sm uppercase">
                    {reviewingUserProfile.name?.[0] || reviewingUserProfile.email[0]}
                  </div>
                  <div>
                    <h3 className="text-base font-black">
                      ประวัติการเดินทางของ {reviewingUserProfile.name || reviewingUserProfile.email}
                    </h3>
                    <p className="text-xs text-indigo-200">
                      {reviewingUserProfile.email} {reviewingUserProfile.position ? `• ${reviewingUserProfile.position}` : ''}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setReviewingUserProfile(null)}
                  className="p-1.5 rounded-xl hover:bg-white/10"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="p-6 overflow-y-auto space-y-3 flex-1">
                {(() => {
                  const userRegs = registrations
                    .filter(r => r.uid === reviewingUserProfile.uid)
                    .sort((a, b) => new Date(b.travelDate).getTime() - new Date(a.travelDate).getTime());

                  if (userRegs.length === 0) {
                    return (
                      <div className="p-12 text-center bg-slate-50 rounded-2xl border border-dashed border-slate-200 text-slate-400 text-sm">
                        ผู้ใช้งานรายนี้ยังไม่มีประวัติการจองการเดินทาง
                      </div>
                    );
                  }

                  return userRegs.map(reg => (
                    <div
                      key={reg.id}
                      className="p-4 bg-slate-50 hover:bg-indigo-50/40 rounded-2xl border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs font-mono bg-white px-2 py-0.5 rounded border border-slate-200 font-bold text-slate-600">
                            #{reg.id?.substring(0, 8).toUpperCase()}
                          </span>
                          <span className="text-sm font-black text-slate-900">
                            {new Date(reg.travelDate).toLocaleDateString('th-TH', { day: '2-digit', month: 'short', year: '2-digit', hour: '2-digit', minute: '2-digit' })}
                          </span>
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase bg-indigo-100 text-indigo-700">
                            {reg.status}
                          </span>
                          {reg.estimatedCost !== undefined && reg.estimatedCost !== null && (
                            <span className={cn(
                              "px-2 py-0.5 rounded-full text-[10px] font-black",
                              reg.costStatus === 'confirmed'
                                ? "bg-emerald-100 text-emerald-700"
                                : "bg-amber-100 text-amber-800"
                            )}>
                              ฿{reg.estimatedCost.toLocaleString()} ({reg.costStatus || 'quoted'})
                            </span>
                          )}
                        </div>
                        <p className="text-xs font-bold text-slate-700 truncate">
                          {reg.pickupPoint} → <span className="text-indigo-700">{reg.destination}</span>
                        </p>
                        {reg.lastChatMessage && (
                          <p className="text-[11px] text-slate-500 truncate">
                            แชทล่าสุด: "{reg.lastChatMessage}"
                          </p>
                        )}
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => setReviewReg(reg)}
                          className="px-3 py-1.5 bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 rounded-xl text-xs font-bold flex items-center gap-1"
                        >
                          <Eye className="w-3.5 h-3.5" /> ตรวจสอบ
                        </button>
                        <button
                          type="button"
                          onClick={() => setChatCostReg(reg)}
                          className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-black flex items-center gap-1 shadow-sm"
                        >
                          <MessageSquare className="w-3.5 h-3.5" /> แชท & ค่าเดินทาง
                        </button>
                      </div>
                    </div>
                  ));
                })()}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Admin Direct Chat & Transportation Cost Quoting Modal */}
      <TripChatCostModal
        isOpen={Boolean(chatCostReg)}
        onClose={() => setChatCostReg(null)}
        registration={chatCostReg}
        mode="admin"
      />

      {/* Admin Expanded Booking Calendar Modal (View booked days, chat, schedule & quote) */}
      <BookingCalendarModal
        isOpen={showBookingCalendar}
        onClose={() => setShowBookingCalendar(false)}
        selectedDate={selectedDate}
        onSelectDate={(dateStr) => {
          setSelectedDate(dateStr);
          setShowAllDates(false);
        }}
        onOpenChatCost={(reg) => setChatCostReg(reg)}
        onOpenReview={(reg) => setReviewReg(reg)}
        onOpenTripPlan={(reg) => setTripPlanReg(reg)}
        userProfileByUid={userProfileByUid}
        adminLevel={adminLevel}
        adminEmail={currentEmailLower}
      />

      {/* Admin Trip Plan Review & Send to Customer Modal */}
      <TripPlanModal
        isOpen={Boolean(tripPlanReg)}
        onClose={() => setTripPlanReg(null)}
        registration={
          tripPlanReg
            ? registrations.find((r) => r.id === tripPlanReg.id) || tripPlanReg
            : null
        }
        mode="admin"
        actorName={currentUser?.displayName || currentUser?.email || 'Admin'}
        pickupPoints={pickupPoints}
        destinations={destinations}
      />
    </div>
  );
}
