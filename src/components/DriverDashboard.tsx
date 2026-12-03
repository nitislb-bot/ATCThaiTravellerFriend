import React, { useEffect, useState, useRef } from 'react';
import { collection, query, where, onSnapshot, doc, updateDoc, setDoc, writeBatch, deleteDoc, serverTimestamp, orderBy } from 'firebase/firestore';
import { db, auth } from '../firebase';
import { Registration, DriverLocation, UserProfile, Driver, DriverAvailabilitySlot, DriverAvailabilityStatus, PickupPoint, DriverApplication, Vehicle, DestinationBase } from '../types';
import { MapPin, Navigation, Calendar, List, Play, Square, Loader2, CheckCircle, Clock, Phone, User, Map as MapIcon, ChevronRight, Car, Users, FileText, Trash2, Mail, ShieldCheck, CreditCard, Award, Power, AlertCircle, Bell, Save, X, Edit2, Search, ChevronDown, Sparkles, Radio, CalendarClock, CalendarDays, ExternalLink, Luggage, RefreshCw, Route as RouteIcon, Coffee } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { cn, handleFirestoreError, isQuotaError, isWriteQuotaExceeded, logAction, markWriteQuotaExceeded, OperationType } from '../lib/utils';
import { calculateDistanceKm, estimateEtaMinutes, formatDistanceLabel, getTicketPickupCoords } from '../lib/geo';
import { addDaysToDateKey, buildDriverAvailabilitySlotId, getDriverAvailabilityForDate, toLocalDateKey } from '../lib/driverAvailability';
import { useMapsLibrary } from '@vis.gl/react-google-maps';
import { MapContainer, TileLayer, Marker, Popup, Polyline, useMap } from 'react-leaflet';
import L from 'leaflet';
import { format, isToday, isTomorrow, parseISO, isValid } from 'date-fns';
import { th } from 'date-fns/locale';
import Modal from './Modal';
import TripPlanModal, { getTripPlanStatusMeta } from './TripPlanModal';
import DriverScheduleBoard from './DriverScheduleBoard';

interface AutoRouteEta {
  etaMinutes: number;
  distanceMeters: number;
  source: 'google_maps' | 'gps_estimate';
  computedAt: number;
}

// Custom icon for Driver (Blue Car)
const DriverCarIcon = L.divIcon({
  className: 'driver-car-icon',
  html: `<div style="background-color: #3b82f6; width: 34px; height: 34px; border-radius: 50%; border: 3px solid white; box-shadow: 0 4px 6px rgba(0,0,0,0.2); display: flex; align-items: center; justify-content: center; color: white; transform: rotate(0deg); transition: all 0.3s ease;">
    <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-1.1 0-2 .9-2 2v7c0 1.1.9 2 2 2h10"/><circle cx="7" cy="17" r="2"/><circle cx="17" cy="17" r="2"/></svg>
  </div>`,
  iconSize: [34, 34],
  iconAnchor: [17, 17]
});

const PickupIcon = L.divIcon({
  className: 'pickup-icon',
  html: `<div style="background-color: #4f46e5; width: 24px; height: 24px; border-radius: 50%; border: 2px solid white; display: flex; align-items: center; justify-content: center; color: white;">
    <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/></svg>
  </div>`,
  iconSize: [24, 24],
  iconAnchor: [12, 24]
});

function ChangeView({ center }: { center: [number, number] }) {
  const map = useMap();
  useEffect(() => {
    if (map && center) {
      map.setView(center, map.getZoom());
    }
  }, [map, center]);
  return null;
}

