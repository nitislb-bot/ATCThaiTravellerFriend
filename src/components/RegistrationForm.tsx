import React, { useState, useEffect, useRef } from 'react';
import { useForm } from 'react-hook-form';
import { collection, addDoc, serverTimestamp, query, where, onSnapshot, updateDoc, doc, getDoc, orderBy, limit } from 'firebase/firestore';
import { db, auth } from '../firebase';
import { MapPin, Phone, User, CheckCircle2, Loader2, Calendar, Ticket, Clock, AlertCircle, CheckCircle, Map as MapIcon, Share2, Users, ShieldCheck } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { cn, handleFirestoreError, OperationType, logAction } from '../lib/utils';
import { Registration, PickupPoint, Driver, Vehicle, DestinationBase, DriverLocation, DriverApplication, UserProfile } from '../types';
import { onAuthStateChanged, GoogleAuthProvider, signInWithPopup } from 'firebase/auth';
import { format } from 'date-fns';
import { th } from 'date-fns/locale';
import { MapContainer, TileLayer, Marker, Popup, useMap } from 'react-leaflet';
import L from 'leaflet';
import Modal from './Modal';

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

L.Marker.prototype.options.icon = DefaultIcon;

// Custom icon for Pickup Points
const PickupIcon = L.divIcon({
  className: 'custom-div-icon',
  html: `<div style="background-color: #4f46e5; width: 24px; height: 24px; border-radius: 50%; border: 2px solid white; box-shadow: 0 2px 4px rgba(0,0,0,0.3); display: flex; items-center; justify-content: center; color: white;"><svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/></svg></div>`,
  iconSize: [24, 24],
  iconAnchor: [12, 24]
});

const DestinationIcon = L.divIcon({
  className: 'dest-icon',
  html: `<div style="background-color: #ef4444; width: 24px; height: 24px; border-radius: 50%; border: 2px solid white; box-shadow: 0 2px 4px rgba(0,0,0,0.3); display: flex; items-center; justify-content: center; color: white;"><svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"/><line x1="9" y1="3" x2="9" y2="21"/></svg></div>`,
  iconSize: [24, 24],
  iconAnchor: [12, 24]
});

