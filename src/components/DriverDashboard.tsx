import React, { useEffect, useState, useRef } from 'react';
import { collection, query, where, onSnapshot, doc, updateDoc, setDoc, serverTimestamp, orderBy } from 'firebase/firestore';
import { db, auth } from '../firebase';
import { Registration, DriverLocation, UserProfile, Driver, PickupPoint, DriverApplication, Vehicle, DestinationBase } from '../types';
import { MapPin, Navigation, Calendar, List, Play, Square, Loader2, CheckCircle, Clock, Phone, User, Map as MapIcon, ChevronRight, Car, Users, FileText, Trash2, Mail, ShieldCheck, CreditCard, Award, Power, AlertCircle, Bell, Save, X, Edit2, Search, ChevronDown, Sparkles } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { cn, handleFirestoreError, OperationType, logAction } from '../lib/utils';
import { MapContainer, TileLayer, Marker, Popup, useMap } from 'react-leaflet';
import L from 'leaflet';
import { format, isToday, isTomorrow, parseISO } from 'date-fns';
import Modal from './Modal';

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
  const superAdmins = ["nitislb@gmail.com", "sirimonsuwanno@gmail.com", "natnicha.b43@gmail.com", "natnichab43@gmail.com", "muay280243@gmail.com"];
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
  const [activeTab, setActiveTab] = useState<'tasks' | 'tomorrow' | 'calendar' | 'map' | 'profile' | 'fleet'>('tasks');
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
  const [viewingApp, setViewingApp] = useState<DriverApplication | null>(null);
  const [isTripActive, setIsTripActive] = useState(false);
  const [isQuotaExceededInternal, setIsQuotaExceededInternal] = useState(false);
  const isQuotaExceeded = isQuotaExceededProp || isQuotaExceededInternal;
  const heartbeatInterval = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    const handleQuota = () => {
      setIsQuotaExceededInternal(true);
      stopHeartbeat();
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
          let changedFields = [];
          if (prev.pickupPoint !== task.pickupPoint) changedFields.push('Pickup Point');
          if (prev.destination !== task.destination) changedFields.push('Destination');
          if (prev.pickupTime !== task.pickupTime) changedFields.push('Pickup Time');
          if (prev.status !== task.status) changedFields.push('Status');

          if (changedFields.length > 0) {
            const msg = `Plan updated: ${changedFields.join(', ')}`;
            setNotifications(prev => [{
              id: Math.random().toString(),
              message: msg,
              taskName: task.fullName,
              time: new Date()
            }, ...prev].slice(0, 5));
            
            // Audio alert if it's not the initial load
            try {
              const audio = new Audio('https://assets.mixkit.co/active_storage/sfx/2358/2358-preview.mp3');
              audio.play().catch(() => {});
            } catch (e) {}
          }
        }
        if (task.id) lastTasksRef.current[task.id] = task;
      });

      setTasks(data);
      setLoading(false);
    }, (err) => {
      console.error("Firestore Load Error:", err);
      handleFirestoreError(err, OperationType.GET, 'registrations');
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

  // Heartbeat logic
  useEffect(() => {
    if (isTripActive) {
      startHeartbeat();
    } else {
      stopHeartbeat();
    }
    return () => stopHeartbeat();
  }, [isTripActive]);

  const startHeartbeat = () => {
    updateLocation();
    // Use 5 mins for active trip, 30 mins for idle online status to save write quota
    const interval = isTripActive ? 300000 : 1800000;
    heartbeatInterval.current = setInterval(updateLocation, interval);
  };

  const stopHeartbeat = () => {
    if (heartbeatInterval.current) {
      clearInterval(heartbeatInterval.current);
      heartbeatInterval.current = null;
    }
    // Update status to offline when trip ends
    if (effectiveDriverId && !isQuotaExceeded) {
      setDoc(doc(db, 'driverLocations', effectiveDriverId), {
        status: 'offline',
        lastUpdate: serverTimestamp()
      }, { merge: true }).catch(console.error);
    }
  };

  const updateLocation = () => {
    if (!navigator.geolocation || isQuotaExceeded) return;

    navigator.geolocation.getCurrentPosition(
      async (position) => {
        const { latitude, longitude } = position.coords;
        setCurrentLocation([latitude, longitude]);

        if (effectiveDriverId && !isQuotaExceeded) {
          try {
            await setDoc(doc(db, 'driverLocations', effectiveDriverId), {
              driverId: effectiveDriverId,
              driverName: profile.name || profile.email.split('@')[0],
              lat: latitude,
              lng: longitude,
              lastUpdate: serverTimestamp(),
              status: isTripActive ? 'on_trip' : 'online'
            }, { merge: true });
          } catch (err) {
            console.error("Error updating location:", err);
          }
        }
      },
      (err) => console.error("Geolocation error:", err),
      { enableHighAccuracy: true }
    );
  };

  const handleStartTrip = () => {
    if (isQuotaExceeded) return;
    setIsTripActive(true);
    logAction('Start Trip', 'fleet', `Driver ${profile.name} started a trip for ${todayTasks.length} passengers`);
    // Update all today's assigned tasks to 'en_route'
    todayTasks.forEach(task => {
      if (task.id) {
        updateDoc(doc(db, 'registrations', task.id), { status: 'en_route' })
          .catch(err => handleFirestoreError(err, OperationType.UPDATE, `registrations/${task.id}`));
      }
    });
  };

  const handleEndTrip = () => {
    if (isQuotaExceeded) return;
    setIsTripActive(false);
    logAction('End Trip', 'fleet', `Driver ${profile.name} ended their active trip`);
    // Optionally update tasks to 'completed' if they were en_route
    const activeTasks = tasks.filter(t => t.status === 'en_route');
    activeTasks.forEach(task => {
      if (task.id) {
        updateDoc(doc(db, 'registrations', task.id), { 
          status: 'completed',
          completedAt: serverTimestamp()
        }).catch(err => handleFirestoreError(err, OperationType.UPDATE, `registrations/${task.id}`));
      }
    });
  };

  const handlePickup = async (taskId: string) => {
    if (isQuotaExceeded) return;
    try {
      await updateDoc(doc(db, 'registrations', taskId), {
        status: 'en_route',
        pickedUpAt: serverTimestamp()
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `registrations/${taskId}`);
    }
  };

  const handleCompleteTask = async (taskId: string) => {
    if (isQuotaExceeded) return;
    try {
      await updateDoc(doc(db, 'registrations', taskId), {
        status: 'completed',
        completedAt: serverTimestamp()
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `registrations/${taskId}`);
    }
  };

  // Use useMemo for heavy filtering and sorting to prevent lagging UI
  const { todayTasks, tomorrowTasks, upcomingTasks } = React.useMemo(() => {
    // 1. Sort all tasks by date in memory
    const sorted = [...tasks].sort((a, b) => {
      const dateA = a.travelDate || '';
      const dateB = b.travelDate || '';
      if (dateA !== dateB) return dateA.localeCompare(dateB);
      return (a.pickupTime || '').localeCompare(b.pickupTime || '');
    });

    // 2. Filter into categories
    const today = sorted.filter(t => isToday(parseISO(t.travelDate)));
    const tomorrow = sorted.filter(t => isTomorrow(parseISO(t.travelDate)));
    const upcoming = sorted.filter(t => !isToday(parseISO(t.travelDate)) && !isTomorrow(parseISO(t.travelDate))).slice(0, 20); // Limit to 20 for performance

    return { todayTasks: today, tomorrowTasks: tomorrow, upcomingTasks: upcoming };
  }, [tasks]);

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
    try {
      await updateDoc(doc(db, 'registrations', taskId), {
        ...editValues,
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
    <div className="w-full max-w-[1200px] space-y-6 pb-24">
      {/* Header Card */}
      <div className="bg-white p-8 rounded-[2rem] shadow-sm border border-slate-100 flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div className="flex items-center gap-6">
          <div className="w-20 h-20 bg-blue-100 rounded-3xl flex items-center justify-center text-blue-600 shadow-inner">
            <Navigation className={cn("w-10 h-10", isTripActive && "animate-pulse")} />
          </div>
          <div>
            <h2 className="text-3xl font-black text-slate-900 tracking-tight">Driver Dashboard</h2>
            <div className="flex items-center gap-4 mt-1">
              <p className="text-slate-500 font-bold flex items-center gap-2 text-sm">
                <span className={cn("w-2.5 h-2.5 rounded-full", isTripActive ? "bg-green-500 animate-ping" : "bg-slate-300")} />
                {isTripActive ? "Trip in Progress" : "Ready for Duty"}
              </p>
              {driverRecord && (
                <div className="flex items-center gap-2 px-3 py-1 bg-slate-50 rounded-full border border-slate-100">
                  <span className={cn(
                    "w-2 h-2 rounded-full",
                    driverRecord.status === 'active' ? "bg-emerald-500" : "bg-red-500"
                  )} />
                  <span className="text-xs font-black uppercase tracking-widest text-slate-400">
                    {driverRecord.status === 'active' ? 'Active' : 'Inactive'}
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>
        
        <div className="flex gap-2 items-center">
          {/* Notification Bell */}
          <div className="relative mr-2">
            <button
              onClick={() => setShowNotifications(!showNotifications)}
              className={cn(
                "p-4 rounded-2xl transition-all border border-slate-100 relative",
                notifications.length > 0 ? "bg-amber-50 text-amber-600 border-amber-100" : "bg-slate-50 text-slate-400"
              )}
            >
              <Bell className={cn("w-5 h-5", notifications.length > 0 && "animate-bounce")} />
              {notifications.length > 0 && (
                <span className="absolute top-2 right-2 w-4 h-4 bg-red-500 text-white text-[10px] font-black rounded-full flex items-center justify-center border-2 border-white">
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
                  className="absolute right-0 mt-2 w-72 bg-white rounded-2xl shadow-2xl border border-slate-100 z-50 overflow-hidden"
                >
                  <div className="p-4 bg-slate-50 border-b border-slate-100 flex justify-between items-center">
                    <span className="text-sm font-black uppercase tracking-widest text-slate-500">Notifications</span>
                    <button onClick={() => setNotifications([])} className="text-xs font-bold text-blue-600 hover:underline">Clear all</button>
                  </div>
                  <div className="max-h-80 overflow-y-auto">
                    {notifications.length === 0 ? (
                      <div className="p-8 text-center text-slate-400 text-sm italic">No new alerts</div>
                    ) : (
                      notifications.map(n => (
                        <div key={n.id} className="p-5 border-b border-slate-50 hover:bg-slate-50 transition-colors">
                          <p className="text-xs font-black text-blue-600 uppercase mb-1">{n.taskName}</p>
                          <p className="text-base text-slate-700 font-medium">{n.message}</p>
                          <p className="text-sm text-slate-400 mt-2">{format(n.time, 'HH:mm:ss')}</p>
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
                "flex items-center justify-center gap-2 px-6 py-4 rounded-2xl font-black text-xs uppercase tracking-widest transition-all shadow-lg",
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
            className="p-4 bg-slate-50 text-slate-400 rounded-2xl hover:bg-slate-100 transition-all border border-slate-100"
            title="Refresh Data"
          >
            <Clock className="w-5 h-5" />
          </button>
          {!isTripActive ? (
            <button
              onClick={handleStartTrip}
              className="flex-1 md:flex-none flex items-center justify-center gap-2 px-8 py-4 bg-green-600 text-white rounded-2xl font-bold shadow-lg shadow-green-100 hover:bg-green-700 transition-all"
            >
              <Play className="w-5 h-5" /> Start Trip
            </button>
          ) : (
            <button
              onClick={handleEndTrip}
              className="flex-1 md:flex-none flex items-center justify-center gap-2 px-8 py-4 bg-red-600 text-white rounded-2xl font-bold shadow-lg shadow-red-100 hover:bg-red-700 transition-all"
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

      {/* Tabs */}
          <div className="flex bg-white p-1.5 rounded-2xl shadow-sm border border-slate-100 overflow-x-auto thin-scrollbar">
        {[
          { id: 'tasks', label: 'Today', icon: List },
          { id: 'tomorrow', label: 'Tomorrow', icon: Calendar },
          { id: 'map', label: 'Live Map', icon: MapIcon },
          { id: 'profile', label: 'My Profile', icon: User },
          ...(isSuperAdmin ? [{ id: 'fleet', label: 'Fleet Management', icon: Users }] : []),
        ].map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id as any)}
            className={cn(
              "flex-1 flex items-center justify-center gap-2 px-8 py-4 rounded-xl text-base font-black transition-all whitespace-nowrap",
              activeTab === tab.id 
                ? "bg-blue-600 text-white shadow-xl shadow-blue-100 scale-105 z-10" 
                : "text-slate-500 hover:text-slate-700 hover:bg-slate-50"
            )}
          >
            <tab.icon className="w-5 h-5" />
            {tab.label}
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
            <h3 className="text-lg font-bold text-slate-800 px-2">Assignments for Today</h3>
            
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

            {todayTasks.length > 0 ? (
              todayTasks.map((task) => (
                <div key={task.id} className="bg-white p-5 rounded-3xl shadow-sm border border-slate-100 hover:shadow-md transition-all group">
                  <div className="flex justify-between items-start mb-4">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 bg-slate-100 rounded-xl flex items-center justify-center text-slate-600">
                        <User className="w-5 h-5" />
                      </div>
                      <div>
                        <h4 className="font-bold text-slate-900">{task.fullName}</h4>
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
                          "bg-slate-100 text-slate-500"
                        )}>
                          {task.status === 'en_route' ? (task.pickedUpAt ? 'On Board' : 'En Route') : task.status}
                        </span>
                      </div>
                      {task.status === 'en_route' && (
                        <span className="text-[9px] font-bold text-blue-500 animate-pulse">
                          {task.pickedUpAt ? 'Heading to Destination' : 'Heading to Pickup'}
                        </span>
                      )}
                    </div>
                  </div>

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
          ))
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
                    <span className="px-3 py-1 bg-indigo-50 text-indigo-600 rounded-full text-[10px] font-black uppercase tracking-wider">
                      Scheduled
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div className="bg-slate-50 p-3 rounded-2xl">
                      <p className="text-[10px] font-bold text-slate-400 uppercase mb-1">Pickup Point</p>
                      <p className="text-sm font-bold text-slate-700">{task.pickupPoint}</p>
                      <p className="text-xs text-indigo-600 font-bold mt-1">{task.pickupTime}</p>
                    </div>
                    <div className="bg-slate-50 p-3 rounded-2xl">
                      <p className="text-[10px] font-bold text-slate-400 uppercase mb-1">Destination</p>
                      <p className="text-sm font-bold text-slate-700">{task.destination}</p>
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

        {activeTab === 'map' && (
          <motion.div
            key="map"
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.95 }}
            className="h-[500px] rounded-3xl overflow-hidden shadow-xl border-4 border-white relative"
          >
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
                        <p className="text-xs text-slate-500">Status: {isTripActive ? 'On Trip' : 'Online'}</p>
                      </div>
                    </Popup>
                  </Marker>
                </>
              )}
              {/* Show Pickup Points for today's tasks */}
              {todayTasks.map(task => {
                const point = pickupPoints.find(p => p.name === task.pickupPoint);
                if (!point) return null;
                
                return (
                  <Marker key={task.id} position={[point.lat, point.lng]} icon={PickupIcon}>
                    <Popup>
                      <div className="text-center p-1">
                        <p className="font-bold text-indigo-600">{task.fullName}</p>
                        <p className="text-[10px] text-slate-500">{task.pickupPoint}</p>
                        <p className="text-[10px] font-black text-blue-600">{task.pickupTime}</p>
                        <p className="text-[9px] uppercase font-bold text-slate-400 mt-1">{task.status}</p>
                      </div>
                    </Popup>
                  </Marker>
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
    </div>
  );
}