export default function DriverDashboard({ profile, isQuotaExceeded: isQuotaExceededProp }: { profile: UserProfile, isQuotaExceeded?: boolean }) {
  const superAdmins = ["nitislb@gmail.com", "sirimonsuwanno@gmail.com", "natnicha.b43@gmail.com", "natnichab43@gmail.com", "muay280243@gmail.com", "baibua1703@gmail.com"];
  const isSuperAdmin = auth.currentUser?.email?.toLowerCase() ? superAdmins.includes(auth.currentUser.email.toLowerCase().trim()) : false;
  
  const [selectedViewDriverId, setSelectedViewDriverId] = useState<string | null>(null);
  const effectiveDriverId = selectedViewDriverId || profile.driverId || (isSuperAdmin ? auth.currentUser?.uid : null);
  
  const [tasks, setTasks] = useState<Registration[]>([]);
  const lastTasksRef = useRef<Record<string, Registration>>({});
  const [notifications, setNotifications] = useState<{id: string, message: string, taskName: string, time: Date}[]>([]);
  const [showNotifications, setShowNotifications] = useState(false);
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [editValues, setEditValues] = useState<Partial<Registration>>({});
  const [pickupPoints, setPickupPoints] = useState<PickupPoint[]>([]);
  const [destinations, setDestinations] = useState<DestinationBase[]>([]);
  const [loading, setLoading] = useState(true);
  const [currentLocation, setCurrentLocation] = useState<[number, number] | null>(null);
  const [activeTab, setActiveTab] = useState<'tasks' | 'tomorrow' | 'future' | 'calendar' | 'map' | 'profile' | 'fleet'>('tasks');
  const [futureSearchQuery, setFutureSearchQuery] = useState('');
  const [futureDateFilter, setFutureDateFilter] = useState('');
  const [myApplication, setMyApplication] = useState<DriverApplication | null>(null);
  const [driverRecord, setDriverRecord] = useState<Driver | null>(null);
  const driverEmails = [auth.currentUser?.email?.toLowerCase()].filter(Boolean) as string[];
  const driverIds = [effectiveDriverId, driverRecord?.id].filter(Boolean) as string[];
  const allPossibleIds = React.useMemo(() => Array.from(new Set([...driverIds, ...driverEmails])), [driverIds, driverEmails]);
  const [showStatusModal, setShowStatusModal] = useState(false);
  const [statusReason, setStatusReason] = useState('');
  const [isUpdatingStatus, setIsUpdatingStatus] = useState(false);
  const [allDrivers, setAllDrivers] = useState<Driver[]>([]);
  const [allApplications, setAllApplications] = useState<DriverApplication[]>([]);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [availabilitySlots, setAvailabilitySlots] = useState<DriverAvailabilitySlot[]>([]);
  const [viewingApp, setViewingApp] = useState<DriverApplication | null>(null);
  const [isTripActive, setIsTripActive] = useState(false);
  const [lastLocationBroadcastAt, setLastLocationBroadcastAt] = useState<Date | null>(null);
  const [isQuotaExceededInternal, setIsQuotaExceededInternal] = useState(() => isWriteQuotaExceeded());
  const isQuotaExceeded = isQuotaExceededProp || isQuotaExceededInternal;
  const heartbeatInterval = useRef<NodeJS.Timeout | null>(null);
  const wasTripActiveRef = useRef(false);
  const hasEnRouteTask = React.useMemo(
    () => tasks.some((t) => t.status === 'en_route' && !t.pickedUpAt),
    [tasks]
  );
  const isActivelyTracking = isTripActive || hasEnRouteTask;

  const routesLib = useMapsLibrary('routes');
  const [gpsStatus, setGpsStatus] = useState<'idle' | 'locating' | 'ready' | 'error'>('idle');
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [routeEtaByTaskId, setRouteEtaByTaskId] = useState<Record<string, AutoRouteEta>>({});
  const [computingEtaTaskIds, setComputingEtaTaskIds] = useState<Record<string, boolean>>({});
  const routeEtaCacheRef = useRef<Record<string, AutoRouteEta>>({});
  const inFlightEtaKeysRef = useRef<Record<string, boolean>>({});

  // Accept / Reject task states
  const [acceptModalTask, setAcceptModalTask] = useState<Registration | null>(null);
  const [rejectModalTask, setRejectModalTask] = useState<Registration | null>(null);
  const [rejectReason, setRejectReason] = useState<string>('ติดภารกิจอื่นอยู่ (Currently on another trip)');
  const [customRejectReason, setCustomRejectReason] = useState<string>('');
  const [isSubmittingResponse, setIsSubmittingResponse] = useState(false);
  const [tripPlanModalTask, setTripPlanModalTask] = useState<Registration | null>(null);
  const [acknowledgingPlanTaskId, setAcknowledgingPlanTaskId] = useState<string | null>(null);

  // Read-only local GPS lookup so Google Maps ETA can auto-calculate before a trip starts without burning Firestore writes
  const refreshLocalGps = React.useCallback((): Promise<[number, number] | null> => {
    return new Promise((resolve) => {
      if (!navigator.geolocation) {
        setGpsStatus('error');
        setGpsError('อุปกรณ์ไม่รองรับ GPS (Geolocation unavailable)');
        resolve(null);
        return;
      }
      setGpsStatus('locating');
      setGpsError(null);
      const tryGetPosition = (highAccuracy: boolean) => {
        navigator.geolocation.getCurrentPosition(
          (position) => {
            const coords: [number, number] = [position.coords.latitude, position.coords.longitude];
            setCurrentLocation(coords);
            setGpsStatus('ready');
            setGpsError(null);
            resolve(coords);
          },
          (err) => {
            if (highAccuracy) {
              tryGetPosition(false);
            } else {
              console.warn('Driver local GPS warning:', err.message || err.code);
              setGpsStatus('error');
              setGpsError('ไม่สามารถเข้าถึงตำแหน่ง GPS ได้ กรุณาอนุญาตการเข้าถึงตำแหน่ง');
              resolve(null);
            }
          },
          {
            enableHighAccuracy: highAccuracy,
            timeout: highAccuracy ? 7000 : 12000,
            maximumAge: 30000
          }
        );
      };
      tryGetPosition(true);
    });
  }, []);

  useEffect(() => {
    refreshLocalGps();
  }, [refreshLocalGps]);

  const computeTaskGoogleEta = React.useCallback(
    async (task: Registration, options?: { forceRefresh?: boolean; originOverride?: [number, number] | null }): Promise<AutoRouteEta | null> => {
      const taskId = task.id;
      if (!taskId) return null;

      const originCoords = options?.originOverride ?? currentLocation;
      const pickupCoords = getTicketPickupCoords(task, pickupPoints);
      const fallbackAddress =
        task.pickupAddress?.trim() ||
        (task.pickupPoint && task.pickupPoint !== 'Pending Admin Assignment' ? task.pickupPoint.trim() : '');

      if (!originCoords || (!pickupCoords && !fallbackAddress)) {
        return null;
      }

      const originKey = `${originCoords[0].toFixed(3)},${originCoords[1].toFixed(3)}`;
      const destKey = pickupCoords
        ? `${pickupCoords.lat.toFixed(4)},${pickupCoords.lng.toFixed(4)}`
        : fallbackAddress;
      const cacheKey = `${taskId}:${originKey}->${destKey}`;

      if (!options?.forceRefresh && routeEtaCacheRef.current[cacheKey]) {
        const cached = routeEtaCacheRef.current[cacheKey];
        setRouteEtaByTaskId((prev) => (prev[taskId]?.computedAt === cached.computedAt ? prev : { ...prev, [taskId]: cached }));
        return cached;
      }

      if (inFlightEtaKeysRef.current[cacheKey]) {
        return routeEtaByTaskId[taskId] ?? null;
      }

      inFlightEtaKeysRef.current[cacheKey] = true;
      setComputingEtaTaskIds((prev) => ({ ...prev, [taskId]: true }));

      try {
        if (routesLib && (routesLib.Route as any)?.computeRoutes) {
          const request = {
            origin: { lat: originCoords[0], lng: originCoords[1] },
            destination: pickupCoords ? { lat: pickupCoords.lat, lng: pickupCoords.lng } : fallbackAddress,
            travelMode: 'DRIVING',
            fields: ['distanceMeters', 'durationMillis']
          };

          const response = await (routesLib.Route as any).computeRoutes(request);
          const primaryRoute = response?.routes?.[0];
          if (primaryRoute && typeof primaryRoute.durationMillis === 'number') {
            const etaMinutes = Math.max(1, Math.round(primaryRoute.durationMillis / 60000));
            const distanceMeters = typeof primaryRoute.distanceMeters === 'number' ? primaryRoute.distanceMeters : 0;
            const result: AutoRouteEta = {
              etaMinutes,
              distanceMeters,
              source: 'google_maps',
              computedAt: Date.now()
            };
            routeEtaCacheRef.current[cacheKey] = result;
            setRouteEtaByTaskId((prev) => ({ ...prev, [taskId]: result }));
            return result;
          }
        }
      } catch (err: any) {
        const msg = String(err?.message || err || '');
        if (
          msg.includes('RESOURCE_EXHAUSTED') ||
          msg.includes('OVER_QUERY_LIMIT') ||
          msg.includes('Quota') ||
          msg.includes('429')
        ) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        } else {
          console.warn('Google Maps Route.computeRoutes fallback:', msg);
        }
      } finally {
        delete inFlightEtaKeysRef.current[cacheKey];
        setComputingEtaTaskIds((prev) => ({ ...prev, [taskId]: false }));
      }

      // Graceful GPS distance fallback if Google Maps Routes is unavailable or quota-limited
      if (pickupCoords) {
        const distKm = calculateDistanceKm(originCoords[0], originCoords[1], pickupCoords.lat, pickupCoords.lng);
        const result: AutoRouteEta = {
          etaMinutes: estimateEtaMinutes(distKm),
          distanceMeters: Math.round(distKm * 1000),
          source: 'gps_estimate',
          computedAt: Date.now()
        };
        routeEtaCacheRef.current[cacheKey] = result;
        setRouteEtaByTaskId((prev) => ({ ...prev, [taskId]: result }));
        return result;
      }

      return null;
    },
    [currentLocation, pickupPoints, routesLib, routeEtaByTaskId]
  );

  const handleOpenAcceptModal = async (task: Registration) => {
    setAcceptModalTask(task);
    const coords = currentLocation || (await refreshLocalGps());
    if (coords) {
      void computeTaskGoogleEta(task, { originOverride: coords });
    }
  };

  const handleConfirmAccept = async () => {
    if (!acceptModalTask?.id || isQuotaExceeded || isWriteQuotaExceeded()) return;
    setIsSubmittingResponse(true);
    try {
      let computed = routeEtaByTaskId[acceptModalTask.id] || null;
      if (!computed) {
        const coords = currentLocation || (await refreshLocalGps());
        if (coords) {
          computed = await computeTaskGoogleEta(acceptModalTask, { originOverride: coords });
        }
      }

      const finalEta = computed?.etaMinutes ?? acceptModalTask.etaMinutes ?? 15;
      const distLabel =
        computed && computed.distanceMeters > 0
          ? formatDistanceLabel(computed.distanceMeters / 1000)
          : null;
      const formattedEtaString = distLabel
        ? `${finalEta} นาที (${distLabel})`
        : `${finalEta} นาที (${finalEta} mins)`;

      await updateDoc(doc(db, 'registrations', acceptModalTask.id), {
        driverResponseStatus: 'accepted',
        status: 'en_route',
        etaMinutes: Number(finalEta),
        etaString: formattedEtaString,
        acceptedAt: serverTimestamp(),
        driverName: profile.name || acceptModalTask.driverName || 'Driver',
        driverPhone: profile.phoneNumber || acceptModalTask.driverPhone || ''
      });
      logAction(
        'Driver Accepted Ticket',
        'registrations',
        `Driver ${profile.name} accepted ticket for ${acceptModalTask.fullName} with Google Maps Auto ETA ${finalEta}m`
      );
      setAcceptModalTask(null);
      updateLocation();
    } catch (err: any) {
      console.error('Accept ticket error:', err);
      if (isQuotaError(err)) {
        markWriteQuotaExceeded(err);
        setIsQuotaExceededInternal(true);
      } else {
        handleFirestoreError(err, OperationType.UPDATE, `registrations/${acceptModalTask.id}`);
      }
    } finally {
      setIsSubmittingResponse(false);
    }
  };

  const handleOpenRejectModal = (task: Registration) => {
    setRejectModalTask(task);
    setRejectReason('ติดภารกิจอื่นอยู่ (Currently on another trip)');
    setCustomRejectReason('');
  };

  const handleConfirmReject = async () => {
    if (!rejectModalTask?.id || isQuotaExceeded || isWriteQuotaExceeded()) return;
    const finalReason = rejectReason === 'อื่นๆ (ระบุ)' ? customRejectReason.trim() : rejectReason;
    if (!finalReason) {
      alert('โปรดระบุเหตุผลในการปฏิเสธงาน');
      return;
    }
    setIsSubmittingResponse(true);
    try {
      await updateDoc(doc(db, 'registrations', rejectModalTask.id), {
        driverResponseStatus: 'rejected',
        status: 'driver_rejected',
        rejectionReason: finalReason,
        rejectedAt: serverTimestamp()
      });
      logAction('Driver Rejected Ticket', 'registrations', `Driver ${profile.name} rejected ticket for ${rejectModalTask.fullName}. Reason: ${finalReason}`);
      setRejectModalTask(null);
    } catch (err: any) {
      console.error('Reject ticket error:', err);
      if (isQuotaError(err)) {
        markWriteQuotaExceeded(err);
        setIsQuotaExceededInternal(true);
      } else {
        handleFirestoreError(err, OperationType.UPDATE, `registrations/${rejectModalTask.id}`);
      }
    } finally {
      setIsSubmittingResponse(false);
    }
  };

  useEffect(() => {
    const handleQuota = () => {
      setIsQuotaExceededInternal(true);
      setIsSubmittingResponse(false);
      setIsUpdatingStatus(false);
      stopHeartbeat(false);
    };
    window.addEventListener('firestore-quota-exceeded', handleQuota);
    return () => window.removeEventListener('firestore-quota-exceeded', handleQuota);
  }, []);

  // Fetch assigned tasks for today and future
  useEffect(() => {
    if (!effectiveDriverId) {
      setLoading(false);
      return;
    }

    // Optimization: Remove server-side orderBy to avoid composite index requirements which can cause "waiting" lags
    // if indexes aren't ready. We'll sort in memory.
    const q = query(
      collection(db, 'registrations'),
      where('driverId', 'in', allPossibleIds.length > 0 ? allPossibleIds : ['none'])
    );

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const data = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      })) as Registration[];

      // Check for changes to notify driver
      data.forEach(task => {
        if (task.id && lastTasksRef.current[task.id]) {
          const prev = lastTasksRef.current[task.id];
          const changedFields: string[] = [];
          if (prev.pickupPoint !== task.pickupPoint) changedFields.push('Pickup Point');
          if (prev.destination !== task.destination) changedFields.push('Destination');
          if (prev.pickupTime !== task.pickupTime) changedFields.push('Pickup Time');
          if (prev.status !== task.status) changedFields.push('Status');

          const planJustApproved =
            (task.planStatus === 'admin_approved' || task.planStatus === 'customer_approved') &&
            (prev.planStatus !== task.planStatus ||
              (prev.planDriverAcknowledged === true && task.planDriverAcknowledged === false));
          const planRevisionRequested =
            task.planStatus === 'admin_revision_requested' &&
            (prev.planStatus !== 'admin_revision_requested' || prev.planAdminNotes !== task.planAdminNotes);

          if (planJustApproved) {
            const msg = `Admin อนุมัติแผนการเดินทางแล้ว — โปรดตรวจสอบเส้นทาง จุดแวะพัก และกดรับทราบข้อมูล`;
            setNotifications(prevNotifs => [{
              id: Math.random().toString(),
              message: msg,
              taskName: task.fullName,
              time: new Date()
            }, ...prevNotifs].slice(0, 8));
          } else if (planRevisionRequested) {
            const msg = `Admin ขอให้ปรับแก้แผนการเดินทาง: ${task.planAdminNotes || 'โปรดตรวจสอบหมายเหตุ'}`;
            setNotifications(prevNotifs => [{
              id: Math.random().toString(),
              message: msg,
              taskName: task.fullName,
              time: new Date()
            }, ...prevNotifs].slice(0, 8));
          }

          if (changedFields.length > 0) {
            const msg = `Plan updated: ${changedFields.join(', ')}`;
            setNotifications(prevNotifs => [{
              id: Math.random().toString(),
              message: msg,
              taskName: task.fullName,
              time: new Date()
            }, ...prevNotifs].slice(0, 8));
          }

          if (planJustApproved || planRevisionRequested || changedFields.length > 0) {
            // Audio alert if it's not the initial load
            try {
              const audio = new Audio('https://assets.mixkit.co/active_storage/sfx/2358/2358-preview.mp3');
              audio.play().catch(() => {});
            } catch (e) {}
            try {
              if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
                new Notification(
                  planJustApproved
                    ? `Admin อนุมัติแผนเดินทาง (${task.fullName})`
                    : planRevisionRequested
                    ? `Admin ขอปรับแก้แผน (${task.fullName})`
                    : `อัปเดตงานรับส่ง (${task.fullName})`,
                  {
                    body: planJustApproved
                      ? 'โปรดตรวจสอบเส้นทางและกดรับทราบข้อมูลบน Driver Dashboard'
                      : `${task.pickupPoint} → ${task.destination}`,
                    icon: '/favicon.ico',
                  }
                );
              }
            } catch {}
          }
        }
        if (task.id) lastTasksRef.current[task.id] = task;
      });

      setTasks(data);
      setLoading(false);
    }, (err) => {
      console.error("Firestore Load Error:", err);
      if (isQuotaError(err)) {
        markWriteQuotaExceeded(err);
        setIsQuotaExceededInternal(true);
      }
      setLoading(false);
    });

    return () => unsubscribe();
  }, [effectiveDriverId, driverRecord]);

  useEffect(() => {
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
    });

    return () => unsubPoints();
  }, []);

  useEffect(() => {
    // Fetch Destinations
    const unsubDests = onSnapshot(collection(db, 'destinations'), (snapshot) => {
      setDestinations(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })) as DestinationBase[]);
    }, (err) => {
      console.error('Destinations fetch error:', err);
    });
    return () => unsubDests();
  }, []);

  useEffect(() => {
    const unsubVehicles = onSnapshot(collection(db, 'vehicles'), (snapshot) => {
      setVehicles(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })) as Vehicle[]);
    }, (err) => {
      console.error('Vehicles fetch error:', err);
    });
    return () => unsubVehicles();
  }, []);

  useEffect(() => {
    if (!auth.currentUser) return;
    const q = query(collection(db, 'driverApplications'), where('uid', '==', auth.currentUser.uid));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      if (!snapshot.empty) {
        setMyApplication({ id: snapshot.docs[0].id, ...snapshot.docs[0].data() } as DriverApplication);
      }
    }, (err) => {
      console.warn('Driver application listener warning:', err);
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (!auth.currentUser?.email && !profile.name) return;
    
    const email = auth.currentUser?.email?.toLowerCase();
    const name = profile.name;
    
    const queries = [];
    if (email) queries.push(query(collection(db, 'drivers'), where('email', '==', email)));
    if (name) queries.push(query(collection(db, 'drivers'), where('name', '==', name)));
    
    // Listen to both email and name matches
    const unsubscribes = queries.map(q => onSnapshot(q, (snapshot) => {
      if (!snapshot.empty) {
        // Just take the first one that matches any query for the record, 
        // but we'll collect all IDs in allPossibleIds logic if we wanted to be even more robust.
        // For now, setting driverRecord to the most relevant one found.
        setDriverRecord({ id: snapshot.docs[0].id, ...snapshot.docs[0].data() } as Driver);
      }
    }, (err) => {
      handleFirestoreError(err, OperationType.LIST, 'drivers');
    }));
    
    return () => unsubscribes.forEach(unsub => unsub());
  }, [profile.name]);

  useEffect(() => {
    if (!isSuperAdmin) return;
    
    const unsubDrivers = onSnapshot(collection(db, 'drivers'), (snapshot) => {
      setAllDrivers(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })) as Driver[]);
    }, (err) => {
      handleFirestoreError(err, OperationType.LIST, 'drivers');
    });
    
    const unsubApps = onSnapshot(collection(db, 'driverApplications'), (snapshot) => {
      setAllApplications(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })) as DriverApplication[]);
    }, (err) => {
      handleFirestoreError(err, OperationType.LIST, 'driverApplications');
    });
    
    return () => {
      unsubDrivers();
      unsubApps();
    };
  }, [isSuperAdmin]);

  // Subscribe to Driver Availability schedule slots
  useEffect(() => {
    const uid = auth.currentUser?.uid;
    const email = auth.currentUser?.email?.toLowerCase().trim();
    if (!uid && !email) return;

    if (isSuperAdmin) {
      const unsubAll = onSnapshot(
        collection(db, 'driverAvailability'),
        (snapshot) => {
          setAvailabilitySlots(
            snapshot.docs.map((d) => ({ id: d.id, ...d.data() })) as DriverAvailabilitySlot[]
          );
        },
        (err) => {
          console.warn('Driver availability listener warning:', err);
        }
      );
      return () => unsubAll();
    }

    const byUidMap: Record<string, DriverAvailabilitySlot> = {};
    const byEmailMap: Record<string, DriverAvailabilitySlot> = {};
    const syncMerged = () => {
      const merged = new Map<string, DriverAvailabilitySlot>();
      Object.values(byUidMap).forEach((s) => s.id && merged.set(s.id, s));
      Object.values(byEmailMap).forEach((s) => s.id && merged.set(s.id, s));
      setAvailabilitySlots(Array.from(merged.values()));
    };

    const unsubs: (() => void)[] = [];
    if (uid) {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'driverAvailability'), where('driverUid', '==', uid)),
          (snapshot) => {
            Object.keys(byUidMap).forEach((k) => delete byUidMap[k]);
            snapshot.docs.forEach((d) => {
              byUidMap[d.id] = { id: d.id, ...d.data() } as DriverAvailabilitySlot;
            });
            syncMerged();
          },
          (err) => {
            console.warn('Driver availability uid listener warning:', err);
          }
        )
      );
    }

    if (email) {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'driverAvailability'), where('driverEmail', '==', email)),
          (snapshot) => {
            Object.keys(byEmailMap).forEach((k) => delete byEmailMap[k]);
            snapshot.docs.forEach((d) => {
              byEmailMap[d.id] = { id: d.id, ...d.data() } as DriverAvailabilitySlot;
            });
            syncMerged();
          },
          (err) => {
            console.warn('Driver availability email listener warning:', err);
          }
        )
      );
    }

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [isSuperAdmin, profile.uid, profile.email]);

  // Heartbeat logic: broadcast every 3 minutes (180,000 ms) during active trips or en_route assignments
  useEffect(() => {
    if (isActivelyTracking) {
      wasTripActiveRef.current = true;
      startHeartbeat();
    } else if (wasTripActiveRef.current) {
      stopHeartbeat(true);
      wasTripActiveRef.current = false;
    }
    return () => {
      stopHeartbeat(wasTripActiveRef.current);
      wasTripActiveRef.current = false;
    };
  }, [isActivelyTracking]);

  const startHeartbeat = () => {
    if (heartbeatInterval.current) {
      clearInterval(heartbeatInterval.current);
      heartbeatInterval.current = null;
    }
    if (isQuotaExceeded || isWriteQuotaExceeded()) return;
    updateLocation();
    // 3 minutes (180,000 ms) for active/en_route tracking, 30 minutes when idle
    const interval = isActivelyTracking ? 180000 : 1800000;
    heartbeatInterval.current = setInterval(updateLocation, interval);
  };

  const stopHeartbeat = (shouldMarkOffline = false) => {
    if (heartbeatInterval.current) {
      clearInterval(heartbeatInterval.current);
      heartbeatInterval.current = null;
    }
    const locationDocId = !selectedViewDriverId ? (auth.currentUser?.uid || effectiveDriverId) : null;
    // Only update status to offline when an active trip was actually started and is stopping
    if (shouldMarkOffline && locationDocId && !isQuotaExceeded && !isWriteQuotaExceeded()) {
      setDoc(doc(db, 'driverLocations', locationDocId), {
        status: 'offline',
        lastUpdate: serverTimestamp()
      }, { merge: true }).catch((err) => {
        if (isQuotaError(err)) {
          markWriteQuotaExceeded(err);
          setIsQuotaExceededInternal(true);
        } else {
          console.warn("Driver offline status update warning:", err);
        }
      });
    }
  };

  const updateLocation = () => {
    if (!navigator.geolocation || isQuotaExceeded || isWriteQuotaExceeded()) return;

    const tryGetPosition = (highAccuracy: boolean) => {
      navigator.geolocation.getCurrentPosition(
        async (position) => {
          const { latitude, longitude } = position.coords;
          setCurrentLocation([latitude, longitude]);

          const locationDocId = !selectedViewDriverId ? (auth.currentUser?.uid || effectiveDriverId) : null;
          if (locationDocId && !isQuotaExceeded && !isWriteQuotaExceeded()) {
            try {
              await setDoc(doc(db, 'driverLocations', locationDocId), {
                driverId: locationDocId,
                driverRecordId: driverRecord?.id || null,
                driverEmail: auth.currentUser?.email?.toLowerCase() || profile.email?.toLowerCase() || '',
                driverName: driverRecord?.name || profile.name || profile.email.split('@')[0],
                lat: latitude,
                lng: longitude,
                lastUpdate: serverTimestamp(),
                status: isActivelyTracking ? 'on_trip' : 'online'
              }, { merge: true });
              setLastLocationBroadcastAt(new Date());
            } catch (err) {
              if (isQuotaError(err)) {
                markWriteQuotaExceeded(err);
                setIsQuotaExceededInternal(true);
                stopHeartbeat(false);
              }
              console.warn("Driver location firestore update warning:", err);
            }
          }
        },
        (err) => {
          if (highAccuracy) {
            // Fallback to low accuracy on desktop/browser environment
            tryGetPosition(false);
          } else {
            console.warn("Driver geolocation warning (code " + err.code + "):", err.message || "unavailable");
          }
        },
        { 
          enableHighAccuracy: highAccuracy,
          timeout: highAccuracy ? 8000 : 15000,
          maximumAge: 30000
        }
      );
    };

    tryGetPosition(true);
  };

  const handleStartTrip = () => {
    if (isQuotaExceeded || isWriteQuotaExceeded()) return;
    setIsTripActive(true);
    logAction('Start Trip', 'fleet', `Driver ${profile.name} started a trip for ${todayTasks.length} passengers`);
    // Update all today's assigned tasks to 'en_route'
    todayTasks.forEach(task => {
      if (task.id) {
        updateDoc(doc(db, 'registrations', task.id), { status: 'en_route' })
          .catch(err => {
            if (isQuotaError(err)) {
              markWriteQuotaExceeded(err);
              setIsQuotaExceededInternal(true);
            } else {
              console.warn('Start trip task update warning:', err);
            }
          });
      }
    });
  };

  const handleEndTrip = () => {
    if (isQuotaExceeded || isWriteQuotaExceeded()) return;
    setIsTripActive(false);
    logAction('End Trip', 'fleet', `Driver ${profile.name} ended their active trip`);
    // Optionally update tasks to 'completed' if they were en_route
    const activeTasks = tasks.filter(t => t.status === 'en_route');
    activeTasks.forEach(task => {
      if (task.id) {
        updateDoc(doc(db, 'registrations', task.id), { 
          status: 'completed',
          completedAt: serverTimestamp()
        }).catch(err => {
          if (isQuotaError(err)) {
            markWriteQuotaExceeded(err);
            setIsQuotaExceededInternal(true);
          } else {
            console.warn('End trip task update warning:', err);
          }
        });
      }
    });
  };

  const handlePickup = async (taskId: string) => {
    if (isQuotaExceeded || isWriteQuotaExceeded()) return;
    try {
      await updateDoc(doc(db, 'registrations', taskId), {
        status: 'en_route',
        pickedUpAt: serverTimestamp()
      });
    } catch (err) {
      if (isQuotaError(err)) {
        markWriteQuotaExceeded(err);
        setIsQuotaExceededInternal(true);
      } else {
        handleFirestoreError(err, OperationType.UPDATE, `registrations/${taskId}`);
      }
    }
  };

  const handleCompleteTask = async (taskId: string) => {
    if (isQuotaExceeded || isWriteQuotaExceeded()) return;
    try {
      await updateDoc(doc(db, 'registrations', taskId), {
        status: 'completed',
        completedAt: serverTimestamp()
      });
    } catch (err) {
      if (isQuotaError(err)) {
        markWriteQuotaExceeded(err);
        setIsQuotaExceededInternal(true);
      } else {
        handleFirestoreError(err, OperationType.UPDATE, `registrations/${taskId}`);
      }
    }
  };

  const handleAcknowledgeApprovedPlan = async (task: Registration) => {
    if (!task.id || isQuotaExceeded || isWriteQuotaExceeded()) return;
    setAcknowledgingPlanTaskId(task.id);
    try {
      const driverActor =
        profile.name ||
        driverRecord?.name ||
        auth.currentUser?.displayName ||
        auth.currentUser?.email ||
        'Driver';
      await updateDoc(doc(db, 'registrations', task.id), {
        planDriverAcknowledged: true,
        planDriverAcknowledgedAt: serverTimestamp(),
        planDriverAcknowledgedBy: driverActor.slice(0, 120),
        updatedAt: serverTimestamp(),
      });
      logAction(
        'Driver Acknowledged Trip Plan',
        `registrations/${task.id}`,
        `Driver ${driverActor} acknowledged admin-approved trip plan for ${task.fullName}`
      );
    } catch (err) {
      if (isQuotaError(err)) {
        markWriteQuotaExceeded(err);
        setIsQuotaExceededInternal(true);
      } else {
        handleFirestoreError(err, OperationType.UPDATE, `registrations/${task.id}`);
      }
    } finally {
      setAcknowledgingPlanTaskId(null);
    }
  };

  // Use useMemo for heavy filtering and sorting to prevent lagging UI
  const { todayTasks, tomorrowTasks, futureTasks, upcomingTasks } = React.useMemo(() => {
    // 1. Sort all tasks by date in memory
    const sorted = [...tasks].sort((a, b) => {
      const dateA = a.travelDate || '';
      const dateB = b.travelDate || '';
      if (dateA !== dateB) return dateA.localeCompare(dateB);
      return (a.pickupTime || '').localeCompare(b.pickupTime || '');
    });

    const now = new Date();
    const endOfTomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 23, 59, 59, 999);

    // 2. Filter into categories
    const today = sorted.filter(t => {
      try { return isToday(parseISO(t.travelDate)); } catch { return false; }
    });
    const tomorrow = sorted.filter(t => {
      try { return isTomorrow(parseISO(t.travelDate)); } catch { return false; }
    });
    const future = sorted.filter(t => {
      if (!t.travelDate) return false;
      try {
        const d = parseISO(t.travelDate);
        return isValid(d) && d.getTime() > endOfTomorrow.getTime();
      } catch {
        return false;
      }
    });

    return { 
      todayTasks: today, 
      tomorrowTasks: tomorrow, 
      futureTasks: future,
      upcomingTasks: future 
    };
  }, [tasks]);

  const activeScheduleDriver: Driver = React.useMemo(() => {
    if (selectedViewDriverId) {
      const matched = allDrivers.find((d) => d.id === selectedViewDriverId);
      if (matched) return matched;
    }
    if (driverRecord) {
      return {
        ...driverRecord,
        email: driverRecord.email || auth.currentUser?.email?.toLowerCase() || profile.email?.toLowerCase(),
      };
    }
    return {
      id: effectiveDriverId || auth.currentUser?.uid || profile.uid || profile.email,
      name: profile.name || auth.currentUser?.displayName || profile.email.split('@')[0],
      email: auth.currentUser?.email?.toLowerCase() || profile.email?.toLowerCase(),
      phone: profile.phoneNumber || '',
      status: 'active',
    };
  }, [selectedViewDriverId, allDrivers, driverRecord, effectiveDriverId, profile]);

  const activeScheduleMatchedUid = React.useMemo(() => {
    if (!selectedViewDriverId) {
      return auth.currentUser?.uid || profile.uid || null;
    }
    return activeScheduleDriver.id && !activeScheduleDriver.id.includes('@')
      ? activeScheduleDriver.id
      : null;
  }, [selectedViewDriverId, activeScheduleDriver, profile.uid]);

  const unsetNext7DaysCount = React.useMemo(() => {
    const todayKey = toLocalDateKey(new Date());
    let missing = 0;
    for (let i = 0; i < 7; i++) {
      const dKey = addDaysToDateKey(todayKey, i);
      const slot = getDriverAvailabilityForDate(
        activeScheduleDriver,
        dKey,
        availabilitySlots,
        activeScheduleMatchedUid
      );
      if (!slot) missing += 1;
    }
    return missing;
  }, [activeScheduleDriver, availabilitySlots, activeScheduleMatchedUid]);

  const handleSaveAvailability = async (params: {
    driver: Driver;
    matchedUid?: string | null;
    date: string;
    status: DriverAvailabilityStatus;
    note?: string | null;
  }) => {
    if (isQuotaExceeded || isWriteQuotaExceeded()) return;
    const targetEmail =
      (params.driver.email || (!selectedViewDriverId ? auth.currentUser?.email : '') || '')
        .trim()
        .toLowerCase() || null;
    const targetUid = params.matchedUid || activeScheduleMatchedUid || null;
    const existing = getDriverAvailabilityForDate(params.driver, params.date, availabilitySlots, targetUid);
    const driverKey = params.driver.id || targetUid || targetEmail || 'driver';
    const slotId = existing?.id || buildDriverAvailabilitySlotId(driverKey, params.date);
    const updatedByRole = isSuperAdmin && selectedViewDriverId ? 'admin' : 'driver';
    const actorName = profile.name || auth.currentUser?.displayName || profile.email || params.driver.name;

    try {
      await setDoc(
        doc(db, 'driverAvailability', slotId),
        {
          driverId: driverKey,
          driverUid: targetUid,
          driverEmail: targetEmail,
          driverName: params.driver.name || actorName,
          date: params.date,
          status: params.status,
          note: params.note ? params.note.trim().slice(0, 200) : null,
          updatedBy: actorName.slice(0, 120),
          updatedByRole,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
      logAction(
        'Driver Availability Updated',
        `driverAvailability/${slotId}`,
        `${params.driver.name} marked ${params.date} as ${params.status}`
      );
    } catch (err: any) {
      if (isQuotaError(err)) {
        markWriteQuotaExceeded(err);
        setIsQuotaExceededInternal(true);
      } else {
        handleFirestoreError(err, OperationType.WRITE, `driverAvailability/${slotId}`);
      }
    }
  };

  const handleBulkSaveAvailability = async (params: {
    driver: Driver;
    matchedUid?: string | null;
    dates: string[];
    status: DriverAvailabilityStatus;
    note?: string | null;
  }) => {
    if (isQuotaExceeded || isWriteQuotaExceeded() || params.dates.length === 0) return;
    const targetEmail =
      (params.driver.email || (!selectedViewDriverId ? auth.currentUser?.email : '') || '')
        .trim()
        .toLowerCase() || null;
    const targetUid = params.matchedUid || activeScheduleMatchedUid || null;
    const driverKey = params.driver.id || targetUid || targetEmail || 'driver';
    const updatedByRole = isSuperAdmin && selectedViewDriverId ? 'admin' : 'driver';
    const actorName = profile.name || auth.currentUser?.displayName || profile.email || params.driver.name;

    try {
      const batch = writeBatch(db);
      params.dates.forEach((dateKey) => {
        const existing = getDriverAvailabilityForDate(params.driver, dateKey, availabilitySlots, targetUid);
        const slotId = existing?.id || buildDriverAvailabilitySlotId(driverKey, dateKey);
        batch.set(
          doc(db, 'driverAvailability', slotId),
          {
            driverId: driverKey,
            driverUid: targetUid,
            driverEmail: targetEmail,
            driverName: params.driver.name || actorName,
            date: dateKey,
            status: params.status,
            note: params.note ? params.note.trim().slice(0, 200) : null,
            updatedBy: actorName.slice(0, 120),
            updatedByRole,
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
      });
      await batch.commit();
      logAction(
        'Driver Bulk Availability Updated',
        'driverAvailability',
        `${params.driver.name} updated ${params.dates.length} dates as ${params.status}`
      );
    } catch (err: any) {
      if (isQuotaError(err)) {
        markWriteQuotaExceeded(err);
        setIsQuotaExceededInternal(true);
      } else {
        handleFirestoreError(err, OperationType.WRITE, 'driverAvailability');
      }
    }
  };

  const handleClearAvailability = async (slot: DriverAvailabilitySlot) => {
    if (!slot.id || isQuotaExceeded || isWriteQuotaExceeded()) return;
    try {
      await deleteDoc(doc(db, 'driverAvailability', slot.id));
      logAction('Driver Availability Cleared', `driverAvailability/${slot.id}`, `Cleared ${slot.date}`);
    } catch (err: any) {
      if (isQuotaError(err)) {
        markWriteQuotaExceeded(err);
        setIsQuotaExceededInternal(true);
      } else {
        handleFirestoreError(err, OperationType.DELETE, `driverAvailability/${slot.id}`);
      }
    }
  };

  // Automatically calculate Google Maps ETA for active or awaiting-response today's tasks whenever driver GPS or routes library updates
  useEffect(() => {
    if (!currentLocation) return;
    const activeToday = todayTasks.filter(
      (t) =>
        t.id &&
        t.status !== 'completed' &&
        t.status !== 'driver_rejected' &&
        t.status !== 'cancelled' &&
        t.status !== 'rejected' &&
        !t.pickedUpAt
    );
    activeToday.forEach((task) => {
      void computeTaskGoogleEta(task);
    });
  }, [todayTasks, currentLocation, routesLib, pickupPoints, computeTaskGoogleEta]);

  const handleRefresh = () => {
    setLoading(true);
    // onSnapshot will handle the update, we just force a loading state briefly
    setTimeout(() => setLoading(false), 800);
  };

  const handleToggleStatus = async () => {
    if (!driverRecord) return;
    if (driverRecord.status === 'active') {
      setShowStatusModal(true);
    } else {
      await updateStatus('active', null);
    }
  };

  const updateStatus = async (status: 'active' | 'inactive', reason: string | null) => {
    if (isQuotaExceeded || !driverRecord?.id) return;
    setIsUpdatingStatus(true);
    try {
      await updateDoc(doc(db, 'drivers', driverRecord.id), {
        status,
        deactivationReason: reason,
        updatedAt: serverTimestamp()
      });
      logAction(status === 'active' ? 'Duty Start' : 'Duty Stop', 'drivers', `Driver ${profile.name} status: ${status}. Reason: ${reason || 'None'}`);
      setShowStatusModal(false);
      setStatusReason('');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, 'drivers');
    } finally {
      setIsUpdatingStatus(false);
    }
  };

  const handleToggleDriverDestination = async (driverId: string, destName: string) => {
    if (isQuotaExceeded) return;
    try {
      const driver = allDrivers.find(d => d.id === driverId);
      if (!driver) return;

      const currentDestinations = driver.assignedDestinations || [];
      let newDestinations: string[];
      
      if (currentDestinations.includes(destName)) {
        newDestinations = currentDestinations.filter(d => d !== destName);
      } else {
        newDestinations = [...currentDestinations, destName];
      }

      await updateDoc(doc(db, 'drivers', driverId), { 
        assignedDestinations: newDestinations,
        assignedDestination: newDestinations[0] || '' // Fallback
      });
      
      if (driver.email) {
        const profileRef = doc(db, 'userProfiles', driver.id!);
        await updateDoc(profileRef, { 
          assignedDestinations: newDestinations,
          assignedDestination: newDestinations[0] || ''
        }).catch(() => {});
      }

      // Auto-assign existing pending tickets if we added a destination
      if (newDestinations.includes(destName)) {
        const { getDocs, query, collection, where, updateDoc: firestoreUpdateDoc } = await import('firebase/firestore');
        const q = query(
          collection(db, 'registrations'), 
          where('destination', '==', destName),
          where('status', '==', 'pending')
        );
        const snapshot = await getDocs(q);
        const vehicle = vehicles.find(v => v.id === driver?.assignedVehicleId);
        const vehicleStr = vehicle ? `${vehicle.type} (${vehicle.plateNumber})` : 'Pending Assignment';

        for (const regDoc of snapshot.docs) {
          await firestoreUpdateDoc(regDoc.ref, {
            driverId: driverId,
            driverName: driver?.name || '',
            driverPhone: driver?.phone || '',
            vehicleAssigned: vehicleStr,
            updatedAt: serverTimestamp()
          });
        }
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `drivers/${driverId}`);
    }
  };

  const handleSetDriverDestination = async (driverId: string, destName: string) => {
    if (isQuotaExceeded) return;
    try {
      await updateDoc(doc(db, 'drivers', driverId), { assignedDestination: destName });
      
      const driver = allDrivers.find(d => d.id === driverId);
      if (driver?.email) {
        await updateDoc(doc(db, 'userProfiles', driverId), { assignedDestination: destName }).catch(() => {});
      }

      // Auto-assign existing pending tickets for this destination to this driver
      // Actually, only if they don't have a driver yet
      const { getDocs, query, collection, where, updateDoc: firestoreUpdateDoc } = await import('firebase/firestore');
      const q = query(
        collection(db, 'registrations'), 
        where('destination', '==', destName),
        where('status', '==', 'pending')
      );
      const snapshot = await getDocs(q);
      const vehicle = vehicles.find(v => v.id === driver?.assignedVehicleId);
      const vehicleStr = vehicle ? `${vehicle.type} (${vehicle.plateNumber})` : 'Pending Assignment';

      for (const regDoc of snapshot.docs) {
        const regData = regDoc.data() as Registration;
        if (!regData.driverName) {
          await firestoreUpdateDoc(regDoc.ref, {
            driverId: driverId,
            driverName: driver?.name || '',
            driverPhone: driver?.phone || '',
            vehicleAssigned: vehicleStr,
            updatedAt: serverTimestamp()
          });
        }
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `drivers/${driverId}`);
    }
  };

  const handleSetDriverVehicle = async (driverId: string, vehicleId: string) => {
    if (isQuotaExceeded) return;
    try {
      await updateDoc(doc(db, 'drivers', driverId), { assignedVehicleId: vehicleId });
      await updateDoc(doc(db, 'userProfiles', driverId), { assignedVehicleId: vehicleId }).catch(() => {});

      // Cascade update to all tickets assigned to this driver
      const vehicle = vehicles.find(v => v.id === vehicleId);
      if (!vehicle) return;

      const vehicleStr = `${vehicle.type} (${vehicle.plateNumber})`;
      
      const { getDocs, query, collection, where, updateDoc: firestoreUpdateDoc } = await import('firebase/firestore');
      const q = query(
        collection(db, 'registrations'), 
        where('driverId', '==', driverId)
      );
      const snapshot = await getDocs(q);
      
      const activeStatuses = ['pending', 'verified', 'acknowledged', 'assigned'];
      
      for (const regDoc of snapshot.docs) {
        const regData = regDoc.data() as Registration;
        if (activeStatuses.includes(regData.status)) {
          await firestoreUpdateDoc(regDoc.ref, {
            vehicleAssigned: vehicleStr,
            updatedAt: serverTimestamp()
          });
        }
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `drivers/${driverId}`);
    }
  };


  const handleAdminUpdateTask = async (taskId: string) => {
    if (isQuotaExceeded || !editingTaskId) return;
    
    // Filter out undefined values to prevent Firestore error
    const dataToUpdate = Object.fromEntries(
      Object.entries(editValues).filter(([_, value]) => value !== undefined)
    );

    try {
      await updateDoc(doc(db, 'registrations', taskId), {
        ...dataToUpdate,
        updatedAt: serverTimestamp()
      });
      setEditingTaskId(null);
      setEditValues({});
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `registrations/${taskId}`);
    }
  };

  const startEdit = (task: Registration) => {
    setEditingTaskId(task.id || null);
    setEditValues({
      pickupPoint: task.pickupPoint,
      destination: task.destination,
      pickupTime: task.pickupTime
    });
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center p-20">
        <Loader2 className="w-12 h-12 text-blue-600 animate-spin mb-4" />
        <p className="text-slate-500 font-medium">Loading Driver Dashboard...</p>
      </div>
    );
  }

  return (
    <div className="w-full max-w-[1440px] space-y-6 pb-24">
      {/* Header Card */}
      <div className="bg-white p-4 sm:p-8 rounded-2xl sm:rounded-[2rem] shadow-sm border border-slate-100 flex flex-col md:flex-row md:items-center justify-between gap-4 sm:gap-6">
        <div className="flex items-center gap-3.5 sm:gap-6 min-w-0">
          <div className="w-14 h-14 sm:w-20 sm:h-20 bg-blue-100 rounded-2xl sm:rounded-3xl flex items-center justify-center text-blue-600 shadow-inner shrink-0">
            <Navigation className={cn("w-7 h-7 sm:w-10 sm:h-10", isTripActive && "animate-pulse")} />
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="text-xl sm:text-3xl font-black text-slate-900 tracking-tight truncate">Driver Dashboard</h2>
            <div className="flex flex-wrap items-center gap-2 sm:gap-4 mt-1">
              <p className="text-slate-500 font-bold flex items-center gap-2 text-xs sm:text-sm">
                <span className={cn("w-2.5 h-2.5 rounded-full shrink-0", isTripActive ? "bg-green-500 animate-ping" : "bg-slate-300")} />
                {isTripActive ? "Trip in Progress" : "Ready for Duty"}
              </p>
              {driverRecord && (
                <div className="flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-3 py-0.5 sm:py-1 bg-slate-50 rounded-full border border-slate-100">
                  <span className={cn(
                    "w-2 h-2 rounded-full",
                    driverRecord.status === 'active' ? "bg-emerald-500" : "bg-red-500"
                  )} />
                  <span className="text-[10px] sm:text-xs font-black uppercase tracking-widest text-slate-400">
                    {driverRecord.status === 'active' ? 'Active' : 'Inactive'}
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>
        
        <div className="flex flex-wrap gap-2 items-center w-full md:w-auto">
          {/* Notification Bell */}
          <div className="relative sm:mr-2 shrink-0">
            <button
              onClick={() => setShowNotifications(!showNotifications)}
              className={cn(
                "p-3 sm:p-4 rounded-2xl transition-all border border-slate-100 relative",
                notifications.length > 0 ? "bg-amber-50 text-amber-600 border-amber-100" : "bg-slate-50 text-slate-400"
              )}
            >
              <Bell className={cn("w-5 h-5", notifications.length > 0 && "animate-bounce")} />
              {notifications.length > 0 && (
                <span className="absolute top-1.5 right-1.5 sm:top-2 sm:right-2 w-4 h-4 bg-red-500 text-white text-[10px] font-black rounded-full flex items-center justify-center border-2 border-white">
                  {notifications.length}
                </span>
              )}
            </button>

            <AnimatePresence>
              {showNotifications && (
                <motion.div
                  initial={{ opacity: 0, y: 10, scale: 0.95 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 10, scale: 0.95 }}
                  className="fixed inset-x-3 top-[4.5rem] sm:absolute sm:inset-x-auto sm:right-0 sm:top-auto sm:mt-2 w-auto sm:w-80 bg-white rounded-2xl shadow-2xl border border-slate-200 z-[9990] overflow-hidden flex flex-col max-h-[calc(100dvh-7rem)] sm:max-h-96"
                >
                  <div className="p-3.5 sm:p-4 bg-slate-50 border-b border-slate-100 flex justify-between items-center gap-2 shrink-0">
                    <span className="text-xs sm:text-sm font-black uppercase tracking-widest text-slate-500 truncate">Notifications</span>
                    <button onClick={() => setNotifications([])} className="text-xs font-bold text-blue-600 hover:underline shrink-0 whitespace-nowrap">Clear all</button>
                  </div>
                  <div className="max-h-[60vh] sm:max-h-80 overflow-y-auto">
                    {notifications.length === 0 ? (
                      <div className="p-8 text-center text-slate-400 text-sm italic">No new alerts</div>
                    ) : (
                      notifications.map(n => (
                        <div key={n.id} className="p-4 sm:p-5 border-b border-slate-50 hover:bg-slate-50 transition-colors min-w-0">
                          <p className="text-xs font-black text-blue-600 uppercase mb-1 break-words">{n.taskName}</p>
                          <p className="text-sm sm:text-base text-slate-700 font-medium leading-snug break-words">{n.message}</p>
                          <p className="text-xs sm:text-sm text-slate-400 mt-1.5">{format(n.time, 'HH:mm:ss')}</p>
                        </div>
                      ))
                    )}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {driverRecord && (
            <button
              onClick={handleToggleStatus}
              disabled={isUpdatingStatus}
              className={cn(
                "flex items-center justify-center gap-2 px-4 sm:px-6 py-3 sm:py-4 rounded-2xl font-black text-xs uppercase tracking-widest transition-all shadow-lg whitespace-nowrap",
                driverRecord.status === 'active' 
                  ? "bg-emerald-50 text-emerald-600 border border-emerald-100 hover:bg-red-50 hover:text-red-600 hover:border-red-100 shadow-emerald-50" 
                  : "bg-red-50 text-red-600 border border-red-100 hover:bg-emerald-600 hover:text-white hover:border-emerald-600 shadow-red-50"
              )}
            >
              {isUpdatingStatus ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <>
                  <Power className="w-4 h-4" />
                  {driverRecord.status === 'active' ? 'Stop Duty' : 'Start Duty'}
                </>
              )}
            </button>
          )}

          <button
            onClick={handleRefresh}
            className="p-3 sm:p-4 bg-slate-50 text-slate-400 rounded-2xl hover:bg-slate-100 transition-all border border-slate-100 shrink-0"
            title="Refresh Data"
          >
            <Clock className="w-5 h-5" />
          </button>
          {!isTripActive ? (
            <button
              onClick={handleStartTrip}
              className="flex-1 md:flex-none flex items-center justify-center gap-2 px-5 sm:px-8 py-3 sm:py-4 bg-green-600 text-white rounded-2xl font-bold shadow-lg shadow-green-100 hover:bg-green-700 transition-all whitespace-nowrap"
            >
              <Play className="w-5 h-5" /> Start Trip
            </button>
          ) : (
            <button
              onClick={handleEndTrip}
              className="flex-1 md:flex-none flex items-center justify-center gap-2 px-5 sm:px-8 py-3 sm:py-4 bg-red-600 text-white rounded-2xl font-bold shadow-lg shadow-red-100 hover:bg-red-700 transition-all whitespace-nowrap"
            >
              <Square className="w-5 h-5" /> End Trip
            </button>
          )}
        </div>
      </div>

      {/* Admin Driver Selector */}
      {isSuperAdmin && (
        <div className="bg-amber-50 p-4 rounded-3xl border border-amber-100 flex flex-col md:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-amber-200 rounded-xl flex items-center justify-center text-amber-700">
              <Users className="w-5 h-5" />
            </div>
            <div>
              <p className="text-[10px] font-black text-amber-700 uppercase tracking-widest">Admin Control</p>
              <h4 className="text-sm font-bold text-amber-900">View as Driver</h4>
            </div>
          </div>
          
          <select
            value={selectedViewDriverId || ''}
            onChange={(e) => setSelectedViewDriverId(e.target.value || null)}
            className="flex-1 max-w-xs bg-white border border-amber-200 rounded-xl px-4 py-2 text-sm font-bold text-slate-700 outline-none focus:ring-2 focus:ring-amber-500"
          >
            <option value="">My Own Dashboard</option>
            {allDrivers.map(d => (
              <option key={d.id} value={d.id}>{d.name} ({d.email || d.phone})</option>
            ))}
          </select>
        </div>
      )}

      {/* Global Alert Banner: Admin-Approved Trip Plans Awaiting Driver Acknowledgment */}
      {(() => {
        const pendingAckPlans = tasks.filter(
          (t) =>
            t.status !== 'completed' &&
            t.status !== 'cancelled' &&
            t.status !== 'rejected' &&
            t.status !== 'driver_rejected' &&
            (t.planStatus === 'admin_approved' || t.planStatus === 'customer_approved') &&
            !t.planDriverAcknowledged
        );
        if (pendingAckPlans.length === 0) return null;
        return (
          <div className="p-4 sm:p-5 rounded-3xl bg-gradient-to-r from-emerald-600 via-teal-600 to-emerald-700 text-white shadow-lg border border-emerald-400/50 space-y-3">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-white/20 flex items-center justify-center shrink-0">
                  <ShieldCheck className="w-5 h-5 text-white" />
                </div>
                <div>
                  <h4 className="font-black text-sm sm:text-base">
                    Admin อนุมัติแผนการเดินทางแล้ว ({pendingAckPlans.length} งานรอคุณกดรับทราบข้อมูล)
                  </h4>
                  <p className="text-xs text-emerald-100 font-medium">
                    โปรดตรวจสอบเส้นทาง ช่วงเวลา และจุดแวะพัก แล้วกดรับทราบเพื่อให้แอดมินทราบว่าคุณพร้อมออกเดินทาง
                  </p>
                </div>
              </div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {pendingAckPlans.map((planTask) => (
                <div
                  key={planTask.id}
                  className="p-3 rounded-2xl bg-white/15 backdrop-blur-sm border border-white/25 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                >
                  <div className="min-w-0 space-y-0.5 text-xs">
                    <p className="font-black truncate">
                      {planTask.fullName} • {planTask.travelDate?.replace('T', ' ')}
                    </p>
                    <p className="text-[11px] text-emerald-100 truncate">
                      {planTask.planRecommendedRoute || `${planTask.pickupPoint} → ${planTask.destination}`}
                    </p>
                    {planTask.planAdminNotes && (
                      <p className="text-[11px] text-amber-100 font-bold truncate">
                        หมายเหตุ Admin: {planTask.planAdminNotes}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setTripPlanModalTask(planTask)}
                      className="px-3 py-1.5 rounded-xl bg-white/20 hover:bg-white/30 text-white text-[11px] font-black transition-colors"
                    >
                      ดูแผน
                    </button>
                    <button
                      type="button"
                      onClick={() => handleAcknowledgeApprovedPlan(planTask)}
                      disabled={acknowledgingPlanTaskId === planTask.id}
                      className="px-3 py-1.5 rounded-xl bg-white text-emerald-700 hover:bg-emerald-50 text-[11px] font-black flex items-center gap-1 shadow-sm transition-colors disabled:opacity-60"
                    >
                      {acknowledgingPlanTaskId === planTask.id ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <CheckCircle className="w-3 h-3" />
                      )}
                      รับทราบแผนนี้
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        );
      })()}

      {/* Tabs */}
      <div className="flex bg-white p-1.5 rounded-2xl shadow-sm border border-slate-100 overflow-x-auto thin-scrollbar">
        {[
          { id: 'tasks', label: 'Today', icon: List, count: todayTasks.length },
          { id: 'tomorrow', label: 'Tomorrow', icon: Calendar, count: tomorrowTasks.length },
          { id: 'future', label: 'Future Tasks', icon: CalendarClock, count: futureTasks.length },
          { id: 'calendar', label: 'ตารางว่างรับงาน ATC', icon: CalendarDays, count: unsetNext7DaysCount > 0 ? unsetNext7DaysCount : undefined },
          { id: 'map', label: 'Live Map', icon: MapIcon },
          { id: 'profile', label: 'My Profile', icon: User },
          ...(isSuperAdmin ? [{ id: 'fleet', label: 'Fleet Management', icon: Users }] : []),
        ].map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id as any)}
            className={cn(
              "flex-1 flex items-center justify-center gap-2 px-5 py-3.5 rounded-xl text-sm sm:text-base font-black transition-all whitespace-nowrap shrink-0",
              activeTab === tab.id 
                ? "bg-blue-600 text-white shadow-xl shadow-blue-100 z-10" 
                : "text-slate-500 hover:text-slate-700 hover:bg-slate-50"
            )}
          >
            <tab.icon className="w-4 h-4 sm:w-5 sm:h-5 shrink-0" />
            <span>{tab.label}</span>
            {tab.count !== undefined && tab.count > 0 && (
              <span className={cn(
                "px-2 py-0.5 rounded-full text-xs font-black tabular-nums",
                activeTab === tab.id ? "bg-white text-blue-600" : tab.id === 'calendar' ? "bg-amber-50 text-amber-700" : "bg-blue-50 text-blue-600"
              )}>
                {tab.count}
              </span>
            )}
          </button>
        ))}
      </div>

      <AnimatePresence mode="wait">
        {activeTab === 'tasks' && (
          <motion.div
            key="tasks"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            className="space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 px-2">
              <h3 className="text-lg font-bold text-slate-800">Assignments for Today</h3>
              {unsetNext7DaysCount > 0 && (
                <div className="flex items-center gap-3 px-3.5 py-2 rounded-xl bg-amber-50 border border-amber-200 text-xs">
                  <CalendarDays className="w-4 h-4 text-amber-700 shrink-0" />
                  <span className="font-bold text-amber-900">
                    มี <span className="tabular-nums">{unsetNext7DaysCount}</span> วันใน 7 วันข้างหน้าที่ยังไม่ได้ระบุสถานะว่างรับงาน ATC
                  </span>
                  <button
                    type="button"
                    onClick={() => setActiveTab('calendar')}
                    className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold whitespace-nowrap transition-colors"
                  >
                    อัปเดตวันว่างรับงาน
                  </button>
                </div>
              )}
            </div>
            
            {(driverRecord?.assignedDestinations?.length ? driverRecord.assignedDestinations : (driverRecord?.assignedDestination ? [driverRecord.assignedDestination] : [])).map((destName, idx) => {
              const destObj = destinations.find(d => d.name === destName);
              return (
                <div key={idx} className="bg-gradient-to-r from-blue-600 to-indigo-700 p-6 rounded-3xl text-white shadow-xl shadow-blue-100 flex items-center justify-between overflow-hidden relative group">
                  <div className="absolute -right-4 -bottom-4 opacity-10 transform rotate-12 transition-transform group-hover:scale-110">
                    <Navigation className="w-32 h-32" />
                  </div>
                  <div className="space-y-1 relative z-10">
                    <p className="text-[10px] font-black uppercase tracking-[0.2em] opacity-80">
                      {idx === 0 ? "Primary Specialist Route" : `Additional Route #${idx}`}
                    </p>
                    <h4 className="text-xl font-black">{destName}</h4>
                    <div className="flex items-center gap-2 mt-2">
                      <div className="px-2 py-0.5 bg-white/20 rounded-lg text-[9px] font-bold">ROUTE SPECIALIST</div>
                      <div className="px-2 py-0.5 bg-white/20 rounded-lg text-[9px] font-bold">AUTO-ASSIGN ENABLED</div>
                    </div>
                  </div>
                  <button 
                    onClick={() => {
                      if (destObj) window.open(`https://www.google.com/maps/dir/?api=1&destination=${destObj.lat},${destObj.lng}`, '_blank');
                    }}
                    className="bg-white text-indigo-600 p-4 rounded-2xl shadow-lg hover:scale-105 transition-transform relative z-10"
                  >
                    <Navigation className="w-6 h-6" />
                  </button>
                </div>
              );
            })}

            {todayTasks.filter(t => t.status !== 'completed' && t.status !== 'driver_rejected' && (t.driverResponseStatus === 'pending' || (!t.driverResponseStatus && t.status === 'assigned') || (t.isCallDriver && t.driverResponseStatus !== 'accepted'))).length > 0 && (
              <div className="p-4 bg-gradient-to-r from-amber-500 to-orange-600 text-white rounded-3xl shadow-lg flex items-center justify-between gap-4 animate-pulse">
                <div className="flex items-center gap-3">
                  <Radio className="w-6 h-6 text-white shrink-0" />
                  <div>
                    <h4 className="font-black text-sm">มีงานรับผู้โดยสารใหม่รอคุณตอบรับ! (New Assignment Pending)</h4>
                    <p className="text-xs text-amber-100 font-medium">โปรดกดยอมรับงาน (ระบบคำนวณเวลาถึง ETA จาก Google Maps ให้อัตโนมัติ) หรือปฏิเสธพร้อมระบุเหตุผล</p>
                  </div>
                </div>
              </div>
            )}

            {todayTasks.length > 0 ? (
              todayTasks.map((task) => {
                const isAwaitingResponse = task.status !== 'completed' && task.status !== 'driver_rejected' && 
                  (task.driverResponseStatus === 'pending' || (!task.driverResponseStatus && task.status === 'assigned') || (task.isCallDriver && !task.driverResponseStatus));
                const autoEta = task.id ? routeEtaByTaskId[task.id] : undefined;
                const isComputingEta = task.id ? !!computingEtaTaskIds[task.id] : false;
                const showAutoEtaBadge =
                  task.status !== 'completed' &&
                  task.status !== 'driver_rejected' &&
                  task.status !== 'cancelled' &&
                  task.status !== 'rejected' &&
                  !task.pickedUpAt;

                return (
                <div key={task.id} className={cn(
                  "p-5 rounded-3xl shadow-sm border transition-all group",
                  isAwaitingResponse ? "bg-amber-50/40 border-amber-300 ring-2 ring-amber-200/50" : "bg-white border-slate-100 hover:shadow-md"
                )}>
                  <div className="flex justify-between items-start mb-4">
                    <div className="flex items-center gap-3">
                      <div className={cn(
                        "w-10 h-10 rounded-xl flex items-center justify-center",
                        task.isCallDriver ? "bg-red-100 text-red-600" : "bg-slate-100 text-slate-600"
                      )}>
                        {task.isCallDriver ? <Radio className="w-5 h-5 animate-pulse" /> : <User className="w-5 h-5" />}
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <h4 className="font-bold text-slate-900">{task.fullName}</h4>
                          {task.isCallDriver && (
                            <span className="px-2 py-0.5 bg-red-100 text-red-700 rounded-md text-[9px] font-black uppercase tracking-wider">
                              เรียกรถด่วน (Call Driver)
                            </span>
                          )}
                        </div>
                        <a 
                          href={`tel:${task.phoneNumber}`}
                          className="text-xs text-indigo-600 font-bold hover:underline flex items-center gap-1"
                        >
                          <Phone className="w-2.5 h-2.5" />
                          {task.phoneNumber}
                        </a>
                      </div>
                    </div>
                    <div className="flex flex-col items-end gap-1">
                      <div className="flex items-center gap-2">
                        {isSuperAdmin && (
                          <button 
                            onClick={() => editingTaskId === task.id ? setEditingTaskId(null) : startEdit(task)}
                            className="p-1.5 bg-slate-50 text-slate-400 rounded-lg hover:bg-indigo-50 hover:text-indigo-600 transition-colors"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <span className={cn(
                          "px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-wider",
                          task.status === 'en_route' ? "bg-blue-100 text-blue-600" :
                          task.status === 'completed' ? "bg-green-100 text-green-600" :
                          task.status === 'driver_rejected' ? "bg-red-100 text-red-600" :
                          isAwaitingResponse ? "bg-amber-100 text-amber-800 animate-pulse" :
                          "bg-slate-100 text-slate-500"
                        )}>
                          {task.status === 'en_route' ? (task.pickedUpAt ? 'On Board' : 'En Route') : 
                           task.status === 'driver_rejected' ? 'Rejected' :
                           isAwaitingResponse ? 'Awaiting Response' : task.status}
                        </span>
                      </div>
                      {task.status === 'en_route' && (
                        <span className="text-[9px] font-bold text-blue-500 animate-pulse">
                          {task.pickedUpAt ? 'Heading to Destination' : 'Heading to Pickup'}
                        </span>
                      )}
                      {showAutoEtaBadge && (
                        isComputingEta ? (
                          <span className="inline-flex items-center gap-1 text-[9px] font-bold text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded-full border border-indigo-100">
                            <Loader2 className="w-2.5 h-2.5 animate-spin" /> Google Maps ETA...
                          </span>
                        ) : autoEta ? (
                          <span
                            className="inline-flex items-center gap-1 text-[9px] font-black text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200"
                            title={autoEta.source === 'google_maps' ? 'Calculated automatically via Google Maps Routes' : 'Estimated from GPS distance'}
                          >
                            <Navigation className="w-2.5 h-2.5" />
                            {autoEta.source === 'google_maps' ? 'Google Maps ETA' : 'GPS ETA'}: ~{autoEta.etaMinutes} นาที
                            {autoEta.distanceMeters > 0 ? ` (${formatDistanceLabel(autoEta.distanceMeters / 1000)})` : ''}
                          </span>
                        ) : (task.driverResponseStatus === 'accepted' && (task.etaString || task.etaMinutes)) ? (
                          <span className="text-[9px] font-black text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-100">
                            ETA: ~{task.etaString || (task.etaMinutes + ' นาที')}
                          </span>
                        ) : null
                      )}
                      <div className="flex items-center gap-1 mt-0.5">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 text-[9px] font-black">
                          <Users className="w-2.5 h-2.5" /> {task.passengerCount ?? 1}
                        </span>
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 text-[9px] font-black">
                          <Luggage className="w-2.5 h-2.5" /> {task.baggageCount ?? 0}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* GPS Coordinates Bar if passenger confirmed location */}
                  {task.location?.latitude && task.location?.longitude && (
                    <div className="mb-4 p-3 bg-red-50/70 border border-red-200 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2">
                        <MapPin className="w-4 h-4 text-red-600 shrink-0" />
                        <div>
                          <p className="font-black text-slate-800">
                            พิกัดรับผู้โดยสาร (Passenger GPS)
                          </p>
                          <p className="font-mono text-[11px] text-slate-600">
                            {task.location.latitude.toFixed(5)}, {task.location.longitude.toFixed(5)}
                          </p>
                          {task.passengerLocationNotes && (
                            <p className="text-[10px] text-amber-700 italic mt-0.5">
                              จุดสังเกต: {task.passengerLocationNotes}
                            </p>
                          )}
                        </div>
                      </div>
                      <button
                        onClick={() => window.open(`https://www.google.com/maps/dir/?api=1&destination=${task.location!.latitude},${task.location!.longitude}`, '_blank')}
                        className="px-3.5 py-1.5 bg-red-600 hover:bg-red-700 text-white rounded-xl text-xs font-black flex items-center justify-center gap-1.5 shadow-sm transition-all shrink-0"
                      >
                        <Navigation className="w-3.5 h-3.5" /> นำทาง GPS
                      </button>
                    </div>
                  )}

                  {/* Driver Accept / Reject Action Prompt */}
                  {isAwaitingResponse && (
                    <div className="mb-4 p-4 bg-amber-50/90 border border-amber-200 rounded-2xl space-y-3">
                      <div className="flex items-center gap-2 text-amber-800 font-bold text-xs">
                        <AlertCircle className="w-4 h-4 text-amber-600 animate-pulse shrink-0" />
                        <span>งานใหม่จากผู้โดยสาร - โปรดกดยอมรับหรือปฏิเสธงาน (Please respond to this ticket)</span>
                      </div>
                      <div className="grid grid-cols-2 gap-3">
                        <button
                          type="button"
                          onClick={() => handleOpenAcceptModal(task)}
                          className="py-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-black text-xs uppercase tracking-wider flex items-center justify-center gap-1.5 shadow-md shadow-emerald-200 transition-all hover:-translate-y-0.5"
                        >
                          <CheckCircle className="w-4 h-4" /> ยอมรับงาน (Accept)
                        </button>
                        <button
                          type="button"
                          onClick={() => handleOpenRejectModal(task)}
                          className="py-3 bg-red-50 hover:bg-red-100 text-red-600 border border-red-200 rounded-xl font-black text-xs uppercase tracking-wider flex items-center justify-center gap-1.5 transition-all"
                        >
                          <X className="w-4 h-4" /> ปฏิเสธงาน (Reject)
                        </button>
                      </div>
                    </div>
                  )}

                  {task.driverResponseStatus === 'rejected' && (
                    <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-2xl text-xs text-red-800 space-y-1">
                      <p className="font-black flex items-center gap-1.5 text-red-700">
                        <X className="w-4 h-4" /> คุณได้ปฏิเสธงานนี้แล้ว (You rejected this ticket)
                      </p>
                      <p className="text-[11px] text-red-600">
                        เหตุผล: {task.rejectionReason || 'ติดภารกิจอื่น'} (Admin ได้รับแจ้งเพื่อจัดหาคนขับใหม่แล้ว)
                      </p>
                    </div>
                  )}

                  {editingTaskId === task.id ? (
                    <div className="mb-6 p-4 bg-indigo-50 rounded-2xl space-y-4 border border-indigo-100">
                      <div className="flex items-center gap-2 mb-2">
                        <Sparkles className="w-4 h-4 text-indigo-600" />
                        <span className="text-xs font-black text-indigo-700 uppercase tracking-widest">Adjust Plan</span>
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="space-y-1">
                          <label className="text-[10px] font-bold text-indigo-400 uppercase">Pickup Point</label>
                          <select 
                            value={editValues.pickupPoint}
                            onChange={(e) => setEditValues({...editValues, pickupPoint: e.target.value})}
                            className="w-full bg-white border border-indigo-200 rounded-xl px-3 py-2 text-sm font-bold text-slate-700"
                          >
                            {pickupPoints.map(p => <option key={p.id} value={p.name}>{p.name}</option>)}
                          </select>
                        </div>
                        <div className="space-y-1">
                          <label className="text-[10px] font-bold text-indigo-400 uppercase">Destination</label>
                          <select 
                            value={editValues.destination}
                            onChange={(e) => setEditValues({...editValues, destination: e.target.value})}
                            className="w-full bg-white border border-indigo-200 rounded-xl px-3 py-2 text-sm font-bold text-slate-700"
                          >
                            {destinations.map(d => <option key={d.id} value={d.name}>{d.name}</option>)}
                          </select>
                        </div>
                        <div className="space-y-1">
                          <label className="text-[10px] font-bold text-indigo-400 uppercase">Pickup Time</label>
                          <input 
                            type="time" 
                            value={editValues.pickupTime}
                            onChange={(e) => setEditValues({...editValues, pickupTime: e.target.value})}
                            className="w-full bg-white border border-indigo-200 rounded-xl px-3 py-2 text-sm font-bold text-slate-700"
                          />
                        </div>
                        <div className="flex items-end gap-2">
                          <button 
                            onClick={() => handleAdminUpdateTask(task.id!)}
                            className="flex-1 bg-indigo-600 text-white rounded-xl py-2 text-sm font-bold flex items-center justify-center gap-2"
                          >
                            <Save className="w-4 h-4" /> Save
                          </button>
                          <button 
                            onClick={() => setEditingTaskId(null)}
                            className="px-4 bg-white text-slate-400 border border-slate-200 rounded-xl py-2 text-sm font-bold hover:bg-slate-50"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <>
                      {/* Trip Progress Bar */}
                  <div className="mb-6 px-2">
                    <div className="relative flex justify-between items-center">
                      <div className="absolute left-0 top-1/2 -translate-y-1/2 w-full h-1 bg-slate-100 rounded-full z-0" />
                      <div 
                        className="absolute left-0 top-1/2 -translate-y-1/2 h-1 bg-blue-500 rounded-full z-0 transition-all duration-1000" 
                        style={{ 
                          width: task.status === 'completed' ? '100%' : 
                                 task.pickedUpAt ? '66%' : 
                                 task.status === 'en_route' ? '33%' : '0%' 
                        }} 
                      />
                      
                      {[
                        { label: 'Assigned', active: true },
                        { label: 'En Route', active: task.status === 'en_route' || task.status === 'completed' },
                        { label: 'Picked Up', active: !!task.pickedUpAt || task.status === 'completed' },
                        { label: 'Arrived', active: task.status === 'completed' }
                      ].map((step, i) => (
                        <div key={i} className="relative z-10 flex flex-col items-center">
                          <div className={cn(
                            "w-3 h-3 rounded-full border-2 transition-all duration-500",
                            step.active ? "bg-blue-500 border-blue-500 scale-125" : "bg-white border-slate-200"
                          )} />
                          <span className={cn(
                            "text-[8px] font-bold mt-1 uppercase tracking-tighter",
                            step.active ? "text-blue-600" : "text-slate-400"
                          )}>
                            {step.label}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-4 mb-4">
                    <div className="bg-slate-50 p-3 rounded-2xl relative group/nav">
                      <p className="text-[10px] font-bold text-slate-400 uppercase mb-1">Pickup Point</p>
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <p className="text-sm font-bold text-slate-700 flex items-center gap-1">
                            <MapPin className="w-3 h-3 text-blue-500" /> {task.pickupPoint}
                          </p>
                          <p className="text-xs text-blue-600 font-bold mt-1">{task.pickupTime}</p>
                        </div>
                        {(() => {
                          const point = pickupPoints.find(p => p.name === task.pickupPoint);
                          if (point && typeof point.lat === 'number' && typeof point.lng === 'number') {
                            return (
                              <button
                                onClick={() => window.open(`https://www.google.com/maps/dir/?api=1&destination=${point.lat},${point.lng}`, '_blank')}
                                className="p-2 bg-blue-100 text-blue-600 rounded-xl hover:bg-blue-600 hover:text-white transition-all shadow-sm"
                                title="Navigate to pickup point"
                              >
                                <Navigation className="w-4 h-4" />
                              </button>
                            );
                          }
                          return null;
                        })()}
                      </div>
                    </div>
                    <div className="bg-slate-50 p-3 rounded-2xl">
                      <p className="text-[10px] font-bold text-slate-400 uppercase mb-1">Destination</p>
                      <p className="text-sm font-bold text-slate-700 flex items-center gap-1">
                        <Navigation className="w-3 h-3 text-indigo-500" /> {task.destination}
                      </p>
                      {task.additionalDropPoints && task.additionalDropPoints.length > 0 && (
                        <div className="mt-1.5 space-y-1">
                          {task.additionalDropPoints.map((dp, idx) => (
                            <p key={idx} className="text-[11px] font-bold text-amber-900 bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
                              จุดส่งที่ {idx + 2}: {dp.name}
                            </p>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Driver Trip Plan Map & Recommendation Strip (Today) */}
                  <div className="mb-4 p-3 rounded-2xl bg-indigo-50/60 border border-indigo-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className={cn("px-2 py-0.5 rounded-full text-[10px] font-black border", getTripPlanStatusMeta(task.planStatus).badgeClass)}>
                          {getTripPlanStatusMeta(task.planStatus).shortLabel}
                        </span>
                        {(task.planStatus === 'admin_approved' || task.planStatus === 'customer_approved') && (
                          <span className={cn(
                            "px-2 py-0.5 rounded-full text-[10px] font-black border",
                            task.planDriverAcknowledged
                              ? "bg-emerald-100 text-emerald-800 border-emerald-200"
                              : "bg-amber-100 text-amber-800 border-amber-300 animate-pulse"
                          )}>
                            {task.planDriverAcknowledged ? 'คนขับรับทราบแผนแล้ว' : 'รอกดรับทราบแผน'}
                          </span>
                        )}
                        {task.planRestStops && task.planRestStops.length > 0 && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-800 bg-amber-100 px-2 py-0.5 rounded-full">
                            <Coffee className="w-2.5 h-2.5" /> {task.planRestStops.length} จุดแวะพัก
                          </span>
                        )}
                      </div>
                      {task.planRecommendedRoute && (
                        <p className="text-[11px] font-bold text-slate-700 truncate">
                          เส้นทาง: {task.planRecommendedRoute}
                          {task.planRecommendedTime ? ` • ${task.planRecommendedTime}` : ''}
                        </p>
                      )}
                      {task.planAdminNotes && (
                        <p className={cn(
                          "text-[11px] font-bold truncate",
                          task.planStatus === 'admin_revision_requested' ? "text-rose-700" : "text-emerald-700"
                        )}>
                          Admin: {task.planAdminNotes}
                        </p>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {(task.planStatus === 'admin_approved' || task.planStatus === 'customer_approved') &&
                        !task.planDriverAcknowledged && (
                          <button
                            type="button"
                            onClick={() => handleAcknowledgeApprovedPlan(task)}
                            disabled={acknowledgingPlanTaskId === task.id}
                            className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black flex items-center justify-center gap-1.5 shadow-sm transition-all disabled:opacity-50"
                          >
                            {acknowledgingPlanTaskId === task.id ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <CheckCircle className="w-3.5 h-3.5" />
                            )}
                            รับทราบแผนที่อนุมัติ
                          </button>
                        )}
                      <button
                        type="button"
                        onClick={() => setTripPlanModalTask(task)}
                        className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black flex items-center justify-center gap-1.5 shadow-sm shrink-0 transition-all"
                      >
                        <RouteIcon className="w-3.5 h-3.5" />
                        {task.planStatus && task.planStatus !== 'none' ? 'ดูแผนที่ / แผนเดินทาง' : 'ดูแผนที่ & แนะนำแผนเดินทาง'}
                      </button>
                    </div>
                  </div>

                  {!task.pickedUpAt && task.status === 'en_route' && (
                    <button
                      onClick={() => task.id && handlePickup(task.id)}
                      className="w-full py-3 bg-blue-600 text-white rounded-2xl font-bold flex items-center justify-center gap-2 hover:bg-blue-700 transition-all shadow-lg shadow-blue-100"
                    >
                      <CheckCircle className="w-5 h-5" /> Confirm Pickup
                    </button>
                  )}
                  
                  {task.pickedUpAt && task.status === 'en_route' && (
                    <div className="space-y-3">
                      <div className="flex items-center justify-center gap-2 py-2 text-blue-600 font-bold text-sm bg-blue-50 rounded-2xl">
                        <CheckCircle className="w-4 h-4" /> Picked up at {format(task.pickedUpAt.toDate(), 'HH:mm')}
                      </div>
                      <button
                        onClick={() => task.id && handleCompleteTask(task.id)}
                        className="w-full py-3 bg-green-600 text-white rounded-2xl font-bold flex items-center justify-center gap-2 hover:bg-green-700 transition-all shadow-lg shadow-green-100"
                      >
                        <CheckCircle className="w-5 h-5" /> Complete Trip
                      </button>
                    </div>
                  )}

                  {task.status === 'completed' && (
                    <div className="flex flex-col items-center justify-center gap-1 py-3 text-green-600 font-bold text-sm bg-green-50 rounded-2xl">
                      <div className="flex items-center gap-2">
                        <CheckCircle className="w-4 h-4" /> Trip Completed
                      </div>
                      {task.completedAt && (
                        <span className="text-[10px] text-green-500 font-medium">
                          Arrived at {format(task.completedAt.toDate(), 'HH:mm')}
                        </span>
                      )}
                    </div>
                  )}
                </>
              )}
            </div>
          );
        })
      ) : (
              <div className="bg-white p-12 rounded-3xl border border-dashed border-slate-200 text-center space-y-3">
                <div className="w-16 h-16 bg-slate-50 rounded-full flex items-center justify-center mx-auto text-slate-300">
                  <List className="w-8 h-8" />
                </div>
                <p className="text-slate-400 font-medium">No tasks assigned for today.</p>
              </div>
            )}
          </motion.div>
        )}

        {activeTab === 'tomorrow' && (
          <motion.div
            key="tomorrow"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            className="space-y-4"
          >
            <h3 className="text-lg font-bold text-slate-800 px-2">Assignments for Tomorrow</h3>
            {tomorrowTasks.length > 0 ? (
              tomorrowTasks.map((task) => (
                <div key={task.id} className="bg-white p-5 rounded-3xl shadow-sm border border-slate-100 group">
                  <div className="flex justify-between items-start mb-4">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 bg-indigo-50 rounded-xl flex items-center justify-center text-indigo-600">
                        <User className="w-5 h-5" />
                      </div>
                      <div>
                        <h4 className="font-bold text-slate-900">{task.fullName}</h4>
                        <p className="text-xs text-slate-500">{task.phoneNumber}</p>
                      </div>
                    </div>
                    <div className="flex flex-col items-end gap-1">
                      <span className="px-3 py-1 bg-indigo-50 text-indigo-600 rounded-full text-[10px] font-black uppercase tracking-wider">
                        Scheduled
                      </span>
                      <div className="flex items-center gap-1">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 text-[9px] font-black">
                          <Users className="w-2.5 h-2.5" /> {task.passengerCount ?? 1}
                        </span>
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 text-[9px] font-black">
                          <Luggage className="w-2.5 h-2.5" /> {task.baggageCount ?? 0}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div className="bg-slate-50 p-3 rounded-2xl">
                      <p className="text-[10px] font-bold text-slate-400 uppercase mb-1">Pickup Point</p>
                      <p className="text-sm font-bold text-slate-700">{task.pickupPoint}</p>
                      {task.pickupAddress && (
                        <p className="text-[11px] text-slate-500 mt-0.5">{task.pickupAddress}</p>
                      )}
                      <p className="text-xs text-indigo-600 font-bold mt-1">{task.pickupTime}</p>
                    </div>
                    <div className="bg-slate-50 p-3 rounded-2xl">
                      <p className="text-[10px] font-bold text-slate-400 uppercase mb-1">Destination</p>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <p className="text-sm font-bold text-slate-700">{task.destination}</p>
                        {task.tripScope === 'outside_city' && (
                          <span className="text-[10px] font-black bg-amber-100 text-amber-800 px-1.5 py-0.5 rounded border border-amber-200">
                            นอกเมือง (24h)
                          </span>
                        )}
                      </div>
                      {task.destinationAddress && (
                        <p className="text-[11px] text-slate-500 mt-0.5">{task.destinationAddress}</p>
                      )}
                      {task.additionalDropPoints && task.additionalDropPoints.length > 0 && (
                        <div className="mt-1.5 space-y-1">
                          {task.additionalDropPoints.map((dp, idx) => (
                            <p key={idx} className="text-[11px] font-bold text-amber-900 bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
                              จุดส่งที่ {idx + 2}: {dp.name}
                            </p>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Driver Trip Plan Map & Recommendation Footer (Tomorrow) */}
                  <div className="mt-4 pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className={cn("px-2 py-0.5 rounded-full text-[10px] font-black border", getTripPlanStatusMeta(task.planStatus).badgeClass)}>
                          {getTripPlanStatusMeta(task.planStatus).shortLabel}
                        </span>
                        {(task.planStatus === 'admin_approved' || task.planStatus === 'customer_approved') && (
                          <span className={cn(
                            "px-2 py-0.5 rounded-full text-[10px] font-black border",
                            task.planDriverAcknowledged
                              ? "bg-emerald-100 text-emerald-800 border-emerald-200"
                              : "bg-amber-100 text-amber-800 border-amber-300 animate-pulse"
                          )}>
                            {task.planDriverAcknowledged ? 'คนขับรับทราบแผนแล้ว' : 'รอกดรับทราบแผน'}
                          </span>
                        )}
                        {task.planRestStops && task.planRestStops.length > 0 && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-800 bg-amber-100 px-2 py-0.5 rounded-full">
                            <Coffee className="w-2.5 h-2.5" /> {task.planRestStops.length} จุดแวะพัก
                          </span>
                        )}
                      </div>
                      {task.planRecommendedRoute && (
                        <p className="text-[11px] font-bold text-slate-600 truncate">
                          {task.planRecommendedRoute}
                          {task.planRecommendedTime ? ` • ${task.planRecommendedTime}` : ''}
                        </p>
                      )}
                      {task.planAdminNotes && (
                        <p className={cn(
                          "text-[11px] font-bold truncate",
                          task.planStatus === 'admin_revision_requested' ? "text-rose-700" : "text-emerald-700"
                        )}>
                          Admin: {task.planAdminNotes}
                        </p>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {(task.planStatus === 'admin_approved' || task.planStatus === 'customer_approved') &&
                        !task.planDriverAcknowledged && (
                          <button
                            type="button"
                            onClick={() => handleAcknowledgeApprovedPlan(task)}
                            disabled={acknowledgingPlanTaskId === task.id}
                            className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black flex items-center justify-center gap-1.5 shadow-sm transition-all disabled:opacity-50"
                          >
                            {acknowledgingPlanTaskId === task.id ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <CheckCircle className="w-3.5 h-3.5" />
                            )}
                            รับทราบแผนที่อนุมัติ
                          </button>
                        )}
                      <button
                        type="button"
                        onClick={() => setTripPlanModalTask(task)}
                        className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black flex items-center justify-center gap-1.5 shadow-sm shrink-0 transition-all"
                      >
                        <RouteIcon className="w-3.5 h-3.5" />
                        {task.planStatus && task.planStatus !== 'none' ? 'ดูแผนที่ / แผนเดินทาง' : 'ดูแผนที่ & แนะนำแผนเดินทาง'}
                      </button>
                    </div>
                  </div>
                </div>
              ))
            ) : (
              <div className="bg-white p-12 rounded-3xl border border-dashed border-slate-200 text-center space-y-3">
                <div className="w-16 h-16 bg-slate-50 rounded-full flex items-center justify-center mx-auto text-slate-300">
                  <Calendar className="w-8 h-8" />
                </div>
                <p className="text-slate-400 font-medium">No tasks assigned for tomorrow.</p>
              </div>
            )}
          </motion.div>
        )}

        {activeTab === 'future' && (
          <motion.div
            key="future"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            className="space-y-6"
          >
            {/* Header & Filter Controls */}
            <div className="bg-white p-6 rounded-3xl shadow-sm border border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2.5">
                  <h3 className="text-xl font-black text-slate-800">งานที่ได้รับมอบหมายล่วงหน้า (Future Tasks)</h3>
                  <span className="px-2.5 py-0.5 bg-blue-100 text-blue-700 rounded-full text-xs font-black">
                    {futureTasks.length} งาน
                  </span>
                </div>
                <p className="text-xs text-slate-500 font-medium mt-1">
                  รายการเดินทางของผู้โดยสารที่มีกำหนดการตั้งแต่วันมะรืนเป็นต้นไป
                </p>
              </div>

              {/* Search & Filter */}
              <div className="flex items-center gap-2 flex-wrap">
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={futureSearchQuery}
                    onChange={(e) => setFutureSearchQuery(e.target.value)}
                    placeholder="ค้นหาชื่อ, จุดรับ, จุดหมาย..."
                    className="pl-9 pr-7 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-700 outline-none focus:ring-2 focus:ring-blue-500 w-48 sm:w-56"
                  />
                  {futureSearchQuery && (
                    <button
                      onClick={() => setFutureSearchQuery('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <input
                  type="date"
                  value={futureDateFilter}
                  onChange={(e) => setFutureDateFilter(e.target.value)}
                  className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-700 outline-none focus:ring-2 focus:ring-blue-500"
                />
                {futureDateFilter && (
                  <button
                    onClick={() => setFutureDateFilter('')}
                    className="px-2.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-xl text-xs font-bold"
                    title="ล้างตัวกรองวันที่"
                  >
                    ล้าง
                  </button>
                )}
              </div>
            </div>

            {/* Filtered Future Tasks Render */}
            {(() => {
              const filtered = futureTasks.filter(t => {
                if (futureDateFilter) {
                  const taskDate = (t.travelDate || '').split('T')[0];
                  if (taskDate !== futureDateFilter) return false;
                }
                if (futureSearchQuery.trim()) {
                  const q = futureSearchQuery.toLowerCase();
                  const nameMatch = (t.fullName || '').toLowerCase().includes(q);
                  const phoneMatch = (t.phoneNumber || '').includes(q);
                  const pickupMatch = (t.pickupPoint || '').toLowerCase().includes(q);
                  const destMatch = (t.destination || '').toLowerCase().includes(q);
                  if (!nameMatch && !phoneMatch && !pickupMatch && !destMatch) return false;
                }
                return true;
              });

              if (filtered.length === 0) {
                return (
                  <div className="bg-white p-14 rounded-3xl border border-dashed border-slate-200 text-center space-y-3">
                    <div className="w-16 h-16 bg-blue-50 text-blue-500 rounded-2xl flex items-center justify-center mx-auto">
                      <CalendarClock className="w-8 h-8" />
                    </div>
                    <h4 className="text-base font-bold text-slate-700">
                      {futureTasks.length === 0 ? "ไม่มีงานที่มอบหมายล่วงหน้าในระบบ" : "ไม่พบงานที่ตรงกับเงื่อนไขการค้นหา"}
                    </h4>
                    <p className="text-xs text-slate-400 max-w-sm mx-auto">
                      {futureTasks.length === 0 
                        ? "เมื่องานเดินทางล่วงหน้าได้รับการจัดสรรให้คุณ รายการจะแสดงขึ้นที่นี่โดยอัตโนมัติ"
                        : "ลองเปลี่ยนคำค้นหา หรือกดปุ่มล้างตัวกรองวันที่เพื่อดูงานทั้งหมด"}
                    </p>
                  </div>
                );
              }

              // Group tasks by travel date (YYYY-MM-DD)
              const groups: Record<string, Registration[]> = {};
              filtered.forEach(t => {
                const dateKey = (t.travelDate || '').split('T')[0] || 'Unknown Date';
                if (!groups[dateKey]) groups[dateKey] = [];
                groups[dateKey].push(t);
              });

              return (
                <div className="space-y-6">
                  {Object.entries(groups).map(([dateStr, groupTasks]) => {
                    let formattedDateHeading = dateStr;
                    try {
                      const d = parseISO(dateStr);
                      if (isValid(d)) {
                        formattedDateHeading = format(d, "EEEEที่ d MMMM yyyy", { locale: th });
                      }
                    } catch (e) {}

                    return (
                      <div key={dateStr} className="space-y-3">
                        <div className="flex items-center gap-2 px-2">
                          <CalendarDays className="w-4 h-4 text-blue-600" />
                          <h4 className="text-sm font-black text-slate-800 uppercase tracking-wide">
                            {formattedDateHeading}
                          </h4>
                          <span className="px-2 py-0.5 bg-slate-100 text-slate-600 rounded-md text-[10px] font-black">
                            {groupTasks.length} ผู้โดยสาร
                          </span>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          {groupTasks.map((task) => (
                            <div key={task.id} className="bg-white p-5 rounded-3xl shadow-sm border border-slate-100 hover:border-blue-200 hover:shadow-md transition-all space-y-4">
                              <div className="flex justify-between items-start">
                                <div className="flex items-center gap-3">
                                  <div className="w-10 h-10 bg-blue-50 rounded-xl flex items-center justify-center text-blue-600">
                                    <User className="w-5 h-5" />
                                  </div>
                                  <div>
                                    <h5 className="font-bold text-slate-900 text-sm">{task.fullName}</h5>
                                    <a 
                                      href={`tel:${task.phoneNumber}`}
                                      className="text-xs text-blue-600 hover:underline flex items-center gap-1 font-medium"
                                    >
                                      <Phone className="w-3 h-3" /> {task.phoneNumber}
                                    </a>
                                  </div>
                                </div>
                                <div className="flex flex-col items-end gap-1">
                                  <span className={cn(
                                    "px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider",
                                    task.status === 'verified' ? "bg-emerald-50 text-emerald-600" :
                                    task.status === 'assigned' ? "bg-blue-50 text-blue-600" :
                                    "bg-slate-100 text-slate-600"
                                  )}>
                                    {task.status}
                                  </span>
                                  <div className="flex items-center gap-1">
                                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 text-[9px] font-black">
                                      <Users className="w-2.5 h-2.5" /> {task.passengerCount ?? 1}
                                    </span>
                                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 text-[9px] font-black">
                                      <Luggage className="w-2.5 h-2.5" /> {task.baggageCount ?? 0}
                                    </span>
                                  </div>
                                </div>
                              </div>

                              <div className="grid grid-cols-2 gap-3 text-xs">
                                <div className="bg-slate-50 p-3 rounded-2xl space-y-0.5">
                                  <p className="text-[10px] font-bold text-slate-400 uppercase">Pickup Point</p>
                                  <p className="font-bold text-slate-800">{task.pickupPoint}</p>
                                  {task.pickupTime && (
                                    <p className="text-blue-600 font-bold flex items-center gap-1 mt-1">
                                      <Clock className="w-3 h-3" /> {task.pickupTime}
                                    </p>
                                  )}
                                </div>

                                <div className="bg-slate-50 p-3 rounded-2xl space-y-0.5">
                                  <p className="text-[10px] font-bold text-slate-400 uppercase">Destination</p>
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <p className="font-bold text-slate-800">{task.destination}</p>
                                    {task.tripScope === 'outside_city' && (
                                      <span className="text-[9px] font-black bg-amber-100 text-amber-800 px-1.5 py-0.5 rounded border border-amber-200">
                                        นอกเมือง (24h)
                                      </span>
                                    )}
                                  </div>
                                  {task.additionalDropPoints && task.additionalDropPoints.length > 0 && (
                                    <div className="mt-1 space-y-1">
                                      {task.additionalDropPoints.map((dp, idx) => (
                                        <p key={idx} className="text-[10px] font-bold text-amber-900 bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200">
                                          จุดส่งที่ {idx + 2}: {dp.name}
                                        </p>
                                      ))}
                                    </div>
                                  )}
                                </div>
                              </div>

                              <div className="pt-3 border-t border-slate-100 space-y-2.5">
                                {/* Trip Plan Summary Preview (if submitted or approved) */}
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <span className="text-[11px] text-slate-500 font-semibold">
                                    เวลาเดินทาง: {task.travelDate?.replace('T', ' ')}
                                  </span>
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span className={cn("px-2.5 py-0.5 rounded-full text-[10px] font-black border", getTripPlanStatusMeta(task.planStatus).badgeClass)}>
                                      {getTripPlanStatusMeta(task.planStatus).shortLabel}
                                    </span>
                                    {(task.planStatus === 'admin_approved' || task.planStatus === 'customer_approved') && (
                                      <span className={cn(
                                        "px-2 py-0.5 rounded-full text-[10px] font-black border",
                                        task.planDriverAcknowledged
                                          ? "bg-emerald-100 text-emerald-800 border-emerald-200"
                                          : "bg-amber-100 text-amber-800 border-amber-300 animate-pulse"
                                      )}>
                                        {task.planDriverAcknowledged ? 'คนขับรับทราบแผนแล้ว' : 'รอกดรับทราบแผน'}
                                      </span>
                                    )}
                                  </div>
                                </div>

                                {(task.planRecommendedRoute || task.planRecommendedTime || (task.planRestStops && task.planRestStops.length > 0)) && (
                                  <div className="p-2.5 rounded-2xl bg-indigo-50/70 border border-indigo-100 text-[11px] space-y-1">
                                    {task.planRecommendedRoute && (
                                      <p className="font-bold text-slate-800 truncate">
                                        เส้นทางแนะนำ: {task.planRecommendedRoute}
                                      </p>
                                    )}
                                    <div className="flex flex-wrap items-center gap-2 text-indigo-700 font-semibold">
                                      {task.planRecommendedTime && <span>ช่วงเวลา: {task.planRecommendedTime}</span>}
                                      {task.planRestStops && task.planRestStops.length > 0 && (
                                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 text-[10px] font-black">
                                          <Coffee className="w-2.5 h-2.5" /> {task.planRestStops.length} จุดแวะพัก
                                        </span>
                                      )}
                                    </div>
                                    {task.planAdminNotes && (
                                      <p className={cn(
                                        "font-semibold",
                                        task.planStatus === 'admin_revision_requested' ? "text-rose-700" : "text-emerald-800"
                                      )}>Admin: "{task.planAdminNotes}"</p>
                                    )}
                                    {task.planCustomerNote && (
                                      <p className="text-emerald-800 font-semibold">ลูกค้า: "{task.planCustomerNote}"</p>
                                    )}
                                  </div>
                                )}

                                <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                                  {task.location ? (
                                    <a
                                      href={`https://www.google.com/maps/search/?api=1&query=${task.location.latitude},${task.location.longitude}`}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="text-blue-600 hover:underline font-bold flex items-center gap-1 text-[11px]"
                                    >
                                      <MapPin className="w-3 h-3" /> ดูพิกัด GPS
                                    </a>
                                  ) : (
                                    <span className="text-[11px] text-slate-400 font-medium">
                                      {task.pickupAddress || task.destinationAddress ? 'มีพิกัดเส้นทางพร้อมวางแผน' : 'พร้อมดูแผนที่เส้นทาง'}
                                    </span>
                                  )}

                                  <div className="flex flex-wrap items-center gap-2">
                                    {(task.planStatus === 'admin_approved' || task.planStatus === 'customer_approved') &&
                                      !task.planDriverAcknowledged && (
                                        <button
                                          type="button"
                                          onClick={() => handleAcknowledgeApprovedPlan(task)}
                                          disabled={acknowledgingPlanTaskId === task.id}
                                          className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black flex items-center gap-1.5 shadow-sm transition-all disabled:opacity-50"
                                        >
                                          {acknowledgingPlanTaskId === task.id ? (
                                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                          ) : (
                                            <CheckCircle className="w-3.5 h-3.5" />
                                          )}
                                          รับทราบแผนที่อนุมัติ
                                        </button>
                                      )}
                                    <button
                                      type="button"
                                      onClick={() => setTripPlanModalTask(task)}
                                      className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black flex items-center gap-1.5 shadow-sm transition-all"
                                    >
                                      <RouteIcon className="w-3.5 h-3.5" />
                                      {task.planStatus && task.planStatus !== 'none'
                                        ? 'ดูแผนที่ / แผนเดินทาง'
                                        : 'ดูแผนที่ & แนะนำเส้นทาง/จุดแวะพัก'}
                                    </button>
                                  </div>
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              );
            })()}
          </motion.div>
        )}

        {activeTab === 'calendar' && (
          <motion.div
            key="calendar"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            className="space-y-4"
          >
            <DriverScheduleBoard
              mode="driver"
              drivers={[activeScheduleDriver]}
              vehicles={vehicles}
              availabilitySlots={availabilitySlots}
              registrations={tasks}
              onSaveAvailability={handleSaveAvailability}
              onBulkSaveAvailability={handleBulkSaveAvailability}
              onClearAvailability={handleClearAvailability}
              onOpenTripPlan={(reg) => setTripPlanModalTask(reg)}
              canEditAvailability={true}
              isQuotaExceeded={isQuotaExceeded}
            />
          </motion.div>
        )}

        {activeTab === 'map' && (
          <motion.div
            key="map"
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.95 }}
            className="h-[520px] rounded-3xl overflow-hidden shadow-xl border-4 border-white relative"
          >
            {/* Live GPS Broadcast HUD */}
            <div className="absolute top-3 left-3 right-3 z-[1000] flex flex-wrap items-center justify-between gap-2 pointer-events-none">
              <div className="pointer-events-auto bg-white/95 backdrop-blur-md px-3.5 py-2 rounded-2xl shadow-lg border border-slate-100 flex items-center gap-2.5">
                <span className={cn(
                  "w-2.5 h-2.5 rounded-full shrink-0",
                  isActivelyTracking ? "bg-emerald-500 animate-ping" : "bg-blue-500"
                )} />
                <div className="leading-tight">
                  <p className="text-[11px] font-black text-slate-800">
                    {isActivelyTracking ? 'กำลังแชร์พิกัดให้ผู้โดยสาร (ทุก 3 นาที)' : 'โหมดพร้อมให้บริการ (Live Map)'}
                  </p>
                  <p className="text-[10px] text-slate-500 font-medium">
                    {lastLocationBroadcastAt
                      ? `อัปเดตล่าสุด ${format(lastLocationBroadcastAt, 'HH:mm:ss')}`
                      : 'กดอัปเดตตำแหน่งหรือกด Start Trip เพื่อแชร์พิกัด'}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={updateLocation}
                className="pointer-events-auto px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-2xl text-xs font-black shadow-lg flex items-center gap-1.5 transition-all"
              >
                <Navigation className="w-3.5 h-3.5" />
                อัปเดตตำแหน่งทันที
              </button>
            </div>

            <MapContainer 
              id="driver-dashboard-map"
              key={`driver-dashboard-map-${activeTab}-${!!currentLocation}`}
              center={currentLocation || [13.7563, 100.5018]} 
              zoom={14} 
              style={{ height: '100%', width: '100%' }}
            >
              <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
              {currentLocation && (
                <>
                  <ChangeView center={currentLocation} />
                  <Marker position={currentLocation} icon={DriverCarIcon}>
                    <Popup>
                      <div className="text-center">
                        <p className="font-bold">Your Location</p>
                        <p className="text-xs text-slate-500">
                          Status: {isActivelyTracking ? 'On Trip (3-min Live Sync)' : 'Online'}
                        </p>
                      </div>
                    </Popup>
                  </Marker>
                </>
              )}
              {/* Show Pickup Points & Route Lines for today's tasks */}
              {todayTasks.map(task => {
                const coords = getTicketPickupCoords(task, pickupPoints);
                if (!coords) return null;

                const distKm = currentLocation
                  ? calculateDistanceKm(currentLocation[0], currentLocation[1], coords.lat, coords.lng)
                  : null;
                const etaMin = distKm !== null ? estimateEtaMinutes(distKm) : null;

                return (
                  <React.Fragment key={task.id}>
                    {currentLocation && ['assigned', 'en_route'].includes(task.status) && !task.pickedUpAt && (
                      <Polyline
                        positions={[currentLocation, [coords.lat, coords.lng]]}
                        pathOptions={{
                          color: etaMin !== null && etaMin <= 5 ? '#ef4444' : '#4f46e5',
                          weight: 3,
                          dashArray: '6, 8',
                          opacity: 0.85,
                        }}
                      />
                    )}
                    <Marker position={[coords.lat, coords.lng]} icon={PickupIcon}>
                      <Popup>
                        <div className="text-center p-1">
                          <p className="font-bold text-indigo-600">{task.fullName}</p>
                          <p className="text-[10px] text-slate-500">{task.pickupPoint}</p>
                          <p className="text-[10px] font-black text-blue-600">{task.pickupTime}</p>
                          {etaMin !== null && distKm !== null && (
                            <p className={cn(
                              "text-[10px] font-black mt-1",
                              etaMin <= 5 ? "text-red-600" : "text-emerald-600"
                            )}>
                              ~{etaMin} นาที ({formatDistanceLabel(distKm)})
                            </p>
                          )}
                          <p className="text-[9px] uppercase font-bold text-slate-400 mt-1">{task.status}</p>
                        </div>
                      </Popup>
                    </Marker>
                  </React.Fragment>
                );
              })}

              {/* Show All Route-Relevant Points if driver has regular routes */}
              {(() => {
                const myDestinations = driverRecord?.assignedDestinations?.length 
                  ? driverRecord.assignedDestinations 
                  : (driverRecord?.assignedDestination ? [driverRecord.assignedDestination] : []);
                
                if (myDestinations.length === 0) return null;

                return pickupPoints.map(point => {
                  const isRelevant = myDestinations.some(dest => point.destinationDefaults?.[dest] === effectiveDriverId) || 
                                     point.defaultDriverId === effectiveDriverId;
                  
                  if (!isRelevant) return null;
                  if (todayTasks.some(t => t.pickupPoint === point.name)) return null;

                  const assignedDest = myDestinations.find(dest => point.destinationDefaults?.[dest] === effectiveDriverId) || driverRecord?.assignedDestination;

                  return (
                    <Marker key={`route-${point.id}`} position={[point.lat, point.lng]} opacity={0.6}>
                      <Popup>
                        <div className="text-center p-1">
                          <p className="font-bold text-slate-600">{point.name}</p>
                          <p className="text-[9px] text-slate-400 uppercase font-black tracking-widest mt-1">Your Regular Pickup Point</p>
                          <p className="text-[8px] text-indigo-500 font-bold mt-1">For route: {assignedDest}</p>
                        </div>
                      </Popup>
                    </Marker>
                  );
                });
              })()}
            </MapContainer>
            
            {!currentLocation && (
              <div className="absolute inset-0 bg-slate-900/10 backdrop-blur-sm flex items-center justify-center z-[1000]">
                <div className="bg-white p-6 rounded-3xl shadow-2xl text-center space-y-3">
                  <Loader2 className="w-8 h-8 text-blue-600 animate-spin mx-auto" />
                  <p className="font-bold text-slate-700">Locating your position...</p>
                </div>
              </div>
            )}
          </motion.div>
        )}

        {activeTab === 'profile' && (
          <motion.div
            key="profile"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            className="space-y-6"
          >
            <div className="bg-white p-8 rounded-3xl shadow-sm border border-slate-100 space-y-8 overflow-hidden relative">
              <div className="absolute top-0 right-0 p-8 opacity-[0.03] pointer-events-none">
                <User className="w-64 h-64 rotate-12" />
              </div>
              
              <div className="flex flex-col md:flex-row items-start md:items-center gap-6">
                <div className="relative group">
                  <div className="w-24 h-24 bg-gradient-to-br from-indigo-500 to-blue-600 rounded-3xl flex items-center justify-center text-white shadow-xl shadow-blue-100 transform transition-transform group-hover:scale-105">
                    <User className="w-12 h-12" />
                  </div>
                  <div className="absolute -bottom-2 -right-2 w-8 h-8 bg-white rounded-full border-4 border-white shadow-sm flex items-center justify-center">
                    <div className="w-full h-full bg-green-500 rounded-full border-2 border-white shadow-inner" />
                  </div>
                </div>
                
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <h3 className="text-3xl font-black text-slate-900 tracking-tight">
                      {myApplication?.driverName || profile.name || "Driver"}
                    </h3>
                  </div>
                  <p className="text-slate-500 font-medium flex items-center gap-2">
                    <Mail className="w-4 h-4 text-slate-400" />
                    {profile.email}
                  </p>
                  <div className="flex flex-wrap items-center gap-2 mt-4">
                    <span className="px-4 py-1.5 bg-indigo-50 text-indigo-700 text-[11px] font-black uppercase tracking-wider rounded-full flex items-center gap-1.5 ring-1 ring-indigo-200">
                      <ShieldCheck className="w-3.5 h-3.5" /> Approved Partner
                    </span>
                    {driverRecord?.assignedDestination && (
                      <span className="px-4 py-1.5 bg-emerald-50 text-emerald-700 text-[11px] font-black uppercase tracking-wider rounded-full flex items-center gap-1.5 ring-1 ring-emerald-200 shadow-sm">
                        <MapPin className="w-3.5 h-3.5" /> Regular: {driverRecord.assignedDestination}
                      </span>
                    )}
                    {myApplication?.expiryDate && (
                      <span className={cn(
                        "px-4 py-1.5 text-[11px] font-black uppercase tracking-wider rounded-full flex items-center gap-1.5 ring-1 transition-all",
                        new Date(myApplication.expiryDate.toDate()) < new Date() 
                          ? "bg-red-50 text-red-700 ring-red-200" 
                          : "bg-emerald-50 text-emerald-700 ring-emerald-200 shadow-sm"
                      )}>
                        <Calendar className="w-3.5 h-3.5" /> 
                        Expires: {format(myApplication.expiryDate.toDate(), 'dd MMM yyyy')}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {myApplication ? (
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 pt-8 border-t border-slate-50">
                  {/* Contact Section */}
                  <div className="space-y-4">
                    <h4 className="text-[11px] font-black text-slate-400 uppercase tracking-[0.2em] flex items-center gap-2 px-2">
                      <Phone className="w-3.5 h-3.5" /> Contact Details
                    </h4>
                    <div className="p-5 bg-slate-50/50 rounded-2xl border border-slate-100 hover:border-indigo-200 transition-colors group">
                      <p className="text-xs text-slate-400 mb-1 font-bold">Phone Number</p>
                      <p className="text-base font-black text-slate-700 group-hover:text-indigo-600 transition-colors">
                        {myApplication.phoneNumber}
                      </p>
                    </div>
                  </div>

                  {/* Vehicle Section */}
                  <div className="lg:col-span-2 space-y-4">
                    <h4 className="text-[11px] font-black text-slate-400 uppercase tracking-[0.2em] flex items-center gap-2 px-2">
                      <Car className="w-3.5 h-3.5" /> Vehicle Information
                    </h4>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="p-5 bg-slate-50/50 rounded-2xl border border-slate-100 flex items-start gap-4">
                        <div className="w-10 h-10 bg-white rounded-xl flex items-center justify-center text-slate-400 shadow-sm ring-1 ring-slate-100">
                          <CreditCard className="w-5 h-5" />
                        </div>
                        <div>
                          <p className="text-xs text-slate-400 mb-0.5 font-bold uppercase tracking-wider text-[10px]">License Plate</p>
                          <p className="text-lg font-black text-slate-700">{myApplication.vehiclePlate}</p>
                        </div>
                      </div>
                      <div className="p-5 bg-slate-50/50 rounded-2xl border border-slate-100 flex items-start gap-4">
                        <div className="w-10 h-10 bg-white rounded-xl flex items-center justify-center text-slate-400 shadow-sm ring-1 ring-slate-100">
                          <Award className="w-5 h-5" />
                        </div>
                        <div>
                          <p className="text-xs text-slate-400 mb-0.5 font-bold uppercase tracking-wider text-[10px]">Classification</p>
                          <p className="text-sm font-black text-slate-700 uppercase">{myApplication.vehicleType}</p>
                          <p className="text-[10px] text-slate-500 font-medium">Capacity: {myApplication.vehicleCapacity} Seats</p>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Experience Section */}
                  <div className="lg:col-span-3 space-y-4 mt-2">
                    <h4 className="text-[11px] font-black text-slate-400 uppercase tracking-[0.2em] flex items-center gap-2 px-2">
                      <List className="w-3.5 h-3.5" /> Driver Biography & Experience
                    </h4>
                    <div className="p-6 bg-slate-50/50 rounded-2xl border border-slate-100 relative overflow-hidden group">
                      <div className="absolute top-0 right-0 p-4 opacity-[0.05] group-hover:scale-110 transition-transform">
                        <Award className="w-16 h-16" />
                      </div>
                      <p className="text-sm text-slate-600 leading-relaxed font-medium italic relative z-10">
                        "{myApplication.experience}"
                      </p>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center py-20 text-center space-y-4">
                  <div className="w-20 h-20 bg-slate-50 rounded-3xl flex items-center justify-center text-slate-200">
                    <FileText className="w-10 h-10" />
                  </div>
                  <div className="max-w-xs">
                    <h4 className="text-lg font-black text-slate-900">Application Not Found</h4>
                    <p className="text-sm text-slate-500 font-medium">We couldn't retrieve your registration details. Please contact the administrator if you believe this is an error.</p>
                  </div>
                </div>
              )}
            </div>
          </motion.div>
        )}

        {activeTab === 'fleet' && isSuperAdmin && (
          <motion.div
            key="fleet"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            className="space-y-6"
          >
            <div className="bg-white p-6 rounded-3xl shadow-sm border border-slate-100">
              <h3 className="text-xl font-bold text-slate-800 mb-6 flex items-center gap-2">
                <Users className="w-6 h-6 text-blue-600" /> Fleet Management
              </h3>
              
              <div className="overflow-hidden rounded-2xl border border-slate-100">
                <table className="w-full text-left">
                  <thead className="bg-slate-50 text-[10px] font-black text-slate-400 uppercase tracking-wider">
                    <tr>
                      <th className="px-6 py-4">Driver Name</th>
                      <th className="px-6 py-4">Status / Expiry</th>
                      <th className="px-6 py-4">Regular Route</th>
                      <th className="px-6 py-4">Assigned Vehicle</th>
                      <th className="px-6 py-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-50">
                    {allDrivers.map(driver => {
                      const app = allApplications.find(a => a.uid === driver.id);
                      const isExpired = app?.expiryDate && new Date(app.expiryDate.toDate()) < new Date();
                      
                      return (
                        <tr key={driver.id} className="hover:bg-slate-50/50 transition-colors">
                          <td className="px-6 py-4">
                            <p className="font-bold text-slate-900">{driver.name}</p>
                            <p className="text-xs text-slate-500">{driver.phone}</p>
                          </td>
                          <td className="px-6 py-4">
                            {app?.expiryDate ? (
                              <div className="flex flex-col">
                                <span className={cn(
                                  "text-[10px] font-black uppercase",
                                  isExpired ? "text-red-500" : "text-green-600"
                                )}>
                                  {isExpired ? "Expired" : "Active"}
                                </span>
                                <span className="text-[9px] text-slate-400">
                                  Valid until: {format(app.expiryDate.toDate(), 'dd MMM yyyy')}
                                </span>
                              </div>
                            ) : (
                              <span className="text-[10px] text-slate-400 italic">No data</span>
                            )}
                          </td>
                          <td className="px-6 py-4">
                            <div className="space-y-2">
                              <div>
                                <label className="text-[8px] font-black text-slate-400 uppercase tracking-widest block mb-0.5">Destination Specialist</label>
                                <select
                                  value=""
                                  onChange={(e) => {
                                    if (e.target.value && driver.id) {
                                      handleToggleDriverDestination(driver.id, e.target.value);
                                    }
                                  }}
                                  className="text-[10px] font-bold bg-blue-50 text-blue-700 border-none rounded-lg py-1 px-2 focus:ring-0 outline-none w-full"
                                >
                                  <option value="">+ Add Specialist Route</option>
                                  {destinations.filter(d => !(driver.assignedDestinations || []).includes(d.name)).map(d => (
                                    <option key={d.id} value={d.name}>{d.name}</option>
                                  ))}
                                </select>
                                <div className="flex flex-wrap gap-1 mt-1.5">
                                  {(driver.assignedDestinations || (driver.assignedDestination ? [driver.assignedDestination] : [])).map((dest, idx) => (
                                    <span 
                                      key={idx} 
                                      className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-blue-100 text-blue-700 rounded-md text-[9px] font-bold"
                                    >
                                      {dest}
                                      <button 
                                        onClick={() => driver.id && handleToggleDriverDestination(driver.id, dest)}
                                        className="hover:bg-blue-200 rounded-full p-0.5"
                                      >
                                        <X className="w-2 h-2" />
                                      </button>
                                    </span>
                                  ))}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="px-6 py-4">
                            <select
                              value={driver.assignedVehicleId || ''}
                              onChange={(e) => driver.id && handleSetDriverVehicle(driver.id, e.target.value)}
                              className="text-[10px] font-bold bg-green-50 text-green-700 border-none rounded-lg py-1 px-2 focus:ring-0 outline-none w-full"
                            >
                              <option value="">No Vehicle</option>
                              {vehicles.map(v => (
                                <option key={v.id} value={v.id}>{v.plateNumber} ({v.type})</option>
                              ))}
                            </select>
                            {driver.assignedVehicleId && (
                                <span className="text-[9px] text-green-600 font-bold flex items-center gap-1 mt-1">
                                    <ShieldCheck className="w-2.5 h-2.5" /> Assigned
                                </span>
                            )}
                          </td>
                          <td className="px-6 py-4 text-right">
                            {app && (
                              <button 
                                onClick={() => setViewingApp(app)}
                                className="px-3 py-1.5 bg-blue-50 text-blue-600 rounded-lg text-xs font-bold hover:bg-blue-600 hover:text-white transition-all flex items-center gap-1 ml-auto"
                              >
                                <FileText className="w-3 h-3" /> Review
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Stop Duty Reason Modal */}
      <Modal
        isOpen={showStatusModal}
        onClose={() => setShowStatusModal(false)}
        title="Stop Operational Status"
        message="Please provide a brief reason for stopping your operational status today."
        type="warning"
        confirmText="Confirm Stop"
        onConfirm={() => updateStatus('inactive', statusReason)}
        showCancel={!isUpdatingStatus}
      >
        <div className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-[10px] font-black text-slate-400 uppercase px-1">Reason for Stopping</label>
            <textarea
              value={statusReason}
              onChange={(e) => setStatusReason(e.target.value)}
              placeholder="e.g., document lapse, maintenance, or off-duty..."
              className="w-full h-24 p-4 bg-slate-50 border border-slate-200 rounded-2xl text-sm font-medium focus:ring-2 focus:ring-red-500 outline-none resize-none"
              required
            />
          </div>
          <div className="p-3 bg-amber-50 rounded-xl border border-amber-100 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 text-amber-600 mt-0.5" />
            <p className="text-[10px] text-amber-700 font-medium leading-relaxed">
              Updating your status to <span className="font-bold">Inactive</span> will inform the fleet management that you are currently unavailable for new assignments.
            </p>
          </div>
        </div>
      </Modal>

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
            <div className="flex items-center gap-4 p-4 bg-blue-50 rounded-2xl border border-blue-100">
              <div className="w-12 h-12 bg-white rounded-xl flex items-center justify-center text-blue-600 shadow-sm">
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
          </div>
        )}
      </Modal>

      {/* Accept Ticket Modal with ETA Selection */}
      {acceptModalTask && (
        <Modal
          isOpen={!!acceptModalTask}
          onClose={() => setAcceptModalTask(null)}
          title="ยืนยันรับงาน (Accept Pickup Request)"
          type="success"
          showCancel={false}
          showFooter={false}
        >
          <div className="space-y-5 text-left pt-2">
            <div className="p-4 bg-emerald-50 rounded-2xl border border-emerald-100 space-y-1">
              <p className="text-[10px] font-black uppercase text-emerald-600 tracking-wider">ผู้โดยสาร (Passenger)</p>
              <h4 className="text-base font-black text-slate-800">{acceptModalTask.fullName}</h4>
              <p className="text-xs font-bold text-slate-600 flex items-center gap-1.5">
                <Phone className="w-3.5 h-3.5 text-emerald-600" /> {acceptModalTask.phoneNumber}
              </p>
              <p className="text-xs text-slate-700 mt-2 font-medium">
                <strong>จุดหมาย:</strong> {acceptModalTask.destination}
              </p>
              <p className="text-xs text-slate-700 font-medium">
                <strong>จุดรับ:</strong> {acceptModalTask.pickupPoint}
              </p>
              {acceptModalTask.location && (
                <p className="text-xs text-slate-700 font-medium font-mono">
                  <strong>GPS:</strong> {acceptModalTask.location.latitude.toFixed(5)}, {acceptModalTask.location.longitude.toFixed(5)}
                </p>
              )}
              {acceptModalTask.passengerLocationNotes && (
                <p className="text-xs text-amber-700 font-medium italic mt-1">
                  <strong>จุดสังเกต:</strong> {acceptModalTask.passengerLocationNotes}
                </p>
              )}
            </div>

            {(() => {
              const modalEta = acceptModalTask.id ? routeEtaByTaskId[acceptModalTask.id] : undefined;
              const isModalComputing = acceptModalTask.id ? !!computingEtaTaskIds[acceptModalTask.id] : false;
              return (
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-black text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                      <Clock className="w-4 h-4 text-emerald-600" /> เวลาเดินทางอัตโนมัติจาก Google Maps (Auto ETA)
                    </label>
                    <button
                      type="button"
                      onClick={async () => {
                        const coords = await refreshLocalGps();
                        if (coords && acceptModalTask) {
                          void computeTaskGoogleEta(acceptModalTask, { forceRefresh: true, originOverride: coords });
                        }
                      }}
                      disabled={isModalComputing || gpsStatus === 'locating'}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold transition-colors disabled:opacity-50"
                    >
                      <RefreshCw className={cn("w-3 h-3", (isModalComputing || gpsStatus === 'locating') && "animate-spin")} />
                      คำนวณใหม่
                    </button>
                  </div>

                  <div className="p-4 rounded-2xl bg-gradient-to-br from-indigo-50 via-white to-emerald-50 border border-emerald-200 space-y-2.5">
                    {gpsStatus === 'locating' || isModalComputing ? (
                      <div className="flex items-center gap-3 py-2">
                        <Loader2 className="w-5 h-5 text-indigo-600 animate-spin shrink-0" />
                        <div>
                          <p className="text-sm font-black text-slate-800">
                            กำลังคำนวณเส้นทางและเวลาจาก Google Maps...
                          </p>
                          <p className="text-[11px] text-slate-500">
                            อ้างอิงตำแหน่ง GPS ปัจจุบันของรถไปยังจุดรับผู้โดยสารอัตโนมัติ
                          </p>
                        </div>
                      </div>
                    ) : modalEta ? (
                      <div className="flex items-center justify-between gap-3">
                        <div className="space-y-1">
                          <div className="flex items-baseline gap-2">
                            <span className="text-2xl font-black text-emerald-700">
                              ~{modalEta.etaMinutes} นาที
                            </span>
                            {modalEta.distanceMeters > 0 && (
                              <span className="text-xs font-bold text-slate-600">
                                ({formatDistanceLabel(modalEta.distanceMeters / 1000)})
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] font-bold text-emerald-700 flex items-center gap-1">
                            <Navigation className="w-3 h-3" />
                            {modalEta.source === 'google_maps'
                              ? 'คำนวณอัตโนมัติจาก Google Maps Routes API'
                              : 'ประมาณการอัตโนมัติจากพิกัด GPS'}
                          </p>
                        </div>
                        <div className="px-2.5 py-1 rounded-xl bg-emerald-600 text-white text-[10px] font-black uppercase tracking-wider shrink-0">
                          AUTO
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-1.5">
                        <p className="text-xs font-bold text-amber-700 flex items-center gap-1.5">
                          <AlertCircle className="w-4 h-4 shrink-0" />
                          {gpsError || 'ไม่พบพิกัด GPS รถหรือพิกัดจุดรับ ระบบจะใช้เวลาประมาณการมาตรฐาน (~15 นาที)'}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          เมื่อรถเริ่มออกเดินทาง ระบบจะอัปเดตตำแหน่งและเวลาถึงบนแผนที่ผู้โดยสารอัตโนมัติ
                        </p>
                      </div>
                    )}

                    {currentLocation && (
                      <p className="text-[10px] font-mono text-slate-500 pt-1 border-t border-slate-200/70">
                        Driver GPS: {currentLocation[0].toFixed(5)}, {currentLocation[1].toFixed(5)}
                      </p>
                    )}
                  </div>

                  <p className="text-xs text-slate-500">
                    ระบบจะส่งเวลาที่คำนวณจาก Google Maps แจ้งเตือนไปยังหน้าจอของผู้โดยสารทันทีโดยไม่ต้องกรอกเอง
                  </p>
                </div>
              );
            })()}

            <div className="flex items-center gap-3 pt-4 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setAcceptModalTask(null)}
                disabled={isSubmittingResponse}
                className="flex-1 py-3 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-xl font-bold text-xs uppercase tracking-wider transition-all"
              >
                ยกเลิก (Cancel)
              </button>
              <button
                type="button"
                onClick={handleConfirmAccept}
                disabled={isSubmittingResponse}
                className="flex-1 py-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-black text-xs uppercase tracking-wider shadow-lg shadow-emerald-200 transition-all flex items-center justify-center gap-1.5"
              >
                {isSubmittingResponse ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle className="w-4 h-4" />}
                ยืนยันรับงาน (Accept & Notify)
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* Reject Ticket Modal with Reasons */}
      {rejectModalTask && (
        <Modal
          isOpen={!!rejectModalTask}
          onClose={() => setRejectModalTask(null)}
          title="ปฏิเสธงานรับผู้โดยสาร (Reject Ticket)"
          type="danger"
          showCancel={false}
          showFooter={false}
        >
          <div className="space-y-4 text-left pt-2">
            <div className="p-3 bg-red-50 rounded-xl border border-red-100 text-xs text-red-800 space-y-1">
              <p className="font-black">ผู้โดยสาร: {rejectModalTask.fullName} ({rejectModalTask.phoneNumber})</p>
              <p>จุดหมาย: {rejectModalTask.destination} | จุดรับ: {rejectModalTask.pickupPoint}</p>
              <p className="text-[11px] text-red-600">
                เมื่อปฏิเสธ ระบบจะแจ้งเตือน Admin พร้อมเหตุผลของคุณ เพื่อให้ Admin สั่งการคนขับท่านอื่นแทนทันที
              </p>
            </div>

            <div className="space-y-2">
              <label className="text-xs font-black text-slate-700 uppercase tracking-wider">
                เลือกเหตุผลในการปฏิเสธงาน (Select Reason)
              </label>
              <div className="space-y-1.5">
                {[
                  'ติดภารกิจอื่นอยู่ (Currently on another trip)',
                  'รถมีปัญหาขัดข้อง / ชำรุด (Vehicle breakdown)',
                  'การจราจรติดขัดรุนแรง ไม่สามารถไปได้ทัน (Severe traffic delay)',
                  'อยู่นอกพื้นที่ให้บริการ (Out of service area)',
                  'เวลาพักผ่อน / หมดกะงาน (Off duty / Break time)',
                  'อื่นๆ (ระบุ)'
                ].map((reason) => (
                  <label
                    key={reason}
                    className={cn(
                      "flex items-center gap-3 p-3 rounded-xl border cursor-pointer transition-all text-xs font-bold",
                      rejectReason === reason ? "bg-red-50/70 border-red-300 text-red-900" : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50"
                    )}
                  >
                    <input
                      type="radio"
                      name="rejectReason"
                      checked={rejectReason === reason}
                      onChange={() => setRejectReason(reason)}
                      className="text-red-600 focus:ring-red-500"
                    />
                    <span>{reason}</span>
                  </label>
                ))}
              </div>

              {rejectReason === 'อื่นๆ (ระบุ)' && (
                <div className="pt-2">
                  <textarea
                    required
                    rows={2}
                    value={customRejectReason}
                    onChange={(e) => setCustomRejectReason(e.target.value)}
                    placeholder="โปรดพิมพ์ระบุเหตุผลของคุณ..."
                    className="w-full p-3 rounded-xl border border-slate-200 text-xs font-medium focus:ring-2 focus:ring-red-500 outline-none"
                  />
                </div>
              )}
            </div>

            <div className="flex items-center gap-3 pt-4 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setRejectModalTask(null)}
                disabled={isSubmittingResponse}
                className="flex-1 py-3 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-xl font-bold text-xs uppercase tracking-wider transition-all"
              >
                ยกเลิก (Cancel)
              </button>
              <button
                type="button"
                onClick={handleConfirmReject}
                disabled={isSubmittingResponse}
                className="flex-1 py-3 bg-red-600 hover:bg-red-700 text-white rounded-xl font-black text-xs uppercase tracking-wider shadow-lg shadow-red-200 transition-all flex items-center justify-center gap-1.5"
              >
                {isSubmittingResponse ? <Loader2 className="w-4 h-4 animate-spin" /> : <X className="w-4 h-4" />}
                ยืนยันปฏิเสธงาน (Confirm Reject)
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* Driver Trip Plan Map, Route, Time & Rest Stop Recommendation Modal */}
      <TripPlanModal
        isOpen={Boolean(tripPlanModalTask)}
        onClose={() => setTripPlanModalTask(null)}
        registration={
          tripPlanModalTask
            ? tasks.find((t) => t.id === tripPlanModalTask.id) || tripPlanModalTask
            : null
        }
        mode="driver"
        actorName={profile.name || driverRecord?.name || profile.email}
        pickupPoints={pickupPoints}
        destinations={destinations}
      />
    </div>
  );
}