const DriverCarIcon = L.divIcon({
  className: 'driver-car-icon',
  html: `<div style="background-color: #3b82f6; width: 30px; height: 30px; border-radius: 50%; border: 2px solid white; box-shadow: 0 4px 6px rgba(0,0,0,0.2); display: flex; align-items: center; justify-content: center; color: white; transition: all 0.3s ease;">
    <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-1.1 0-2 .9-2 2v7c0 1.1.9 2 2 2h10"/><circle cx="7" cy="17" r="2"/><circle cx="17" cy="17" r="2"/></svg>
  </div>`,
  iconSize: [30, 30],
  iconAnchor: [15, 15]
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

interface FormData {
  fullName: string;
  phoneNumber: string;
  destination: string;
  travelDate: string;
  pickupPoint: string;
}

import { DESTINATIONS } from '../constants';

export default function RegistrationForm({ isQuotaExceeded: isQuotaExceededProp }: { isQuotaExceeded?: boolean }) {
  const [activeTab, setActiveTab] = useState<'form' | 'tickets'>('form');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const isSubmittingRef = useRef(false);
  const [isQuotaExceededInternal, setIsQuotaExceededInternal] = useState(false);
  const isQuotaExceeded = isQuotaExceededProp || isQuotaExceededInternal;
  const [isSuccess, setIsSuccess] = useState(false);
  const [myTickets, setMyTickets] = useState<Registration[]>([]);
  const [pickupPoints, setPickupPoints] = useState<PickupPoint[]>([]);
  const [destinations, setDestinations] = useState<DestinationBase[]>([]);
  const [driverLocations, setDriverLocations] = useState<DriverLocation[]>([]);
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);

  const [currentUser, setCurrentUser] = useState<any>(null);
  const [modal, setModal] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    type?: 'danger' | 'info' | 'success' | 'warning';
  }>({
    isOpen: false,
    title: '',
    message: '',
    type: 'info'
  });

  const showAlert = (title: string, message: string, type: 'danger' | 'info' | 'success' | 'warning' = 'info') => {
    setModal({ isOpen: true, title, message, type });
  };

  useEffect(() => {
    const unsubscribeAuth = onAuthStateChanged(auth, (user) => {
      setCurrentUser(user);
    });
    return () => unsubscribeAuth();
  }, []);

  useEffect(() => {
    if (!currentUser?.uid) {
      setUserProfile(null);
      return;
    }
    const unsubProfile = onSnapshot(doc(db, 'userProfiles', currentUser.uid), (docSnap) => {
      if (docSnap.exists()) {
        setUserProfile(docSnap.data() as UserProfile);
      }
    }, (error) => {
      handleFirestoreError(error, OperationType.GET, `userProfiles/${currentUser.uid}`);
    });
    return () => unsubProfile();
  }, [currentUser]);

  useEffect(() => {
    // Fetch Pickup Points (Public)
    const qPoints = query(collection(db, 'pickupPoints'));
    const unsubPoints = onSnapshot(qPoints, (snapshot) => {
      const data = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      })) as PickupPoint[];
      setPickupPoints(data);
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, 'pickupPoints');
    });

    // Fetch Destinations (Public)
    const qDestinations = query(collection(db, 'destinations'));
    const unsubDestinations = onSnapshot(qDestinations, (snapshot) => {
      const data = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      })) as DestinationBase[];
      setDestinations(data);
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, 'destinations');
    });

    // Fetch Drivers (needed for auto-assignment specialists)
    const unsubDrivers = onSnapshot(collection(db, 'drivers'), (snapshot) => {
      setDrivers(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })) as Driver[]);
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, 'drivers');
    });

    // Fetch Vehicles (needed for auto-assignment)
    const unsubVehicles = onSnapshot(collection(db, 'vehicles'), (snapshot) => {
      setVehicles(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })) as Vehicle[]);
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, 'vehicles');
    });

    return () => {
      unsubPoints();
      unsubDestinations();
      unsubDrivers();
      unsubVehicles();
    };
  }, []);

  useEffect(() => {
    if (!currentUser) {
      setDriverLocations([]);
      return;
    }
    // Fetch Driver Locations (Authenticated Users Only)
    const qLocations = query(collection(db, 'driverLocations'));
    const unsubLocations = onSnapshot(qLocations, (snapshot) => {
      const data = snapshot.docs.map(doc => ({
        ...doc.data()
      })) as unknown as DriverLocation[];
      setDriverLocations(data);
    }, (error) => {
      // Gracefully handle permission denied for guest users or pending users
      if (error.code !== 'permission-denied') {
        handleFirestoreError(error, OperationType.LIST, 'driverLocations');
      }
    });

    return () => unsubLocations();
  }, [currentUser]);

  useEffect(() => {
    if (!currentUser) {
      setMyTickets([]);
      return;
    }
    const q = query(
      collection(db, 'registrations'), 
      where('uid', '==', currentUser.uid),
      orderBy('createdAt', 'desc'),
      limit(50)
    );
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const data = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })) as Registration[];
      setMyTickets(data);
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, 'registrations');
    });

    return () => {
      unsubscribe();
    };
  }, [currentUser]);

  useEffect(() => {
    const handleQuota = () => setIsQuotaExceededInternal(true);
    window.addEventListener('firestore-quota-exceeded', handleQuota);
    return () => window.removeEventListener('firestore-quota-exceeded', handleQuota);
  }, []);

  const { register, handleSubmit, formState: { errors }, reset, watch } = useForm<FormData>({
    defaultValues: {
      destination: 'SLB HIB base'
    }
  });

  const travelDate = watch('travelDate');

  const onSubmit = async (data: FormData) => {
    if (!currentUser || isQuotaExceeded) {
      if (!currentUser) handleLogin();
      return;
    }

    // 24-hour advance booking check
    const travelDateTime = new Date(data.travelDate).getTime();
    const now = new Date().getTime();
    const twentyFourHoursInMs = 24 * 60 * 60 * 1000;
    const isLate = travelDateTime - now < twentyFourHoursInMs;

    setIsSubmitting(true);
    isSubmittingRef.current = true;
    
    // Create a timeout to prevent infinite loading if Firestore retries on quota
    const submissionTimeout = setTimeout(() => {
      if (isSubmittingRef.current) {
        setIsSubmitting(false);
        isSubmittingRef.current = false;
        showAlert(
          'Submission Taking Longer Than Expected',
          'การส่งข้อมูลใช้เวลานานเกินไป อาจเกิดจากปริมาณการใช้งานระบบถึงขีดจำกัดสูงสุด (Submission is slow, possibly due to quota limits). หากรอนานเกิน 20 วินาที โปรดรีเฟรชหน้าจอ (Please refresh if this persists.)',
          'warning'
        );
      }
    }, 20000);
    
    let driverId = null;
    let driverName = null;
    let driverPhone = null;
    let vehicleAssigned = isLate ? 'Auto Rejected (Late Booking)' : 'Pending Assignment';

    if (!isLate) {
      const point = pickupPoints.find(p => p.name === data.pickupPoint);
      let targetDriverId = point?.destinationDefaults?.[data.destination] || point?.defaultDriverId;
      
      // Check if target is active
      if (targetDriverId) {
        const d = drivers.find(drv => drv.id === targetDriverId);
        if (!d || d.status !== 'active') {
          targetDriverId = null; // System fallback
        }
      }

      // Specialist fallback
      if (!targetDriverId) {
        const specialist = drivers.find(d => d.assignedDestination === data.destination && d.status === 'active');
        if (specialist) {
          targetDriverId = specialist.id;
        }
      }

      if (targetDriverId) {
        const drv = drivers.find(d => d.id === targetDriverId);
        if (drv) {
          driverId = targetDriverId;
          driverName = drv.name;
          driverPhone = drv.phone;
          
          if (drv.assignedVehicleId) {
            const v = vehicles.find(veh => veh.id === drv.assignedVehicleId);
            if (v) vehicleAssigned = `${v.plateNumber} (${v.type})`;
          }
        }
      }
    }

    try {
      await addDoc(collection(db, 'registrations'), {
        ...data,
        uid: currentUser.uid,
        status: isLate ? 'rejected' : 'pending',
        vehicleAssigned,
        driverId,
        driverName,
        driverPhone,
        priority: userProfile?.priority || 0,
        createdAt: serverTimestamp()
      });
      
      clearTimeout(submissionTimeout);
      isSubmittingRef.current = false;
      logAction(isLate ? 'Late Ticket Attempt' : 'New Ticket Registration', 'registrations', `${data.fullName} to ${data.destination} on ${data.travelDate}`, data.fullName);
      
      if (isLate) {
        showAlert('Late Booking', 'คำขอของคุณถูกปฏิเสธโดยอัตโนมัติเนื่องจากจองล่วงหน้าน้อยกว่า 24 ชม. (Your request was automatically rejected due to late booking < 24h)', 'danger');
      } else {
        setIsSuccess(true);
        reset();
      }
      setActiveTab('tickets');
    } catch (error: any) {
      clearTimeout(submissionTimeout);
      isSubmittingRef.current = false;
      if (String(error).includes('resource-exhausted') || error?.code === 'resource-exhausted') {
        setIsQuotaExceededInternal(true);
        showAlert(
          'Quota Exceeded / โควต้าเต็ม',
          'ขณะนี้โควต้าการจองรถของวันนี้เต็มแล้ว (Daily quota limit reached). ระบบจะทำการรีเซ็ตโควต้าในวันพรุ่งนี้เวลา 14:00 น. ขออภัยในความไม่สะดวก หากเร่งด่วนโปรดติดต่อเจ้าหน้าที่ขนส่งโดยตรง (Please contact transport staff directly for urgent cases.)',
          'danger'
        );
      } else {
        handleFirestoreError(error, OperationType.CREATE, 'registrations');
      }
    } finally {
      setIsSubmitting(false);
      isSubmittingRef.current = false;
    }
  };

  const handleAcknowledge = async (ticketId: string) => {
    if (isQuotaExceeded) return;
    try {
      await updateDoc(doc(db, 'registrations', ticketId), {
        status: 'acknowledged'
      });
      logAction('Acknowledge Ticket', `registrations/${ticketId}`, 'Passenger acknowledged travel plan');
    } catch (error: any) {
      if (String(error).includes('resource-exhausted') || error?.code === 'resource-exhausted') {
        showAlert('Quota Limit', 'ไม่สามารถกดยืนยันได้เนื่องจากโควต้าการเขียนข้อมูลของระบบเต็มแล้ว โปรดลองใหม่ภายหลัง (System quota limit reached. Please try again later.)', 'warning');
      } else {
        handleFirestoreError(error, OperationType.UPDATE, `registrations/${ticketId}`);
      }
    }
  };

  const handleLogin = async () => {
    const provider = new GoogleAuthProvider();
    try {
      await signInWithPopup(auth, provider);
    } catch (error: any) {
      console.error('Detailed Login Error:', error);
      const errorCode = error.code || 'unknown';
      const errorMessage = error.message || 'No detailed message provided';
      
      if (errorCode === 'auth/popup-blocked') {
        showAlert(
          'Popup Blocked', 
          'เบราว์เซอร์ของคุณบล็อกหน้าต่างเข้าสู่ระบบ โปรดอนุญาตป๊อปอัพ หรือคลิกปุ่ม "Open in new tab" ที่มุมขวาบนเพื่อใช้งาน (Your browser blocked the login popup. Please allow popups or click "Open in new tab" in the top right corner.)', 
          'warning'
        );
      } else if (errorCode === 'auth/unauthorized-domain') {
        showAlert(
          'Unauthorized Domain',
          `โดเมนนี้ (${window.location.hostname}) ยังไม่ได้รับการอนุญาตใน Firebase Console โปรดเพิ่มโดเมนนี้ในจุด "Authorized domains" ของ Firebase Authentication (This domain is not authorized in Firebase. Please add it to Authorized domains in Firebase Console.)`,
          'danger'
        );
      } else if (errorCode === 'resource-exhausted' || String(error).includes('resource-exhausted')) {
        showAlert(
          'Quota Exceeded / โควต้าเต็ม',
          'ระบบไม่สามารถเข้าสู่ระบบได้ในขณะนี้เนื่องจากจำนวนผู้เข้าใช้งานถึงขีดจำกัดโควต้าฟรีของวันนี้แล้ว โปรดลองอีกครั้งในวันพรุ่งนี้ (Daily free-tier quota reached. Please try again tomorrow.)',
          'danger'
        );
      } else {
        showAlert('Login Failed', `ไม่สามารถเข้าสู่ระบบได้: ${errorMessage} [Code: ${errorCode}]`, 'danger');
      }
    }
  };

  if (isSuccess) {
    return (
      <motion.div 
        initial={{ opacity: 0, scale: 0.9 }}
        animate={{ opacity: 1, scale: 1 }}
        className="flex flex-col items-center justify-center p-8 bg-white rounded-2xl shadow-xl border border-green-100 text-center"
      >
        <div className="w-20 h-20 bg-green-100 rounded-full flex items-center justify-center mb-6">
          <CheckCircle2 className="w-12 h-12 text-green-600" />
        </div>
        <h2 className="text-2xl font-bold text-gray-900 mb-2">ลงทะเบียนสำเร็จ!</h2>
        <p className="text-gray-600 mb-8">ข้อมูลของคุณถูกส่งไปยังฝ่ายขนส่ง Base HIB Hatyai เรียบร้อยแล้ว</p>
        <button 
          onClick={() => setIsSuccess(false)}
          className="px-6 py-3 bg-indigo-600 text-white font-semibold rounded-xl hover:bg-indigo-700 transition-colors"
        >
          ลงทะเบียนเพิ่ม
        </button>
      </motion.div>
    );
  }

  return (
    <motion.div 
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className="w-full max-w-2xl lg:max-w-5xl bg-white rounded-2xl shadow-2xl overflow-hidden border border-gray-100"
    >
      <div className="bg-indigo-600 p-8 lg:p-10 text-white relative overflow-hidden">
        <div className="flex flex-col relative z-10">
          <h1 className="text-3xl lg:text-4xl font-black tracking-tight leading-none">SBS Transportation support</h1>
          <p className="text-xs lg:text-sm font-bold text-indigo-200 uppercase tracking-widest mt-2">Logistics System</p>
        </div>
        <p className="text-indigo-100 mt-2 relative z-10 text-sm lg:text-base opacity-90">Employee Transportation Support System</p>
        <button 
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(window.location.origin);
              alert("Link copied! Share this with other employees.");
            } catch (err) {
              console.error(err);
            }
          }}
          className="absolute top-8 right-8 p-2 bg-indigo-500/30 hover:bg-indigo-500/50 rounded-xl transition-all border border-indigo-400/30"
          title="Share Link"
        >
          <Share2 className="w-5 h-5" />
        </button>
      </div>

      <div className="flex border-b border-gray-100">
        <button 
          onClick={() => setActiveTab('form')}
          className={cn(
            "flex-1 py-5 font-bold text-sm lg:text-base transition-all border-b-2",
            activeTab === 'form' ? "border-indigo-600 text-indigo-600" : "border-transparent text-gray-400 hover:text-gray-600"
          )}
        >
          <div className="flex items-center justify-center gap-3">
            <Calendar className="w-5 h-5" /> จองการเดินทาง (Book Trip)
          </div>
        </button>
        <button 
          onClick={() => setActiveTab('tickets')}
          className={cn(
            "flex-1 py-5 font-bold text-sm lg:text-base transition-all border-b-2",
            activeTab === 'tickets' ? "border-indigo-600 text-indigo-600" : "border-transparent text-gray-400 hover:text-gray-600"
          )}
        >
          <div className="flex items-center justify-center gap-3">
            <Ticket className="w-5 h-5" /> ตั๋วของฉัน (My Tickets)
            {myTickets.filter(t => t.status === 'verified').length > 0 && (
              <span className="w-2.5 h-2.5 bg-red-500 rounded-full animate-pulse" />
            )}
          </div>
        </button>
      </div>

      {activeTab === 'form' ? (
        <form onSubmit={handleSubmit(onSubmit)} className="p-8 lg:p-12 space-y-8">
        {!currentUser && (
          <div className="p-5 bg-orange-50 border border-orange-100 rounded-2xl flex items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <AlertCircle className="w-6 h-6 text-orange-500 shrink-0" />
              <div className="space-y-1">
                <p className="text-sm text-orange-800 font-bold">
                  กรุณาเข้าสู่ระบบ (Sign-in Required)
                </p>
                <p className="text-xs text-orange-600 leading-relaxed max-w-md">
                  โปรดเข้าสู่ระบบเพื่อจองการเดินทางและดูตั๋วของคุณ หากหน้าต่างไม่ปรากฏเนื่องจากป๊อปอัพถูกบล็อก โปรดคลิก [Open in New Tab]
                </p>
              </div>
            </div>
            <button 
              type="button"
              onClick={handleLogin}
              className="px-6 py-2.5 bg-indigo-600 text-white rounded-xl text-sm font-bold hover:bg-indigo-700 transition-all shadow-lg shadow-indigo-100 shrink-0"
            >
              Sign In
            </button>
          </div>
        )}
        
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-x-10 gap-y-8">
          {/* Left Column: Essential Data */}
          <div className="space-y-8">
            <div className="space-y-2">
              <label className="text-xs font-black text-slate-500 uppercase tracking-widest flex items-center gap-2">
                <User className="w-4 h-4 text-indigo-500" /> ชื่อ-นามสกุล (Full Name)
              </label>
              <input
                {...register('fullName', { required: 'กรุณากรอกชื่อ-นามสกุล' })}
                className={cn(
                  "w-full px-5 py-4 rounded-xl border border-slate-200 bg-slate-50/50 focus:ring-2 focus:ring-indigo-500 focus:border-transparent outline-none transition-all font-medium",
                  errors.fullName && "border-red-500 bg-red-50"
                )}
                placeholder="Ex. Somchai Jaidee"
              />
              {errors.fullName && <p className="text-xs text-red-500 font-bold">{errors.fullName.message}</p>}
            </div>

            <div className="space-y-2">
              <label className="text-xs font-black text-slate-500 uppercase tracking-widest flex items-center gap-2">
                <Phone className="w-4 h-4 text-indigo-500" /> เบอร์โทรศัพท์ (Contact Phone)
              </label>
              <input
                {...register('phoneNumber', { 
                  required: 'กรุณากรอกเบอร์โทรศัพท์',
                  pattern: { value: /^[0-9]{10}$/, message: 'เบอร์โทรศัพท์ต้องเป็นตัวเลข 10 หลัก' }
                })}
                className={cn(
                  "w-full px-5 py-4 rounded-xl border border-slate-200 bg-slate-50/50 focus:ring-2 focus:ring-indigo-500 focus:border-transparent outline-none transition-all font-medium",
                  errors.phoneNumber && "border-red-500 bg-red-50"
                )}
                placeholder="081XXXXXXX"
              />
              {errors.phoneNumber && <p className="text-xs text-red-500 font-bold">{errors.phoneNumber.message}</p>}
            </div>

            <div className="p-5 bg-indigo-50/50 border border-indigo-100 rounded-2xl space-y-3">
              <div className="space-y-1">
                <h4 className="text-[10px] font-black text-indigo-600 uppercase tracking-widest flex items-center gap-2">
                  <AlertCircle className="w-3 h-3" /> Booking Guideline
                </h4>
                <p className="text-[11px] text-indigo-700 font-semibold leading-relaxed">
                  กรุณาจองล่วงหน้าอย่างน้อย 24 ชม. เพื่อให้เจ้าหน้าที่จัดสายรถได้อย่างมีประสิทธิภาพ (Please book at least 24 hours in advance)
                </p>
              </div>
              <div className="pt-2 border-t border-indigo-100 space-y-1">
                <h4 className="text-[10px] font-black text-amber-600 uppercase tracking-widest flex items-center gap-2">
                  <ShieldCheck className="w-3 h-3" /> Eligibility
                </h4>
                <p className="text-[10px] text-amber-700 font-bold leading-relaxed italic">
                  * สำหรับพนักงาน SBS เท่านั้น ไม่รวมพนักงาน Client (For SBS team support only, does not include Client employees)
                </p>
              </div>
            </div>
          </div>

          {/* Right Column: Route Details */}
          <div className="space-y-8">
            <div className="space-y-2">
              <label className="text-xs font-black text-slate-500 uppercase tracking-widest flex items-center gap-2">
                <Calendar className="w-4 h-4 text-indigo-500" /> วันที่และเวลาเดินทาง (Travel Time)
              </label>
              <input
                type="datetime-local"
                {...register('travelDate', { required: 'กรุณาเลือกวันที่เดินทาง' })}
                className={cn(
                  "w-full px-5 py-4 rounded-xl border border-slate-200 bg-slate-50/50 focus:ring-2 focus:ring-indigo-500 outline-none transition-all font-black text-indigo-900",
                  errors.travelDate && "border-red-500 bg-red-50"
                )}
              />
              {errors.travelDate && <p className="text-xs text-red-500 font-bold">{errors.travelDate.message}</p>}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <label className="text-xs font-black text-slate-500 uppercase tracking-widest flex items-center gap-2">
                  <MapPin className="w-4 h-4 text-indigo-500" /> จุดรับ (Pickup)
                </label>
                <select
                  {...register('pickupPoint', { required: 'กรุณาเลือกจุดรับ' })}
                  className={cn(
                    "w-full px-4 py-4 rounded-xl border border-slate-200 bg-slate-50/50 focus:ring-2 focus:ring-indigo-500 outline-none transition-all font-bold",
                    errors.pickupPoint && "border-red-500 bg-red-50"
                  )}
                >
                  <option value="">เลือกจุดรับ...</option>
                  {pickupPoints.map(point => (
                    <option key={point.id} value={point.name}>{point.name}</option>
                  ))}
                </select>
                {errors.pickupPoint && <p className="text-xs text-red-500 font-bold">{errors.pickupPoint.message}</p>}
              </div>

              <div className="space-y-2">
                <label className="text-xs font-black text-slate-500 uppercase tracking-widest flex items-center gap-2">
                  <MapIcon className="w-4 h-4 text-red-500" /> จุดหมาย (To)
                </label>
                <select
                  {...register('destination', { required: 'กรุณาเลือกจุดหมาย' })}
                  className="w-full px-4 py-4 rounded-xl border border-slate-200 bg-slate-50/50 focus:ring-2 focus:ring-indigo-500 outline-none transition-all font-bold"
                >
                  {(destinations.length > 0 ? destinations : DESTINATIONS).map(dest => (
                    <option key={dest.name} value={dest.name}>{dest.name}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-3">
               <button
                type="submit"
                disabled={isSubmitting || isQuotaExceeded}
                className={cn(
                  "w-full h-16 rounded-2xl font-black text-lg shadow-xl shadow-indigo-100 transition-all disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-3",
                  isQuotaExceeded ? "bg-slate-400 text-white cursor-not-allowed" : "bg-indigo-600 text-white hover:bg-indigo-700 hover:-translate-y-0.5"
                )}
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="w-6 h-6 animate-spin" />
                    กำลังประมวลผล...
                  </>
                ) : isQuotaExceeded ? (
                  <>
                    <AlertCircle className="w-6 h-6" />
                    Quota Full (ระบบเต็ม)
                  </>
                ) : (
                  <>
                    <CheckCircle className="w-6 h-6" />
                    ลงทะเบียนจองรถ (Book Transport)
                  </>
                )}
              </button>
              {isQuotaExceeded && (
                <p className="text-[11px] text-red-600 text-center font-bold">
                  ระบบโควต้าการบันทึกข้อมูลของวันนี้เต็มแล้ว โปรดลองใหม่พรุ่งนี้เวลา 14:00 น.
                </p>
              )}
              <p className="text-[10px] text-slate-400 text-center font-bold uppercase tracking-wider">
                Authorized Personnel Only • Secure 256-bit Connection
              </p>
            </div>
          </div>
        </div>
      </form>
      ) : (
        <div className="p-6 space-y-4">
          <h3 className="text-lg font-bold text-gray-800 flex items-center gap-2">
            <Ticket className="w-5 h-5 text-indigo-500" /> รายการตั๋วของคุณ
          </h3>
          <div className="space-y-4">
            {myTickets.map((ticket) => (
              <motion.div 
                key={ticket.id}
                initial={{ opacity: 0, x: -20 }}
                animate={{ opacity: 1, x: 0 }}
                className={cn(
                  "p-5 rounded-2xl border transition-all",
                  ticket.status === 'verified' ? "bg-indigo-50 border-indigo-200 shadow-md" : "bg-white border-gray-100"
                )}
              >
                <div className="flex justify-between items-start mb-4">
                  <div>
                    <p className="text-[10px] text-gray-400 font-bold uppercase tracking-wider">Travel Date</p>
                    <p className="font-bold text-gray-900">
                      {format(new Date(ticket.travelDate), 'dd MMM yyyy HH:mm', { locale: th })}
                    </p>
                  </div>
                  <span className={cn(
                    "px-3 py-1 rounded-full text-[10px] font-black uppercase",
                    ticket.status === 'pending' ? "bg-orange-100 text-orange-600" :
                    ticket.status === 'verified' ? "bg-indigo-600 text-white animate-pulse" :
                    ticket.status === 'acknowledged' ? "bg-green-100 text-green-600" :
                    ticket.status === 'assigned' ? "bg-blue-100 text-blue-600" :
                    ticket.status === 'en_route' ? "bg-purple-600 text-white animate-bounce" :
                    ticket.status === 'completed' ? "bg-slate-100 text-slate-600" :
                    ticket.status === 'rejected' ? "bg-red-100 text-red-600" :
                    "bg-gray-100 text-gray-500"
                  )}>
                    {ticket.status === 'en_route' ? 'Driver En Route' : ticket.status}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-4 mb-4">
                  <div>
                    <p className="text-[10px] text-gray-400 font-bold uppercase">Destination</p>
                    <p className="text-xs font-medium text-gray-700">{ticket.destination}</p>
                  </div>
                  <div>
                    <p className="text-[10px] text-gray-400 font-bold uppercase">Pickup Point</p>
                    <p className={cn(
                      "text-xs font-bold",
                      ticket.pickupPoint === 'Pending Admin Assignment' ? "text-orange-500 italic" : "text-gray-700"
                    )}>
                      {ticket.pickupPoint}
                    </p>
                  </div>
                  {ticket.pickupTime && (
                    <div>
                      <p className="text-[10px] text-gray-400 font-bold uppercase">Pickup Time</p>
                      <p className="text-xs font-bold text-indigo-600">{ticket.pickupTime}</p>
                    </div>
                  )}
                  {ticket.vehicleAssigned && ticket.vehicleAssigned !== 'Pending Assignment' && (
                    <div>
                      <p className="text-[10px] text-gray-400 font-bold uppercase">Vehicle</p>
                      <p className="text-xs font-bold text-blue-600">{ticket.vehicleAssigned}</p>
                    </div>
                  )}
                  {ticket.driverName ? (
                    <div className="col-span-2 mt-2 p-3 bg-slate-50 rounded-xl border border-slate-100 shadow-sm">
                      <p className="text-[10px] text-slate-400 font-bold uppercase mb-1 flex items-center gap-1">
                        <Users className="w-3 h-3" /> Assigned Driver
                      </p>
                      <div className="flex items-center justify-between">
                        <p className="text-sm font-black text-slate-800">{ticket.driverName}</p>
                        {ticket.driverPhone && (
                          <a href={`tel:${ticket.driverPhone}`} className="px-3 py-1 bg-indigo-600 text-white rounded-lg text-[10px] font-black flex items-center gap-1 shadow-sm shadow-indigo-100">
                            <Phone className="w-3 h-3" /> CALL DRIVER
                          </a>
                        )}
                      </div>
                    </div>
                  ) : (
                    (() => {
                      const point = pickupPoints.find(p => p.name === ticket.pickupPoint);
                      const defaultDriverId = point?.destinationDefaults?.[ticket.destination] || point?.defaultDriverId;
                      // Note: We don't have the full drivers list in RegistrationForm, but we can hit an API or just show 'Expected'
                      // Actually, let's keep it simple: if there's a default, we say "System Assignment Pending"
                      return defaultDriverId ? (
                        <div className="col-span-2 mt-2 p-3 bg-indigo-50/50 rounded-xl border border-indigo-100 border-dashed">
                           <p className="text-[10px] text-indigo-400 font-bold uppercase mb-1">Status Update</p>
                           <p className="text-xs font-bold text-indigo-600">
                             Expected Driver: {defaultDriverId === 'nitislb@gmail.com' ? 'Super Admin' : 'Route Specialist'}
                             <span className="block text-[9px] font-medium text-indigo-400 mt-1 italic">
                               * Final confirmation will be sent shortly.
                             </span>
                           </p>
                        </div>
                      ) : null;
                    })()
                  )}
                </div>

                {ticket.pickupPoint !== 'Pending Admin Assignment' && (
                  <div className="mb-4 rounded-xl overflow-hidden border border-gray-100 h-60 relative">
                    {(() => {
                      const point = pickupPoints.find(p => p.name === ticket.pickupPoint);
                      const driverLoc = driverLocations.find(l => l.driverId === ticket.driverId);
                      
                      const hasPointCoords = point && typeof point.lat === 'number' && typeof point.lng === 'number';
                      const hasDriverCoords = driverLoc && typeof driverLoc.lat === 'number' && typeof driverLoc.lng === 'number';

                      if (!hasPointCoords) return <div className="w-full h-full bg-gray-50 flex items-center justify-center text-[10px] text-gray-400">Map data unavailable</div>;
                      
                      const mapCenter: [number, number] = hasDriverCoords && (ticket.status === 'en_route' || ticket.status === 'assigned')
                        ? [driverLoc!.lat, driverLoc!.lng] 
                        : [point!.lat, point!.lng];

                      // Calculate ETA
                      let eta = null;
                      if (hasDriverCoords && hasPointCoords && (ticket.status === 'en_route' || ticket.status === 'assigned')) {
                        const R = 6371;
                        const dLat = (point!.lat - driverLoc!.lat) * Math.PI / 180;
                        const dLon = (point!.lng - driverLoc!.lng) * Math.PI / 180;
                        const a = 
                          Math.sin(dLat/2) * Math.sin(dLat/2) +
                          Math.cos(driverLoc!.lat * Math.PI / 180) * Math.cos(point!.lat * Math.PI / 180) * 
                          Math.sin(dLon/2) * Math.sin(dLon/2);
                        const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
                        const d = R * c;
                        eta = Math.ceil((d / 30) * 60); // 30km/h avg speed
                      }

                      return (
                        <>
                          <MapContainer 
                            id={`map-container-${ticket.id}`}
                            key={`map-key-${ticket.id}-${ticket.status}`}
                            center={mapCenter} 
                            zoom={14} 
                            style={{ height: '100%', width: '100%' }}
                          >
                            <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
                            {hasDriverCoords && (ticket.status === 'en_route' || ticket.status === 'assigned') && (
                              <>
                                <ChangeView center={[driverLoc!.lat, driverLoc!.lng]} />
                                <Marker position={[driverLoc!.lat, driverLoc!.lng]} icon={DriverCarIcon}>
                                  <Popup>
                                    <div className="text-center">
                                      <p className="font-bold">Driver Location</p>
                                      <p className="text-[10px] text-slate-500">Live Tracking</p>
                                    </div>
                                  </Popup>
                                </Marker>
                              </>
                            )}
                            <Marker position={[point!.lat, point!.lng]} icon={PickupIcon}>
                              <Popup>{point!.name}</Popup>
                            </Marker>
                          </MapContainer>
                          
                          {eta !== null && (
                            <div className="absolute top-2 left-2 z-[1000] bg-indigo-600 text-white px-3 py-1.5 rounded-lg shadow-lg flex items-center gap-2 animate-pulse">
                              <Clock className="w-4 h-4" />
                              <div className="flex flex-col">
                                <span className="text-[8px] font-bold uppercase leading-none opacity-80">Estimated Arrival</span>
                                <span className="text-xs font-black leading-none">{eta} mins</span>
                              </div>
                            </div>
                          )}
                        </>
                      );
                    })()}
                    <div className="absolute bottom-2 right-2 z-[1000] bg-white/90 backdrop-blur px-2 py-1 rounded text-[8px] font-bold text-gray-500 shadow-sm border border-gray-100">
                      {(ticket.status === 'en_route' || ticket.status === 'assigned') ? 'Live Driver Tracking' : 'Assigned Pickup Location'}
                    </div>
                  </div>
                )}

                {ticket.delayMessage && (
                  <div className="mb-4 p-3 bg-red-50 border border-red-100 rounded-xl flex items-start gap-3">
                    <AlertCircle className="w-4 h-4 text-red-500 shrink-0 mt-0.5" />
                    <div>
                      <p className="text-[10px] font-bold text-red-600 uppercase">Update from Logistics</p>
                      <p className="text-xs text-red-700 font-medium">{ticket.delayMessage}</p>
                    </div>
                  </div>
                )}

                {ticket.status === 'verified' && (
                  <div className="mt-4 p-4 bg-indigo-600 text-white rounded-xl shadow-lg space-y-3">
                    <div className="flex items-center gap-2">
                      <AlertCircle className="w-5 h-5" />
                      <p className="text-sm font-bold">โปรดยืนยันจุดรับและเวลาที่ Admin กำหนด</p>
                    </div>
                    <button 
                      onClick={() => ticket.id && handleAcknowledge(ticket.id)}
                      className="w-full py-3 bg-white text-indigo-600 rounded-lg text-sm font-black hover:bg-indigo-50 transition-colors flex items-center justify-center gap-2 shadow-sm"
                    >
                      <CheckCircle className="w-5 h-5" /> ยืนยันข้อมูล (Confirm)
                    </button>
                  </div>
                )}

                {ticket.status === 'acknowledged' && (
                  <div className="mt-2 flex items-center gap-2 text-green-600">
                    <CheckCircle className="w-4 h-4" />
                    <p className="text-[10px] font-bold">คุณได้ยืนยันข้อมูลแล้ว รอการจัดสรรรถ</p>
                  </div>
                )}
              </motion.div>
            ))}
            {myTickets.length === 0 && (
              <div className="p-10 text-center bg-gray-50 rounded-2xl border border-dashed border-gray-200 text-gray-400">
                คุณยังไม่มีประวัติการจอง
              </div>
            )}
          </div>
        </div>
      )}
      <Modal 
        isOpen={modal.isOpen}
        onClose={() => setModal(prev => ({ ...prev, isOpen: false }))}
        title={modal.title}
        message={modal.message}
        type={modal.type}
        showCancel={false}
      />
    </motion.div>
  );
}
