import React, { useState, useEffect, useRef } from 'react';
import { useForm } from 'react-hook-form';
import { collection, addDoc, serverTimestamp, query, where, onSnapshot, updateDoc, setDoc, doc, getDoc, orderBy, limit } from 'firebase/firestore';
import { db, auth } from '../firebase';
import { MapPin, Phone, User, CheckCircle2, Loader2, Calendar, Ticket, Clock, AlertCircle, CheckCircle, Map as MapIcon, Share2, Users, Crosshair, Radio, Navigation, Car, ShieldCheck, Edit2, MessageSquare, Banknote, History, ChevronDown, ChevronUp, X, Plus, Minus, Luggage, Trash2, Route as RouteIcon, Coffee } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { cn, handleFirestoreError, isQuotaError, isWriteQuotaExceeded, logAction, markWriteQuotaExceeded, OperationType } from '../lib/utils';
import { calculateDistanceKm, estimateEtaMinutes, findDriverLocationForTicket, formatDistanceLabel, formatLocationTime, getTicketPickupCoords, playArrivalAlertChime } from '../lib/geo';
import { Registration, PickupPoint, Driver, Vehicle, DestinationBase, DriverLocation, UserProfile, DropPoint, PassengerProfile } from '../types';
import { onAuthStateChanged, GoogleAuthProvider, signInWithPopup } from 'firebase/auth';
import { format } from 'date-fns';
import { th } from 'date-fns/locale';
import { MapContainer, TileLayer, Marker, Popup, Polyline, useMap } from 'react-leaflet';
import L from 'leaflet';
import Modal from './Modal';
import GooglePlaceSearchInput, { SelectedGooglePlace, PlacePreset } from './GooglePlaceSearchInput';
import GoogleRoutePreviewMap from './GoogleRoutePreviewMap';
import TripChatCostModal from './TripChatCostModal';
import TripPlanModal, { getTripPlanStatusMeta } from './TripPlanModal';
import type { SelectedTravelDestination } from './ThailandSafetyShowcase';
import thailandCoastalJourney from '../assets/images/thailand_coastal_journey_1795583122929.jpg';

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

function FitLiveBounds({ points }: { points: [number, number][] }) {
  const map = useMap();
  const pointsKey = points.map((p) => `${p[0].toFixed(5)},${p[1].toFixed(5)}`).join('|');
  useEffect(() => {
    if (!map || points.length === 0) return;
    if (points.length === 1) {
      map.setView(points[0], 15, { animate: true });
      return;
    }
    const bounds = L.latLngBounds(points);
    if (bounds.isValid()) {
      map.fitBounds(bounds, { padding: [44, 44], maxZoom: 16, animate: true });
    }
  }, [map, pointsKey]);
  return null;
}

interface FormData {
  fullName: string;
  phoneNumber: string;
  destination: string;
  travelDate: string;
  pickupPoint: string;
  tripScope?: 'in_city' | 'outside_city';
}

import { DESTINATIONS, SUPER_ADMINS } from '../constants';

export default function RegistrationForm({
  isQuotaExceeded: isQuotaExceededProp,
  initialTravelDestination,
  backButtonLabel,
  onBackToShowcase,
}: {
  isQuotaExceeded?: boolean;
  initialTravelDestination?: SelectedTravelDestination | null;
  backButtonLabel?: string;
  onBackToShowcase?: () => void;
}) {
  const [activeTab, setActiveTab] = useState<'form' | 'tickets'>('form');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const isSubmittingRef = useRef(false);
  const [isQuotaExceededInternal, setIsQuotaExceededInternal] = useState(() => isWriteQuotaExceeded());
  const isQuotaExceeded = isQuotaExceededProp || isQuotaExceededInternal;
  const [isSuccess, setIsSuccess] = useState(false);
  const [myTickets, setMyTickets] = useState<Registration[]>([]);
  const [pickupPoints, setPickupPoints] = useState<PickupPoint[]>([]);
  const [destinations, setDestinations] = useState<DestinationBase[]>([]);
  const [driverLocations, setDriverLocations] = useState<DriverLocation[]>([]);
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [passengerProfile, setPassengerProfile] = useState<PassengerProfile | null>(null);

  // Google Maps Places state for Admin-designated passengers (Pickup & Destination + Multiple Drop Points)
  const [selectedPickupPlace, setSelectedPickupPlace] = useState<SelectedGooglePlace | null>(null);
  const [selectedDestPlace, setSelectedDestPlace] = useState<SelectedGooglePlace | null>(null);
  const [additionalDropPoints, setAdditionalDropPoints] = useState<(SelectedGooglePlace | null)[]>([]);
  const [isLocatingPickup, setIsLocatingPickup] = useState(false);
  const [pickupConfirmedNote, setPickupConfirmedNote] = useState<string | null>(null);

  // Capacity info for Admin Logistics vehicle selection
  const [passengerCount, setPassengerCount] = useState<number>(1);
  const [baggageCount, setBaggageCount] = useState<number>(0);

  // On-demand / Call Driver state
  const [bookingMode, setBookingMode] = useState<'scheduled' | 'call_driver'>('scheduled');
  const [passengerLocation, setPassengerLocation] = useState<{ lat: number; lng: number } | null>(null);
  const [isLocating, setIsLocating] = useState(false);
  const [locationAccuracy, setLocationAccuracy] = useState<number | null>(null);
  const [locationNotes, setLocationNotes] = useState('');
  const [callDriverName, setCallDriverName] = useState('');
  const [callDriverPhone, setCallDriverPhone] = useState('');
  const [callDriverDestination, setCallDriverDestination] = useState('SLB HIB base');
  const [showManualCoord, setShowManualCoord] = useState(false);
  const [manualCoordInput, setManualCoordInput] = useState('');
  const [selectedKnownPoint, setSelectedKnownPoint] = useState('');

  // History review, booking edit & direct chat/cost state
  const [ticketFilter, setTicketFilter] = useState<'all' | 'active' | 'history' | 'cost'>('all');
  const [expandedHistoryIds, setExpandedHistoryIds] = useState<Record<string, boolean>>({});
  const [chatTicket, setChatTicket] = useState<Registration | null>(null);
  const [tripPlanTicket, setTripPlanTicket] = useState<Registration | null>(null);
  const [confirmingCostId, setConfirmingCostId] = useState<string | null>(null);
  const nearArrivalAlertedRef = useRef<Set<string>>(new Set());
  const ticketsSectionRef = useRef<HTMLDivElement | null>(null);
  const [editingTicket, setEditingTicket] = useState<Registration | null>(null);
  const [editForm, setEditForm] = useState({
    fullName: '',
    phoneNumber: '',
    travelDate: '',
    passengerLocationNotes: '',
    tripScope: 'in_city' as 'in_city' | 'outside_city',
    passengerCount: 1,
    baggageCount: 0,
  });
  const [editPickupPlace, setEditPickupPlace] = useState<SelectedGooglePlace | null>(null);
  const [editDestPlace, setEditDestPlace] = useState<SelectedGooglePlace | null>(null);
  const [editAdditionalDropPoints, setEditAdditionalDropPoints] = useState<(SelectedGooglePlace | null)[]>([]);
  const [isSavingEdit, setIsSavingEdit] = useState(false);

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
    if (userProfile?.name && !callDriverName) setCallDriverName(userProfile.name);
    else if (currentUser?.displayName && !callDriverName) setCallDriverName(currentUser.displayName);
    if (userProfile?.phoneNumber && !callDriverPhone) setCallDriverPhone(userProfile.phoneNumber);
  }, [userProfile, currentUser]);

  const handleGetCurrentLocation = () => {
    if (!navigator.geolocation) {
      showAlert('Location Not Supported', 'อุปกรณ์ของคุณไม่รองรับการระบุพิกัด GPS กรุณากรอกพิกัดหรือเลือกจุดรับด้านล่างแทน', 'warning');
      setShowManualCoord(true);
      return;
    }
    setIsLocating(true);

    const tryGetPosition = (highAccuracy: boolean) => {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          setPassengerLocation({
            lat: pos.coords.latitude,
            lng: pos.coords.longitude
          });
          setLocationAccuracy(Math.round(pos.coords.accuracy));
          setIsLocating(false);
        },
        (err) => {
          if (highAccuracy) {
            // Fallback to low accuracy on desktop or weak GPS signal
            tryGetPosition(false);
          } else {
            setIsLocating(false);
            let msg = 'ไม่สามารถเข้าถึงพิกัด GPS อัตโนมัติได้ โปรดอนุญาตสิทธิ์ Location ในเบราว์เซอร์ หรือเลือกจุดรับ/พิมพ์พิกัดด้านล่างแทน';
            if (err.code === 1) {
              msg = 'เบราว์เซอร์ถูกปฏิเสธสิทธิ์เข้าถึงพิกัด (Permission Denied) คุณสามารถเลือกจุดรับที่ตั้งไว้ หรือกรอกพิกัดด้วยตนเอง';
            } else if (err.code === 2) {
              msg = 'ไม่พบสัญญาณพิกัด GPS (Position Unavailable) คุณสามารถเลือกจุดรับที่ตั้งไว้ หรือกรอกพิกัดด้วยตนเอง';
            } else if (err.code === 3) {
              msg = 'การดึงพิกัดใช้เวลานานเกินกำหนด (Timeout) กรุณาลองใหม่อีกครั้ง หรือเลือกจุดรับด้านล่าง';
            }
            console.warn('Geolocation warning (code ' + err.code + '):', err.message || 'unavailable');
            showAlert('ไม่สามารถระบุพิกัดอัตโนมัติ', msg, 'warning');
            setShowManualCoord(true);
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

  const handleApplyManualCoord = () => {
    if (!manualCoordInput.trim()) return;
    const parts = manualCoordInput.split(',').map(s => s.trim());
    if (parts.length === 2) {
      const lat = parseFloat(parts[0]);
      const lng = parseFloat(parts[1]);
      if (!isNaN(lat) && !isNaN(lng)) {
        setPassengerLocation({ lat, lng });
        setLocationAccuracy(null);
        showAlert('กำหนดพิกัดสำเร็จ', `ระบุพิกัด ${lat.toFixed(5)}, ${lng.toFixed(5)} เรียบร้อยแล้ว`, 'success');
        return;
      }
    }
    showAlert('รูปแบบพิกัดไม่ถูกต้อง', 'กรุณากรอกรูปแบบ: ละติจูด, ลองจิจูด เช่น 7.0135, 100.3685', 'warning');
  };

  const handleSelectKnownPoint = (pointName: string) => {
    setSelectedKnownPoint(pointName);
    const pt = pickupPoints.find(p => p.name === pointName);
    if (pt && typeof pt.lat === 'number' && typeof pt.lng === 'number') {
      setPassengerLocation({ lat: pt.lat, lng: pt.lng });
      setLocationAccuracy(null);
      if (!locationNotes) {
        setLocationNotes(`จุดรับ: ${pt.name}`);
      }
    }
  };

  const handleCallDriverSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser || isQuotaExceeded || isWriteQuotaExceeded()) {
      if (!currentUser) handleLogin();
      return;
    }

    if (!callDriverName.trim()) {
      showAlert('Required Field', 'กรุณากรอกชื่อ-นามสกุลผู้โดยสาร (Full Name required)', 'warning');
      return;
    }

    if (!callDriverPhone.trim() || !/^[0-9]{10}$/.test(callDriverPhone.trim())) {
      showAlert('Invalid Phone', 'กรุณากรอกเบอร์โทรศัพท์ 10 หลัก (10-digit Phone number required)', 'warning');
      return;
    }

    if (!passengerLocation) {
      showAlert('Location Required', 'กรุณากดปุ่ม "📍 ใช้ตำแหน่งปัจจุบันของฉัน" เพื่อระบุพิกัดที่ต้องการให้คนขับมารับ', 'warning');
      return;
    }

    setIsSubmitting(true);
    isSubmittingRef.current = true;

    try {
      await addDoc(collection(db, 'registrations'), {
        uid: currentUser.uid,
        fullName: callDriverName.trim(),
        phoneNumber: callDriverPhone.trim(),
        destination: callDriverDestination,
        travelDate: new Date().toISOString(),
        pickupPoint: 'Current Location (ตำแหน่งปัจจุบัน)',
        location: {
          latitude: passengerLocation.lat,
          longitude: passengerLocation.lng
        },
        passengerLocationNotes: locationNotes.trim() || undefined,
        bookingType: 'on_demand',
        isCallDriver: true,
        status: 'pending',
        driverResponseStatus: 'pending',
        vehicleAssigned: 'Pending Admin Order',
        passengerCount,
        baggageCount,
        priority: userProfile?.priority ?? 1,
        priorityLevel:
          userProfile?.priorityLevel ||
          ((userProfile?.priority ?? 0) >= 3
            ? 'high'
            : userProfile?.priority === 2
            ? 'medium'
            : 'low'),
        priorityRemark: userProfile?.priorityRemark || null,
        createdAt: serverTimestamp()
      });

      logAction('Call Driver Request', 'registrations', `${callDriverName} requested pickup at [${passengerLocation.lat.toFixed(5)}, ${passengerLocation.lng.toFixed(5)}] to ${callDriverDestination}`, callDriverName);
      
      showAlert(
        'ส่งคำขอเรียกรถสำเร็จ (Request Sent)',
        'ระบบได้ส่งคำขอพร้อมพิกัดปัจจุบันของคุณไปยังผู้ดูแลระบบ (Admin) เพื่อสั่งการคนขับมารับคุณเรียบร้อยแล้ว โปรดรอการตอบรับจากคนขับ (Your request has been sent to Admin to order a driver. Please wait for driver confirmation.)',
        'success'
      );
      setActiveTab('tickets');
    } catch (error: any) {
      console.error('Call driver error:', error);
      if (isQuotaError(error)) {
        markWriteQuotaExceeded(error);
        setIsQuotaExceededInternal(true);
        showAlert('Quota Full', 'ขณะนี้ระบบถึงขีดจำกัดโควต้าฟรีของวันนี้แล้ว โปรดติดต่อเจ้าหน้าที่ขนส่งโดยตรง', 'danger');
      } else {
        handleFirestoreError(error, OperationType.CREATE, 'registrations');
      }
    } finally {
      setIsSubmitting(false);
      isSubmittingRef.current = false;
    }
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
      setPassengerProfile(null);
      return;
    }
    const unsubProfile = onSnapshot(doc(db, 'userProfiles', currentUser.uid), (docSnap) => {
      if (docSnap.exists()) {
        setUserProfile(docSnap.data() as UserProfile);
      }
    }, (error) => {
      if (isQuotaError(error)) {
        markWriteQuotaExceeded(error);
        setIsQuotaExceededInternal(true);
      } else {
        console.warn('User profile listener warning:', error);
      }
    });
    const unsubPassengerProfile = onSnapshot(doc(db, 'passengerProfiles', currentUser.uid), (docSnap) => {
      if (docSnap.exists()) {
        setPassengerProfile(docSnap.data() as PassengerProfile);
      } else {
        setPassengerProfile(null);
      }
    }, (error) => {
      console.warn('Passenger profile listener warning:', error);
    });
    return () => {
      unsubProfile();
      unsubPassengerProfile();
    };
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
      console.error('Pickup points fetch error:', error);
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
      console.error('Destinations fetch error:', error);
    });

    // Fetch Drivers (needed for auto-assignment specialists)
    const unsubDrivers = onSnapshot(collection(db, 'drivers'), (snapshot) => {
      setDrivers(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })) as Driver[]);
    }, (error) => {
      console.error('Drivers fetch error:', error);
    });

    // Fetch Vehicles (needed for auto-assignment)
    const unsubVehicles = onSnapshot(collection(db, 'vehicles'), (snapshot) => {
      setVehicles(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })) as Vehicle[]);
    }, (error) => {
      console.error('Vehicles fetch error:', error);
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
      console.error('Driver locations fetch error:', error);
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
      console.error('My tickets fetch error:', error);
    });

    return () => {
      unsubscribe();
    };
  }, [currentUser]);

  useEffect(() => {
    const handleQuota = () => {
      setIsQuotaExceededInternal(true);
      setIsSubmitting(false);
      isSubmittingRef.current = false;
      setIsSavingEdit(false);
    };
    const handleOpenMyTickets = () => {
      setActiveTab('tickets');
      setTicketFilter('active');
      setTimeout(() => {
        ticketsSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 150);
    };
    window.addEventListener('firestore-quota-exceeded', handleQuota);
    window.addEventListener('open-my-tickets', handleOpenMyTickets);
    return () => {
      window.removeEventListener('firestore-quota-exceeded', handleQuota);
      window.removeEventListener('open-my-tickets', handleOpenMyTickets);
    };
  }, []);

  // Trigger 5-minute near-arrival audio chime once when driver approaches <= 5 mins
  useEffect(() => {
    myTickets.forEach((ticket) => {
      if (!ticket.id) return;
      const isEnRouteOrAssigned = ticket.status === 'en_route' || ticket.status === 'assigned';
      if (!isEnRouteOrAssigned || ticket.pickedUpAt) {
        nearArrivalAlertedRef.current.delete(ticket.id);
        return;
      }
      const driverLoc = findDriverLocationForTicket(ticket, driverLocations, drivers);
      const pickupCoords = getTicketPickupCoords(ticket, pickupPoints);
      let effectiveEta: number | null = null;
      if (driverLoc && pickupCoords) {
        const distKm = calculateDistanceKm(driverLoc.lat, driverLoc.lng, pickupCoords.lat, pickupCoords.lng);
        effectiveEta = estimateEtaMinutes(distKm);
      } else if (typeof ticket.etaMinutes === 'number') {
        effectiveEta = ticket.etaMinutes;
      }

      if (effectiveEta !== null && effectiveEta <= 5) {
        if (!nearArrivalAlertedRef.current.has(ticket.id)) {
          nearArrivalAlertedRef.current.add(ticket.id);
          playArrivalAlertChime();
        }
      } else if (effectiveEta !== null && effectiveEta > 8) {
        nearArrivalAlertedRef.current.delete(ticket.id);
      }
    });
  }, [myTickets, driverLocations, drivers, pickupPoints]);

  const { register, handleSubmit, formState: { errors }, reset, watch, setValue } = useForm<FormData>({
    defaultValues: {
      destination: 'SLB HIB base',
      pickupPoint: 'Pending Admin Assignment',
      tripScope: 'in_city'
    }
  });

  const userEmail = currentUser?.email?.toLowerCase().trim() || '';
  const isSuperAdmin = userEmail ? SUPER_ADMINS.includes(userEmail) : false;
  const isDesignatedPassenger = Boolean(
    currentUser && (userProfile?.allowCustomBooking === true || userProfile?.role === 'admin' || isSuperAdmin)
  );

  // Sync travel destination chosen from Thailand regional showcase
  useEffect(() => {
    if (!initialTravelDestination?.label) return;
    const cleanLabel = initialTravelDestination.label.trim().slice(0, 280);
    const fullAddr = initialTravelDestination.province
      ? `${cleanLabel} (${initialTravelDestination.province})`
      : cleanLabel;
    setSelectedDestPlace({
      name: cleanLabel,
      address: fullAddr,
      lat: initialTravelDestination.lat,
      lng: initialTravelDestination.lng,
      tripScope: initialTravelDestination.tripScope,
    });
    setValue('destination', cleanLabel, { shouldValidate: true });
    setValue('tripScope', initialTravelDestination.tripScope, { shouldValidate: true });
    setCallDriverDestination(cleanLabel);
  }, [initialTravelDestination, setValue]);

  // Keep safe default route values when passenger does not have custom route access
  useEffect(() => {
    if (!isDesignatedPassenger) {
      setValue('tripScope', initialTravelDestination?.tripScope || 'in_city');
      setValue('pickupPoint', 'Pending Admin Assignment');
      setValue('destination', initialTravelDestination?.label?.slice(0, 280) || 'SLB HIB base');
    } else {
      // Clear placeholder default pickupPoint when designated passenger opens custom search
      if (!selectedPickupPlace && watch('pickupPoint') === 'Pending Admin Assignment') {
        setValue('pickupPoint', '');
      }
      if (!selectedDestPlace && !initialTravelDestination?.label && watch('destination') === 'SLB HIB base') {
        setValue('destination', '');
      }
    }
  }, [isDesignatedPassenger, initialTravelDestination, setValue]);

  // Auto-fill user contact details when logged in
  useEffect(() => {
    const memberName =
      passengerProfile?.thaiFullName ||
      userProfile?.name ||
      currentUser?.displayName ||
      '';
    const memberPhone =
      passengerProfile?.phoneNumber ||
      userProfile?.phoneNumber ||
      '';

    if (memberName) {
      setValue('fullName', memberName, { shouldValidate: true });
      if (!callDriverName) setCallDriverName(memberName);
    }
    if (memberPhone) {
      setValue('phoneNumber', memberPhone, { shouldValidate: true });
      if (!callDriverPhone) setCallDriverPhone(memberPhone);
    }
  }, [currentUser, userProfile, passengerProfile, setValue]);

  const handleSelectPickupPlace = (place: SelectedGooglePlace | null) => {
    setSelectedPickupPlace(place);
    if (place) {
      setValue('pickupPoint', place.name.slice(0, 280), { shouldValidate: true });
      if (typeof place.lat === 'number' && typeof place.lng === 'number') {
        setPassengerLocation({ lat: place.lat, lng: place.lng });
      }
    } else {
      setValue('pickupPoint', '', { shouldValidate: true });
    }
  };

  const handleSelectDestPlace = (place: SelectedGooglePlace | null) => {
    setSelectedDestPlace(place);
    if (place) {
      setValue('destination', place.name.slice(0, 280), { shouldValidate: true });
      if (place.tripScope) {
        setValue('tripScope', place.tripScope, { shouldValidate: true });
      }
    } else {
      setValue('destination', '', { shouldValidate: true });
    }
  };

  const handleUseCurrentLocationForPickup = () => {
    if (!navigator.geolocation) {
      showAlert('GPS Not Supported', 'อุปกรณ์ของคุณไม่รองรับการดึงพิกัด GPS กรุณาค้นหาที่อยู่หรือเลือกจุดรับแทน', 'warning');
      return;
    }
    setIsLocatingPickup(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        const accuracy = Math.round(pos.coords.accuracy);
        setPassengerLocation({ lat, lng });
        setLocationAccuracy(accuracy);
        const locLabel = `ตำแหน่งปัจจุบัน (GPS: ${lat.toFixed(4)}, ${lng.toFixed(4)})`;
        handleSelectPickupPlace({
          name: locLabel,
          address: `พิกัด GPS: ${lat.toFixed(5)}, ${lng.toFixed(5)}`,
          lat,
          lng,
          tripScope: 'in_city'
        });
        setPickupConfirmedNote(`ยืนยันตำแหน่งรับปัจจุบันสำเร็จ (±${accuracy} ม.)`);
        setIsLocatingPickup(false);
        setTimeout(() => setPickupConfirmedNote(null), 5000);
      },
      () => {
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            const lat = pos.coords.latitude;
            const lng = pos.coords.longitude;
            setPassengerLocation({ lat, lng });
            const locLabel = `ตำแหน่งปัจจุบัน (GPS: ${lat.toFixed(4)}, ${lng.toFixed(4)})`;
            handleSelectPickupPlace({
              name: locLabel,
              address: `พิกัด GPS: ${lat.toFixed(5)}, ${lng.toFixed(5)}`,
              lat,
              lng,
              tripScope: 'in_city'
            });
            setPickupConfirmedNote('ยืนยันตำแหน่งรับปัจจุบันสำเร็จ');
            setIsLocatingPickup(false);
            setTimeout(() => setPickupConfirmedNote(null), 5000);
          },
          () => {
            setIsLocatingPickup(false);
            showAlert('GPS Error', 'ไม่สามารถเข้าถึงพิกัด GPS ได้ โปรดอนุญาตสิทธิ์ Location หรือค้นหาที่อยู่จาก Google Maps ด้านล่างแทน', 'warning');
          },
          { enableHighAccuracy: false, timeout: 10000 }
        );
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const onSubmit = async (data: FormData) => {
    if (!currentUser || isQuotaExceeded || isWriteQuotaExceeded()) {
      if (!currentUser) handleLogin();
      return;
    }

    const effectiveTripScope = isDesignatedPassenger
      ? (data.tripScope || 'in_city')
      : (initialTravelDestination?.tripScope || 'in_city');
    const effectivePickupPoint = isDesignatedPassenger
      ? (data.pickupPoint || selectedPickupPlace?.name || '').trim()
      : 'Pending Admin Assignment';
    const effectiveDestination = isDesignatedPassenger
      ? (data.destination || selectedDestPlace?.name || '').trim()
      : (initialTravelDestination?.label?.trim() || 'SLB HIB base');

    if (isDesignatedPassenger && (!effectivePickupPoint || !effectiveDestination)) {
      showAlert(
        'กรุณาระบุที่อยู่รับ-ส่ง',
        'โปรดค้นหาและเลือกทั้งที่อยู่ให้มารับ และสถานที่ที่จะเดินทาง',
        'warning'
      );
      return;
    }

    // 24-hour advance booking check: applies in case of outside the city
    const travelDateTime = new Date(data.travelDate).getTime();
    const now = new Date().getTime();
    const twentyFourHoursInMs = 24 * 60 * 60 * 1000;
    const isOutsideCity = effectiveTripScope === 'outside_city';
    const isLate = isOutsideCity && (travelDateTime - now < twentyFourHoursInMs);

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
    let vehicleAssigned = isLate ? 'Auto Rejected (Late Booking: Outside City < 24h)' : 'Pending Assignment';

    if (!isLate) {
      const point = pickupPoints.find(p => p.name === effectivePickupPoint);
      let targetDriverId = point?.destinationDefaults?.[effectiveDestination] || point?.defaultDriverId;
      
      // Check if target is active
      if (targetDriverId) {
        const d = drivers.find(drv => drv.id === targetDriverId);
        if (!d || d.status !== 'active') {
          targetDriverId = null; // System fallback
        }
      }

      // Specialist fallback
      if (!targetDriverId) {
        const specialist = drivers.find(d => d.assignedDestination === effectiveDestination && d.status === 'active');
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

    const registrationPayload: Record<string, any> = {
      fullName: data.fullName,
      phoneNumber: data.phoneNumber,
      travelDate: data.travelDate,
      pickupPoint: effectivePickupPoint.slice(0, 300),
      destination: effectiveDestination.slice(0, 300),
      tripScope: effectiveTripScope,
      passengerCount,
      baggageCount,
      uid: currentUser.uid,
      status: isLate ? 'rejected' : 'pending',
      vehicleAssigned,
      driverId,
      driverName,
      driverPhone,
      priority: userProfile?.priority ?? 1,
      priorityLevel:
        userProfile?.priorityLevel ||
        ((userProfile?.priority ?? 0) >= 3
          ? 'high'
          : userProfile?.priority === 2
          ? 'medium'
          : 'low'),
      priorityRemark: userProfile?.priorityRemark || null,
      createdAt: serverTimestamp()
    };

    if (isDesignatedPassenger) {
      const pickupLat = selectedPickupPlace?.lat ?? passengerLocation?.lat;
      const pickupLng = selectedPickupPlace?.lng ?? passengerLocation?.lng;
      if (typeof pickupLat === 'number' && typeof pickupLng === 'number') {
        registrationPayload.location = { latitude: pickupLat, longitude: pickupLng };
      }
      if (selectedPickupPlace?.address) {
        registrationPayload.pickupAddress = selectedPickupPlace.address.slice(0, 500);
      }
      if (selectedPickupPlace?.placeId) {
        registrationPayload.pickupPlaceId = selectedPickupPlace.placeId.slice(0, 200);
      }
      if (selectedDestPlace?.address) {
        registrationPayload.destinationAddress = selectedDestPlace.address.slice(0, 500);
      }
      if (selectedDestPlace?.placeId) {
        registrationPayload.destinationPlaceId = selectedDestPlace.placeId.slice(0, 200);
      }
      if (typeof selectedDestPlace?.lat === 'number' && typeof selectedDestPlace?.lng === 'number') {
        registrationPayload.destinationLocation = {
          latitude: selectedDestPlace.lat,
          longitude: selectedDestPlace.lng
        };
      }
      const cleanedDropPoints: DropPoint[] = additionalDropPoints
        .filter((p): p is SelectedGooglePlace => Boolean(p && p.name && p.name.trim()))
        .slice(0, 5)
        .map((p) => {
          const item: DropPoint = { name: p.name.trim().slice(0, 300) };
          if (p.address) item.address = p.address.slice(0, 500);
          if (p.placeId) item.placeId = p.placeId.slice(0, 200);
          if (typeof p.lat === 'number' && typeof p.lng === 'number') {
            item.lat = p.lat;
            item.lng = p.lng;
          }
          return item;
        });
      if (cleanedDropPoints.length > 0) {
        registrationPayload.additionalDropPoints = cleanedDropPoints;
      }
    } else if (initialTravelDestination?.label) {
      if (initialTravelDestination.province) {
        registrationPayload.destinationAddress = `${initialTravelDestination.label} (${initialTravelDestination.province})`.slice(0, 500);
      }
      if (typeof initialTravelDestination.lat === 'number' && typeof initialTravelDestination.lng === 'number') {
        registrationPayload.destinationLocation = {
          latitude: initialTravelDestination.lat,
          longitude: initialTravelDestination.lng
        };
      }
    }

    try {
      await addDoc(collection(db, 'registrations'), registrationPayload);
      
      clearTimeout(submissionTimeout);
      isSubmittingRef.current = false;
      logAction(isLate ? 'Late Ticket Attempt' : 'New Ticket Registration', 'registrations', `${data.fullName} to ${effectiveDestination} (${passengerCount} pax, ${baggageCount} bags) on ${data.travelDate}`, data.fullName);
      
      if (isLate) {
        showAlert('Late Booking', 'คำขอของคุณถูกปฏิเสธโดยอัตโนมัติ เนื่องจากการเดินทางออกนอกเมืองต้องจองล่วงหน้าอย่างน้อย 24 ชม. (Your request was automatically rejected: booking 24 hours in advance in case of outside the city)', 'danger');
      } else {
        setIsSuccess(true);
        setSelectedPickupPlace(null);
        setSelectedDestPlace(null);
        setAdditionalDropPoints([]);
        setPassengerCount(1);
        setBaggageCount(0);
        reset({
          fullName: userProfile?.name || currentUser?.displayName || '',
          phoneNumber: userProfile?.phoneNumber || '',
          destination: isDesignatedPassenger ? '' : 'SLB HIB base',
          pickupPoint: isDesignatedPassenger ? '' : 'Pending Admin Assignment',
          tripScope: 'in_city',
          travelDate: ''
        });
      }
      setActiveTab('tickets');
    } catch (error: any) {
      clearTimeout(submissionTimeout);
      isSubmittingRef.current = false;
      if (isQuotaError(error)) {
        markWriteQuotaExceeded(error);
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
    if (isQuotaExceeded || isWriteQuotaExceeded()) return;
    try {
      await updateDoc(doc(db, 'registrations', ticketId), {
        status: 'acknowledged'
      });
      logAction('Acknowledge Ticket', `registrations/${ticketId}`, 'Passenger acknowledged travel plan');
    } catch (error: any) {
      if (isQuotaError(error)) {
        markWriteQuotaExceeded(error);
        setIsQuotaExceededInternal(true);
        showAlert('Quota Limit', 'ไม่สามารถกดยืนยันได้เนื่องจากโควต้าการเขียนข้อมูลของระบบเต็มแล้ว โปรดลองใหม่ภายหลัง (System quota limit reached. Please try again later.)', 'warning');
      } else {
        handleFirestoreError(error, OperationType.UPDATE, `registrations/${ticketId}`);
      }
    }
  };

  const handleConfirmTicketCost = async (ticket: Registration) => {
    if (!ticket.id || confirmingCostId) return;
    const activeUser = auth.currentUser || currentUser;
    if (!activeUser) {
      showAlert('กรุณาเข้าสู่ระบบ', 'โปรดเข้าสู่ระบบด้วยบัญชีผู้โดยสารก่อนยืนยันราคาค่าเดินทาง', 'warning');
      return;
    }
    const numericCost = Number(ticket.estimatedCost);
    if (ticket.estimatedCost === undefined || ticket.estimatedCost === null || Number.isNaN(numericCost) || numericCost < 0) {
      showAlert('ยังไม่มีใบเสนอราคา', 'กรุณารอผู้ดูแลระบบเสนอราคาค่าเดินทางก่อนกดยืนยัน', 'warning');
      return;
    }
    if (isQuotaExceeded || isWriteQuotaExceeded()) {
      setIsQuotaExceededInternal(true);
      showAlert('Quota Limit', 'ไม่สามารถกดยืนยันราคาได้เนื่องจากโควต้าการเขียนข้อมูลของระบบเต็มแล้ว โปรดลองใหม่ภายหลัง', 'warning');
      return;
    }

    setConfirmingCostId(ticket.id);
    try {
      const userName = (ticket.fullName || activeUser.displayName || 'Passenger').trim() || 'Passenger';
      const confirmMsg = `ยืนยันค่าเดินทาง ฿${numericCost.toLocaleString()} เรียบร้อยแล้ว (Confirmed Transportation Cost)`;

      await updateDoc(doc(db, 'registrations', ticket.id), {
        costStatus: 'confirmed',
        costConfirmedByUser: true,
        costConfirmedAt: serverTimestamp(),
        lastChatMessage: `[Passenger] ${confirmMsg}`.slice(0, 280),
        lastChatAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      try {
        await addDoc(collection(db, 'registrations', ticket.id, 'messages'), {
          registrationId: ticket.id,
          registrationUid: ticket.uid,
          senderUid: activeUser.uid,
          senderName: userName.slice(0, 100),
          senderEmail: activeUser.email || null,
          senderRole: 'user',
          text: confirmMsg,
          messageType: 'cost_confirm',
          quotedCost: numericCost,
          createdAt: serverTimestamp(),
        });
      } catch (msgErr) {
        console.warn('Cost confirmed directly on ticket, but chat message log insert failed:', msgErr);
      }

      logAction('Confirm Transportation Cost', `registrations/${ticket.id}`, `Passenger confirmed cost ฿${numericCost}`, userName);
      showAlert('ยืนยันราคาสำเร็จ', `ยืนยันค่าเดินทาง ฿${numericCost.toLocaleString()} เรียบร้อยแล้ว`, 'success');
    } catch (error: any) {
      if (isQuotaError(error)) {
        markWriteQuotaExceeded(error);
        setIsQuotaExceededInternal(true);
        showAlert('Quota Limit', 'ไม่สามารถกดยืนยันราคาได้เนื่องจากโควต้าการเขียนข้อมูลของระบบเต็มแล้ว โปรดลองใหม่ภายหลัง', 'warning');
      } else {
        console.error('Direct cost confirmation error:', error);
        showAlert('ไม่สามารถยืนยันราคาได้', 'เกิดข้อผิดพลาดในการบันทึกการยืนยันราคา กรุณาลองใหม่อีกครั้งหรือเปิดแชทเพื่อแจ้งแอดมิน', 'danger');
      }
    } finally {
      setConfirmingCostId(null);
    }
  };

  const toDateTimeLocalValue = (val?: string) => {
    if (!val) return '';
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(val)) return val.slice(0, 16);
    const d = new Date(val);
    if (isNaN(d.getTime())) return '';
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };

  const formatHistoryTs = (ts: any) => {
    if (!ts) return '-';
    try {
      const d = typeof ts.toDate === 'function' ? ts.toDate() : new Date(ts);
      return format(d, 'dd MMM yyyy HH:mm', { locale: th });
    } catch {
      return '-';
    }
  };

  const handleOpenEditTicket = (ticket: Registration) => {
    setEditingTicket(ticket);
    setEditForm({
      fullName: ticket.fullName || '',
      phoneNumber: ticket.phoneNumber || '',
      travelDate: toDateTimeLocalValue(ticket.travelDate),
      passengerLocationNotes: ticket.passengerLocationNotes || '',
      tripScope: ticket.tripScope || 'in_city',
      passengerCount: typeof ticket.passengerCount === 'number' && ticket.passengerCount >= 1 ? ticket.passengerCount : 1,
      baggageCount: typeof ticket.baggageCount === 'number' && ticket.baggageCount >= 0 ? ticket.baggageCount : 0,
    });
    setEditPickupPlace(
      ticket.pickupPoint
        ? {
            name: ticket.pickupPoint,
            address: ticket.pickupAddress || ticket.pickupPoint,
            placeId: ticket.pickupPlaceId,
            lat: ticket.location?.latitude,
            lng: ticket.location?.longitude,
            tripScope: ticket.tripScope || 'in_city',
          }
        : null
    );
    setEditDestPlace(
      ticket.destination
        ? {
            name: ticket.destination,
            address: ticket.destinationAddress || ticket.destination,
            placeId: ticket.destinationPlaceId,
            lat: ticket.destinationLocation?.latitude,
            lng: ticket.destinationLocation?.longitude,
            tripScope: ticket.tripScope || 'in_city',
          }
        : null
    );
    setEditAdditionalDropPoints(
      (ticket.additionalDropPoints || []).map((dp) => ({
        name: dp.name,
        address: dp.address || dp.name,
        placeId: dp.placeId,
        lat: dp.lat,
        lng: dp.lng,
      }))
    );
  };

  const handleSaveTicketEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTicket?.id || !currentUser || isSavingEdit) return;
    if (isQuotaExceeded || isWriteQuotaExceeded()) {
      setIsQuotaExceededInternal(true);
      showAlert('Quota Limit', 'โควต้าการเขียนข้อมูลเต็มแล้ว ไม่สามารถบันทึกการแก้ไขได้ในขณะนี้', 'warning');
      return;
    }

    const cleanName = editForm.fullName.trim();
    const cleanPhone = editForm.phoneNumber.trim();
    if (!cleanName || !/^[0-9]{10,15}$/.test(cleanPhone) || !editForm.travelDate) {
      showAlert('ข้อมูลไม่ครบถ้วน', 'กรุณากรอกชื่อ เบอร์โทร 10 หลัก และวันเวลาเดินทางให้ถูกต้อง', 'warning');
      return;
    }

    setIsSavingEdit(true);
    try {
      const updatePayload: Record<string, any> = {
        fullName: cleanName.slice(0, 100),
        phoneNumber: cleanPhone,
        travelDate: editForm.travelDate,
        passengerLocationNotes: editForm.passengerLocationNotes.trim() || null,
        passengerCount: editForm.passengerCount,
        baggageCount: editForm.baggageCount,
        updatedAt: serverTimestamp(),
      };

      if (isDesignatedPassenger) {
        updatePayload.tripScope = editForm.tripScope;
        if (editPickupPlace?.name) {
          updatePayload.pickupPoint = editPickupPlace.name.slice(0, 300);
          updatePayload.pickupAddress = (editPickupPlace.address || '').slice(0, 500) || null;
          updatePayload.pickupPlaceId = (editPickupPlace.placeId || '').slice(0, 200) || null;
          if (typeof editPickupPlace.lat === 'number' && typeof editPickupPlace.lng === 'number') {
            updatePayload.location = {
              latitude: editPickupPlace.lat,
              longitude: editPickupPlace.lng,
            };
          }
        }
        if (editDestPlace?.name) {
          updatePayload.destination = editDestPlace.name.slice(0, 300);
          updatePayload.destinationAddress = (editDestPlace.address || '').slice(0, 500) || null;
          updatePayload.destinationPlaceId = (editDestPlace.placeId || '').slice(0, 200) || null;
          if (typeof editDestPlace.lat === 'number' && typeof editDestPlace.lng === 'number') {
            updatePayload.destinationLocation = {
              latitude: editDestPlace.lat,
              longitude: editDestPlace.lng,
            };
          }
        }
        const cleanedEditDropPoints: DropPoint[] = editAdditionalDropPoints
          .filter((p): p is SelectedGooglePlace => Boolean(p && p.name && p.name.trim()))
          .slice(0, 5)
          .map((p) => {
            const item: DropPoint = { name: p.name.trim().slice(0, 300) };
            if (p.address) item.address = p.address.slice(0, 500);
            if (p.placeId) item.placeId = p.placeId.slice(0, 200);
            if (typeof p.lat === 'number' && typeof p.lng === 'number') {
              item.lat = p.lat;
              item.lng = p.lng;
            }
            return item;
          });
        updatePayload.additionalDropPoints = cleanedEditDropPoints;
      }

      await updateDoc(doc(db, 'registrations', editingTicket.id), updatePayload);

      await addDoc(collection(db, 'registrations', editingTicket.id, 'messages'), {
        registrationId: editingTicket.id,
        registrationUid: editingTicket.uid,
        senderUid: currentUser.uid,
        senderName: cleanName.slice(0, 100),
        senderEmail: currentUser.email || null,
        senderRole: 'user',
        text: `ผู้โดยสารแก้ไขข้อมูลการจอง (วันเดินทาง: ${editForm.travelDate.replace('T', ' ')} • ${editForm.passengerCount} คน, สัมภาระ ${editForm.baggageCount} ใบ)`,
        messageType: 'edit_notice',
        createdAt: serverTimestamp(),
      });

      logAction('Edit Booking', `registrations/${editingTicket.id}`, `Passenger edited booking details`, cleanName);
      setEditingTicket(null);
      showAlert('บันทึกการแก้ไขสำเร็จ', 'อัปเดตข้อมูลการจองของคุณเรียบร้อยแล้ว', 'success');
    } catch (err) {
      if (isQuotaError(err)) {
        markWriteQuotaExceeded(err);
        setIsQuotaExceededInternal(true);
        showAlert('Quota Limit', 'โควต้าการเขียนข้อมูลเต็มแล้ว ไม่สามารถบันทึกการแก้ไขได้ในขณะนี้', 'warning');
      } else {
        handleFirestoreError(err, OperationType.UPDATE, `registrations/${editingTicket.id}`);
      }
    } finally {
      setIsSavingEdit(false);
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
      
      if (errorCode === 'auth/popup-blocked' || errorCode === 'auth/operation-not-supported-in-this-environment') {
        showAlert(
          'Popup Blocked', 
          'เบราว์เซอร์ของคุณบล็อกหน้าต่างเข้าสู่ระบบ (เช่น เปิดผ่านแอป LINE/Facebook) กรุณาเปิดลิงก์ในเบราว์เซอร์ Chrome / Safari หรืออนุญาตป๊อปอัพ แล้วลองใหม่อีกครั้ง', 
          'warning'
        );
      } else if (errorCode === 'auth/unauthorized-domain') {
        showAlert(
          'Unauthorized Domain',
          `โดเมนนี้ (${window.location.hostname}) ยังไม่ได้รับการอนุญาตใน Firebase Console โปรดเปิดแอปในเบราว์เซอร์ภายนอก หรือเพิ่มโดเมนใน Firebase Authentication Authorized domains`,
          'danger'
        );
      } else if (errorCode === 'resource-exhausted' || String(error).includes('resource-exhausted')) {
        showAlert(
          'Quota Exceeded / โควต้าเต็ม',
          'ระบบไม่สามารถเข้าสู่ระบบได้ในขณะนี้เนื่องจากจำนวนผู้เข้าใช้งานถึงขีดจำกัดโควต้าฟรีของวันนี้แล้ว โปรดลองอีกครั้งในวันพรุ่งนี้',
          'danger'
        );
      } else if (errorCode !== 'auth/popup-closed-by-user') {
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
      className="w-full max-w-2xl lg:max-w-5xl bg-white/95 backdrop-blur-md rounded-2xl shadow-2xl overflow-hidden border border-white/60"
    >
      <div className="bg-slate-900 p-8 lg:p-10 text-white relative overflow-hidden">
        <img
          src={thailandCoastalJourney}
          alt="Thailand Coastal Safe Journey"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover object-center opacity-55"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-slate-950/90 via-slate-900/75 to-teal-950/75" />
        <div className="flex flex-col relative z-10 pr-12">
          {onBackToShowcase && (
            <button
              type="button"
              onClick={onBackToShowcase}
              className="self-start mb-3 px-3 py-1.5 bg-white/15 hover:bg-white/25 text-white rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition-colors border border-white/20 backdrop-blur-sm"
            >
              {backButtonLabel || '← กลับหน้าแรก (แนะนำบริษัทและความปลอดภัย)'}
            </button>
          )}
          <p className="text-[11px] font-semibold text-amber-300 tracking-wide mb-1.5">
            Thailand Highlight · Safe Journey Protocol Verified
          </p>
          <h1 className="text-3xl lg:text-4xl font-black tracking-tight leading-none">ATC Transportation</h1>
          <p className="text-xs lg:text-sm font-bold text-slate-200 uppercase tracking-widest mt-2">
            Enjoy Every Mile · Safety-First Logistics System
          </p>
        </div>
        <button 
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(window.location.origin);
              alert("Link copied! Share this with other employees.");
            } catch (err) {
              console.error(err);
            }
          }}
          className="absolute top-8 right-8 z-10 p-2 bg-white/15 hover:bg-white/25 rounded-xl transition-all border border-white/25 backdrop-blur-sm"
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
        <div className="p-8 lg:p-12 space-y-8">
          {initialTravelDestination?.label && (
            <div className="p-4 rounded-2xl bg-gradient-to-r from-indigo-50 via-teal-50/70 to-emerald-50 border border-indigo-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0">
                  <Navigation className="w-4 h-4" />
                </div>
                <div className="space-y-0.5">
                  <p className="text-[11px] font-black uppercase tracking-wider text-indigo-700">
                    จุดหมายท่องเที่ยวที่เลือก ({initialTravelDestination.regionLabel})
                  </p>
                  <p className="text-sm font-black text-slate-900">
                    {initialTravelDestination.label}
                  </p>
                  <p className="text-xs text-slate-600">
                    ทาง <strong>ATC Transportation</strong> จะจัดบริการดูแลการเดินทางให้เพื่อความสะดวกสบายและปลอดภัย
                  </p>
                </div>
              </div>
              {onBackToShowcase && (
                <button
                  type="button"
                  onClick={onBackToShowcase}
                  className="self-start sm:self-center px-3.5 py-2 rounded-xl bg-white hover:bg-indigo-50 border border-indigo-200 text-indigo-700 text-xs font-bold whitespace-nowrap shrink-0 transition-colors"
                >
                  เปลี่ยนจุดหมายหน้าแรก
                </button>
              )}
            </div>
          )}

          {/* Mode Switcher */}
          <div className="grid grid-cols-2 gap-3 p-1.5 bg-slate-100 rounded-2xl border border-slate-200">
            <button
              type="button"
              onClick={() => setBookingMode('scheduled')}
              className={cn(
                "py-3 px-4 rounded-xl font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition-all",
                bookingMode === 'scheduled'
                  ? "bg-white text-indigo-700 shadow-md shadow-slate-200"
                  : "text-slate-500 hover:text-slate-800"
              )}
            >
              <Calendar className="w-4 h-4 text-indigo-600" />
              <span>จองล่วงหน้า (Scheduled)</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setBookingMode('call_driver');
                if (!passengerLocation) handleGetCurrentLocation();
              }}
              className={cn(
                "py-3 px-4 rounded-xl font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition-all",
                bookingMode === 'call_driver'
                  ? "bg-gradient-to-r from-red-600 to-indigo-600 text-white shadow-md shadow-red-200"
                  : "text-slate-600 hover:text-slate-900"
              )}
            >
              <Radio className="w-4 h-4 text-amber-300 animate-pulse" />
              <span>เรียกรถด่วน (Call Driver Now)</span>
            </button>
          </div>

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

          {bookingMode === 'call_driver' ? (
            /* On-Demand Call Driver Form */
            <form onSubmit={handleCallDriverSubmit} className="space-y-8">
              <div className="p-4 bg-gradient-to-r from-red-50 to-indigo-50 border border-red-200 rounded-2xl flex items-start gap-3">
                <Radio className="w-5 h-5 text-red-600 shrink-0 mt-0.5 animate-pulse" />
                <div className="space-y-1">
                  <h4 className="text-sm font-black text-slate-800">เรียกรถรับส่งด่วน (On-Demand Driver Pickup)</h4>
                  <p className="text-xs text-slate-600 font-medium leading-relaxed">
                    ยืนยันพิกัด GPS ปัจจุบันของคุณเพื่อส่งคำขอให้ผู้ดูแลระบบ (Admin) สั่งการคนขับรถที่พร้อมให้บริการมารับคุณทันที เมื่อคนขับตอบรับงาน ระบบจะแจ้งข้อมูลคนขับและเวลาโดยประมาณ (ETA) ให้คุณทราบ
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-x-10 gap-y-8">
                {/* Left Column: Passenger Info */}
                <div className="space-y-6">
                  <div className="space-y-2">
                    <label className="text-xs font-black text-slate-500 uppercase tracking-widest flex items-center gap-2">
                      <User className="w-4 h-4 text-indigo-500" /> ชื่อ-นามสกุล ผู้โดยสาร (Passenger Name)
                    </label>
                    <input
                      type="text"
                      required
                      value={callDriverName}
                      onChange={(e) => setCallDriverName(e.target.value)}
                      className="w-full px-5 py-4 rounded-xl border border-slate-200 bg-slate-50/50 focus:ring-2 focus:ring-indigo-500 outline-none font-medium"
                      placeholder="Ex. Somchai Jaidee"
                    />
                  </div>

                  <div className="space-y-2">
                    <label className="text-xs font-black text-slate-500 uppercase tracking-widest flex items-center gap-2">
                      <Phone className="w-4 h-4 text-indigo-500" /> เบอร์โทรศัพท์ติดต่อ (Phone Number)
                    </label>
                    <input
                      type="tel"
                      required
                      value={callDriverPhone}
                      onChange={(e) => setCallDriverPhone(e.target.value)}
                      className="w-full px-5 py-4 rounded-xl border border-slate-200 bg-slate-50/50 focus:ring-2 focus:ring-indigo-500 outline-none font-medium"
                      placeholder="081XXXXXXX"
                    />
                  </div>

                  <div className="space-y-2">
                    <label className="text-xs font-black text-slate-500 uppercase tracking-widest flex items-center gap-2">
                      <MapIcon className="w-4 h-4 text-red-500" /> จุดหมายปลายทาง (Destination)
                    </label>
                    <select
                      value={callDriverDestination}
                      onChange={(e) => setCallDriverDestination(e.target.value)}
                      className="w-full px-4 py-4 rounded-xl border border-slate-200 bg-slate-50/50 focus:ring-2 focus:ring-indigo-500 outline-none font-bold"
                    >
                      {initialTravelDestination?.label &&
                        !(destinations.length > 0 ? destinations : DESTINATIONS).some(
                          (d) => d.name === initialTravelDestination.label
                        ) && (
                          <option value={initialTravelDestination.label}>
                            {initialTravelDestination.label} ({initialTravelDestination.regionLabel})
                          </option>
                        )}
                      {(destinations.length > 0 ? destinations : DESTINATIONS).map(dest => (
                        <option key={dest.name} value={dest.name}>{dest.name}</option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-2">
                    <label className="text-xs font-black text-slate-500 uppercase tracking-widest flex items-center gap-2">
                      <MapPin className="w-4 h-4 text-amber-500" /> จุดสังเกตตำแหน่งรับเพิ่มเติม (Landmark / Notes)
                    </label>
                    <input
                      type="text"
                      value={locationNotes}
                      onChange={(e) => setLocationNotes(e.target.value)}
                      className="w-full px-5 py-3.5 rounded-xl border border-slate-200 bg-slate-50/50 focus:ring-2 focus:ring-indigo-500 outline-none text-xs"
                      placeholder="เช่น หน้าป้อมยามประตู 2, ใต้ตึก HIB, ฝั่งถนนใหญ่..."
                    />
                  </div>

                  {/* Passenger & Baggage Steppers for Call Driver */}
                  <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-3">
                    <p className="text-[11px] font-black text-slate-600 uppercase tracking-wider flex items-center gap-1.5">
                      <Car className="w-4 h-4 text-indigo-600 shrink-0" />
                      <span>จำนวนผู้โดยสารและสัมภาระ (เพื่อจัดขนาดรถ)</span>
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="bg-white p-3.5 rounded-xl border border-slate-200 space-y-2.5 min-w-0">
                        <div className="flex items-center gap-2">
                          <div className="w-7 h-7 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
                            <Users className="w-3.5 h-3.5" />
                          </div>
                          <span className="text-xs font-black text-slate-800 truncate">ผู้โดยสาร (คน)</span>
                        </div>
                        <div className="flex items-center justify-between gap-2 bg-slate-50 p-1.5 rounded-xl border border-slate-200">
                          <button
                            type="button"
                            onClick={() => setPassengerCount((c) => Math.max(1, c - 1))}
                            disabled={passengerCount <= 1}
                            aria-label="ลดจำนวนผู้โดยสาร"
                            className="w-9 h-9 rounded-lg border border-slate-200 bg-white hover:bg-indigo-50 text-slate-700 disabled:opacity-40 flex items-center justify-center shrink-0 transition-colors shadow-2xs"
                          >
                            <Minus className="w-4 h-4" />
                          </button>
                          <span className="text-base font-black text-slate-900 tabular-nums px-2">{passengerCount}</span>
                          <button
                            type="button"
                            onClick={() => setPassengerCount((c) => Math.min(32, c + 1))}
                            disabled={passengerCount >= 32}
                            aria-label="เพิ่มจำนวนผู้โดยสาร"
                            className="w-9 h-9 rounded-lg border border-indigo-200 bg-indigo-50 hover:bg-indigo-600 hover:text-white text-indigo-700 disabled:opacity-40 flex items-center justify-center shrink-0 transition-colors shadow-2xs"
                          >
                            <Plus className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      <div className="bg-white p-3.5 rounded-xl border border-slate-200 space-y-2.5 min-w-0">
                        <div className="flex items-center gap-2">
                          <div className="w-7 h-7 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
                            <Luggage className="w-3.5 h-3.5" />
                          </div>
                          <span className="text-xs font-black text-slate-800 truncate">สัมภาระ (ใบ)</span>
                        </div>
                        <div className="flex items-center justify-between gap-2 bg-slate-50 p-1.5 rounded-xl border border-slate-200">
                          <button
                            type="button"
                            onClick={() => setBaggageCount((c) => Math.max(0, c - 1))}
                            disabled={baggageCount <= 0}
                            aria-label="ลดจำนวนสัมภาระ"
                            className="w-9 h-9 rounded-lg border border-slate-200 bg-white hover:bg-amber-50 text-slate-700 disabled:opacity-40 flex items-center justify-center shrink-0 transition-colors shadow-2xs"
                          >
                            <Minus className="w-4 h-4" />
                          </button>
                          <span className="text-base font-black text-slate-900 tabular-nums px-2">{baggageCount}</span>
                          <button
                            type="button"
                            onClick={() => setBaggageCount((c) => Math.min(30, c + 1))}
                            disabled={baggageCount >= 30}
                            aria-label="เพิ่มจำนวนสัมภาระ"
                            className="w-9 h-9 rounded-lg border border-amber-200 bg-amber-50 hover:bg-amber-500 hover:text-white text-amber-700 disabled:opacity-40 flex items-center justify-center shrink-0 transition-colors shadow-2xs"
                          >
                            <Plus className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Right Column: GPS Location & Map Confirmation */}
                <div className="space-y-6">
                  <div className="p-5 bg-slate-50 rounded-2xl border border-slate-200 space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <span className="text-xs font-black text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                        <Crosshair className="w-4 h-4 text-red-500" /> พิกัดรับผู้โดยสาร (GPS Coordinates)
                      </span>
                      <button
                        type="button"
                        onClick={handleGetCurrentLocation}
                        disabled={isLocating}
                        className="px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-black flex items-center justify-center gap-1.5 shadow-md shadow-indigo-100 transition-all disabled:opacity-50"
                      >
                        {isLocating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Crosshair className="w-3.5 h-3.5" />}
                        {isLocating ? 'กำลังค้นหาตำแหน่ง...' : 'ดึงพิกัด GPS ปัจจุบัน'}
                      </button>
                    </div>

                    {passengerLocation ? (
                      <div className="p-4 bg-white rounded-xl border border-emerald-300 shadow-sm space-y-1">
                        <div className="flex items-center gap-2 text-emerald-700">
                          <CheckCircle className="w-4 h-4 shrink-0" />
                          <span className="text-xs font-black">ยืนยันตำแหน่งปัจจุบันสำเร็จ (Location Confirmed)</span>
                        </div>
                        <p className="text-sm font-mono font-black text-slate-800">
                          {passengerLocation.lat.toFixed(6)}, {passengerLocation.lng.toFixed(6)}
                        </p>
                        {locationAccuracy !== null && (
                          <p className="text-[11px] text-slate-500 font-medium">
                            ความแม่นยำของสัญญาณ GPS: ±{locationAccuracy} เมตร
                          </p>
                        )}
                      </div>
                    ) : (
                      <div className="p-6 bg-amber-50 rounded-xl border border-amber-200 text-amber-800 text-xs font-medium text-center space-y-2">
                        <MapPin className="w-6 h-6 text-amber-500 mx-auto" />
                        <p>โปรดคลิกปุ่ม <strong>"ดึงพิกัด GPS ปัจจุบัน"</strong> ด้านบน เพื่อระบุพิกัดที่คุณต้องการให้คนขับมารับ</p>
                      </div>
                    )}

                    {passengerLocation && (
                      <div className="h-52 rounded-xl overflow-hidden border border-slate-200 relative">
                        <MapContainer
                          center={[passengerLocation.lat, passengerLocation.lng]}
                          zoom={16}
                          style={{ height: '100%', width: '100%' }}
                        >
                          <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
                          <ChangeView center={[passengerLocation.lat, passengerLocation.lng]} />
                          <Marker position={[passengerLocation.lat, passengerLocation.lng]} icon={PickupIcon}>
                            <Popup>
                              <div className="text-center font-bold text-xs">
                                ตำแหน่งของคุณ (Your Location)<br/>
                                {passengerLocation.lat.toFixed(5)}, {passengerLocation.lng.toFixed(5)}
                              </div>
                            </Popup>
                          </Marker>
                        </MapContainer>
                      </div>
                    )}

                    {/* Alternate location selector if GPS fails or user wants to specify */}
                    <div className="pt-2 border-t border-slate-200 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-bold text-slate-500">
                          {passengerLocation ? 'ต้องการเปลี่ยนจุดรับหรือพิมพ์พิกัดเอง?' : 'ไม่สามารถดึง GPS หรือต้องการเลือกเอง?'}
                        </span>
                        <button
                          type="button"
                          onClick={() => setShowManualCoord(!showManualCoord)}
                          className="text-[11px] font-bold text-indigo-600 hover:underline"
                        >
                          {showManualCoord ? 'ซ่อนตัวเลือก' : 'เลือกจุดรับ / กรอกพิกัดเอง'}
                        </button>
                      </div>

                      {showManualCoord && (
                        <div className="p-3 bg-white rounded-xl border border-slate-200 space-y-3">
                          {pickupPoints.length > 0 && (
                            <div className="space-y-1">
                              <label className="text-[10px] font-black text-slate-400 uppercase">
                                เลือกจากจุดรับมาตรฐาน (Standard Pickup Points)
                              </label>
                              <select
                                value={selectedKnownPoint}
                                onChange={(e) => handleSelectKnownPoint(e.target.value)}
                                className="w-full text-xs font-bold border border-slate-200 rounded-lg px-3 py-2 outline-none focus:ring-2 focus:ring-indigo-100 bg-slate-50"
                              >
                                <option value="">-- เลือกจุดรับที่ต้องการ --</option>
                                {pickupPoints.filter(p => typeof p.lat === 'number' && typeof p.lng === 'number').map(p => (
                                  <option key={p.id} value={p.name}>{p.name}</option>
                                ))}
                              </select>
                            </div>
                          )}

                          <div className="space-y-1">
                            <label className="text-[10px] font-black text-slate-400 uppercase">
                              หรือพิมพ์พิกัดละติจูด, ลองจิจูด (Latitude, Longitude)
                            </label>
                            <div className="flex gap-2">
                              <input
                                type="text"
                                value={manualCoordInput}
                                onChange={(e) => setManualCoordInput(e.target.value)}
                                placeholder="เช่น 7.0135, 100.3685"
                                className="flex-1 text-xs border border-slate-200 rounded-lg px-3 py-2 outline-none focus:ring-2 focus:ring-indigo-100 font-mono"
                              />
                              <button
                                type="button"
                                onClick={handleApplyManualCoord}
                                className="px-3 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-bold shrink-0 transition-all shadow-sm"
                              >
                                ใช้พิกัดนี้
                              </button>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="space-y-3">
                    <button
                      type="submit"
                      disabled={isSubmitting || !passengerLocation || isQuotaExceeded}
                      className={cn(
                        "w-full h-16 rounded-2xl font-black text-lg shadow-xl transition-all flex items-center justify-center gap-3",
                        !passengerLocation
                          ? "bg-slate-300 text-slate-500 cursor-not-allowed"
                          : isQuotaExceeded
                          ? "bg-slate-400 text-white cursor-not-allowed"
                          : "bg-gradient-to-r from-red-600 to-indigo-600 text-white hover:opacity-95 shadow-red-200 hover:-translate-y-0.5"
                      )}
                    >
                      {isSubmitting ? (
                        <>
                          <Loader2 className="w-6 h-6 animate-spin" />
                          กำลังส่งคำขอเรียกรถ...
                        </>
                      ) : (
                        <>
                          <Radio className="w-5 h-5 text-amber-300 animate-pulse" />
                          ยืนยันเรียกรถด่วน (Confirm Call Driver)
                        </>
                      )}
                    </button>
                    <p className="text-[10px] text-slate-400 text-center font-bold uppercase tracking-wider">
                      Direct Dispatch Alert • Admin & Driver Instant Notification
                    </p>
                  </div>
                </div>
              </div>
            </form>
          ) : (
            /* Scheduled Booking Form */
            <form onSubmit={handleSubmit(onSubmit)} className="space-y-8">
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

                  {isDesignatedPassenger && (
                    <div className="space-y-2">
                      <label className="text-xs font-black text-slate-500 uppercase tracking-widest flex items-center gap-2">
                        <Navigation className="w-4 h-4 text-indigo-500" /> ขอบเขตการเดินทาง (Travel Scope)
                      </label>
                      <select
                        {...register('tripScope')}
                        defaultValue="in_city"
                        className="w-full px-5 py-4 rounded-xl border border-slate-200 bg-slate-50/50 focus:ring-2 focus:ring-indigo-500 outline-none transition-all font-bold text-slate-800"
                      >
                        <option value="in_city">เดินทางในเมือง (Inside City / Local)</option>
                        <option value="outside_city">เดินทางออกนอกเมือง / ต่างจังหวัด (Outside the City)</option>
                      </select>
                    </div>
                  )}

                  <div className="p-4 bg-indigo-50/70 border border-indigo-100 rounded-2xl space-y-1.5">
                    <h4 className="text-xs font-black text-indigo-700 uppercase tracking-widest flex items-center gap-2">
                      <AlertCircle className="w-4 h-4 text-indigo-600" /> Booking Guideline
                    </h4>
                    <p className="text-xs text-indigo-900 font-semibold leading-relaxed">
                      • <strong className="font-bold text-indigo-900">กรณีเดินทางออกนอกเมือง:</strong> กรุณาจองล่วงหน้าอย่างน้อย 24 ชั่วโมง เพื่อให้เจ้าหน้าที่จัดสรรสายรถ (Booking 24 hours in advance in case of outside the city)
                    </p>
                    <p className="text-[11px] text-indigo-600 font-medium leading-relaxed">
                      • <strong className="font-semibold text-indigo-800">กรณีเดินทางในเมือง:</strong> สามารถจองตามตารางเวลาปกติ หรือเลือกใช้โหมด "เรียกรถด่วน" หากต้องการเดินทางทันที
                    </p>
                  </div>
                </div>

                {/* Right Column: Route Details */}
                <div className="space-y-6">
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

                  {/* Hidden form fields always bound for submission */}
                  <input
                    type="hidden"
                    {...register('pickupPoint', {
                      required: isDesignatedPassenger ? 'กรุณาระบุที่อยู่ให้มารับ' : false
                    })}
                  />
                  <input
                    type="hidden"
                    {...register('destination', {
                      required: isDesignatedPassenger ? 'กรุณาระบุสถานที่ที่จะเดินทาง' : false
                    })}
                  />
                  {!isDesignatedPassenger && <input type="hidden" {...register('tripScope')} />}

                  {/* Pickup and Destination Google Maps Search — Visible ONLY to Admin-Designated Passengers */}
                  {isDesignatedPassenger ? (
                    <div className="space-y-5">
                      <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-2xl flex items-center gap-2.5 text-emerald-900">
                        <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                        <span className="text-xs font-bold">
                          สิทธิ์ผู้โดยสารที่ Admin กำหนด: ค้นหาที่อยู่รับ-ส่งด้วย Google Maps ได้ทันที
                        </span>
                      </div>

                      {pickupConfirmedNote && (
                        <div className="p-3 bg-emerald-50 border border-emerald-300 rounded-xl text-xs text-emerald-900 font-bold flex items-center gap-2">
                          <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0" />
                          <span>{pickupConfirmedNote}</span>
                        </div>
                      )}

                      {/* Google Maps Pickup Address Search */}
                      <GooglePlaceSearchInput
                        label="ที่อยู่ให้มารับ (Pickup Address)"
                        icon="pickup"
                        placeholder="ค้นหาที่อยู่ให้มารับแบบ Google Maps (หมู่บ้าน, โรงแรม, ถนน, จุดนัดพบ...)"
                        selectedPlace={selectedPickupPlace}
                        onSelect={handleSelectPickupPlace}
                        presets={pickupPoints.map((pt): PlacePreset => ({
                          id: pt.id || pt.name,
                          name: pt.name,
                          subtitle: 'จุดรับมาตรฐานของบริษัท',
                          lat: pt.lat,
                          lng: pt.lng,
                          tripScope: 'in_city'
                        }))}
                        presetsTitle="จุดรับมาตรฐานของระบบ"
                        errorMessage={errors.pickupPoint?.message}
                        extraAction={
                          <button
                            type="button"
                            onClick={handleUseCurrentLocationForPickup}
                            disabled={isLocatingPickup}
                            className="px-2.5 py-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 rounded-lg text-[11px] font-black flex items-center gap-1 transition-all"
                          >
                            {isLocatingPickup ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : (
                              <Crosshair className="w-3 h-3 text-red-500" />
                            )}
                            <span>{isLocatingPickup ? 'กำลังค้นหา...' : 'ใช้ตำแหน่ง GPS'}</span>
                          </button>
                        }
                      />

                      {/* Google Maps Destination Address Search */}
                      <GooglePlaceSearchInput
                        label="สถานที่ที่จะเดินทาง (Destination)"
                        icon="destination"
                        placeholder="ค้นหาสถานที่ปลายทางแบบ Google Maps (ฐานปฏิบัติการ, สนามบิน, โรงพยาบาล, ที่อยู่...)"
                        selectedPlace={selectedDestPlace}
                        onSelect={handleSelectDestPlace}
                        presets={(destinations.length > 0
                          ? destinations.map((d): PlacePreset => ({
                              id: d.id || d.name,
                              name: d.name,
                              subtitle: d.description || 'ฐานปฏิบัติการบริษัท',
                              lat: d.lat,
                              lng: d.lng,
                              tripScope: 'in_city'
                            }))
                          : DESTINATIONS.map((d): PlacePreset => ({
                              id: d.name,
                              name: d.name,
                              subtitle: 'ฐานปฏิบัติการบริษัท',
                              lat: d.lat,
                              lng: d.lng,
                              tripScope: 'in_city'
                            }))
                        )}
                        presetsTitle="ฐานปฏิบัติการบริษัท"
                        errorMessage={errors.destination?.message}
                      />

                      {/* Additional Drop Points (> 1 Drop Location) */}
                      <div className="space-y-3">
                        {additionalDropPoints.map((dropPlace, idx) => (
                          <div
                            key={`extra-drop-${idx}`}
                            className="p-3.5 bg-amber-50/40 rounded-2xl border border-amber-200/80 space-y-2"
                          >
                            <GooglePlaceSearchInput
                              label={`จุดลงรถเพิ่มเติมที่ ${idx + 2} (Drop Point #${idx + 2})`}
                              icon="destination"
                              badgeText={`จุดส่งที่ ${idx + 2}`}
                              placeholder="ค้นหาจุดลงรถเพิ่มเติมแบบ Google Maps..."
                              selectedPlace={dropPlace}
                              onSelect={(place) => {
                                setAdditionalDropPoints((prev) =>
                                  prev.map((item, i) => (i === idx ? place : item))
                                );
                                if (place?.tripScope === 'outside_city') {
                                  setValue('tripScope', 'outside_city', { shouldValidate: true });
                                }
                              }}
                              presets={(destinations.length > 0
                                ? destinations.map((d): PlacePreset => ({
                                    id: d.id || d.name,
                                    name: d.name,
                                    subtitle: d.description || 'ฐานปฏิบัติการบริษัท',
                                    lat: d.lat,
                                    lng: d.lng,
                                    tripScope: 'in_city'
                                  }))
                                : DESTINATIONS.map((d): PlacePreset => ({
                                    id: d.name,
                                    name: d.name,
                                    subtitle: 'ฐานปฏิบัติการบริษัท',
                                    lat: d.lat,
                                    lng: d.lng,
                                    tripScope: 'in_city'
                                  }))
                              )}
                              presetsTitle="ฐานปฏิบัติการบริษัท"
                              extraAction={
                                <button
                                  type="button"
                                  onClick={() =>
                                    setAdditionalDropPoints((prev) => prev.filter((_, i) => i !== idx))
                                  }
                                  className="px-2 py-0.5 bg-red-50 hover:bg-red-100 text-red-600 border border-red-200 rounded-lg text-[10px] font-black flex items-center gap-1 transition-colors"
                                >
                                  <Trash2 className="w-3 h-3" /> ลบจุดนี้
                                </button>
                              }
                            />
                          </div>
                        ))}

                        <button
                          type="button"
                          onClick={() => {
                            if (additionalDropPoints.length < 5) {
                              setAdditionalDropPoints((prev) => [...prev, null]);
                            }
                          }}
                          disabled={additionalDropPoints.length >= 5}
                          className="w-full py-2.5 px-4 rounded-xl border-2 border-dashed border-indigo-200 bg-indigo-50/50 hover:bg-indigo-100/70 hover:border-indigo-300 text-indigo-700 text-xs font-black flex items-center justify-center gap-2 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                          <Plus className="w-4 h-4" />
                          <span>
                            {additionalDropPoints.length >= 5
                              ? 'เพิ่มจุดลงรถได้สูงสุด 5 จุดเพิ่มเติม'
                              : `เพิ่มจุดลงรถมากกว่า 1 จุด (Add Drop Point${additionalDropPoints.length > 0 ? ` · เพิ่มแล้ว ${additionalDropPoints.length} จุด` : ''})`}
                          </span>
                        </button>
                      </div>

                      {/* Interactive Google Maps Route Preview */}
                      <GoogleRoutePreviewMap
                        pickup={
                          typeof selectedPickupPlace?.lat === 'number' && typeof selectedPickupPlace?.lng === 'number'
                            ? {
                                label: selectedPickupPlace.name,
                                lat: selectedPickupPlace.lat,
                                lng: selectedPickupPlace.lng
                              }
                            : null
                        }
                        destination={
                          typeof selectedDestPlace?.lat === 'number' && typeof selectedDestPlace?.lng === 'number'
                            ? {
                                label: selectedDestPlace.name,
                                lat: selectedDestPlace.lat,
                                lng: selectedDestPlace.lng
                              }
                            : null
                        }
                        additionalDestinations={additionalDropPoints
                          .filter(
                            (p): p is SelectedGooglePlace & { lat: number; lng: number } =>
                              Boolean(p && typeof p.lat === 'number' && typeof p.lng === 'number')
                          )
                          .map((p) => ({
                            label: p.name,
                            lat: p.lat,
                            lng: p.lng
                          }))}
                      />
                    </div>
                  ) : (
                    <div className="p-4 bg-slate-50 border border-slate-200 rounded-2xl flex items-start gap-3 text-slate-600">
                      <MapPin className="w-5 h-5 text-indigo-500 shrink-0 mt-0.5" />
                      <div className="space-y-2 flex-1">
                        <p className="text-xs font-black text-slate-800">
                          การจัดสรรจุดรับ-ส่งโดยเจ้าหน้าที่ (Admin Assignment)
                        </p>
                        {!currentUser ? (
                          <div className="space-y-2">
                            <p className="text-[11px] leading-relaxed">
                              หากคุณได้รับสิทธิ์เลือกจุดรับ-ปลายทางด้วย Google Maps และเพิ่มหลายจุดส่ง กรุณาเข้าสู่ระบบด้วยบัญชี Google ของคุณก่อนกรอกข้อมูล
                            </p>
                            <button
                              type="button"
                              onClick={handleLogin}
                              className="px-3.5 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-black transition-all shadow-xs"
                            >
                              Sign In ด้วย Google เพื่อใช้งานหน้าจองแบบเต็ม
                            </button>
                          </div>
                        ) : (
                          <p className="text-[11px] leading-relaxed">
                            เมื่อลงทะเบียนแล้ว เจ้าหน้าที่ฝ่ายขนส่งจะกำหนดจุดรับ เวลานัดหมาย และรถรับส่งให้คุณในหน้า "ตั๋วของฉัน" (บัญชี <span className="font-bold text-slate-800">{currentUser.email}</span> ยังไม่ได้รับสิทธิ์ระบุที่อยู่รับ-ส่งด้วย Google Maps เอง — ติดต่อ Admin เพื่อเปิดสิทธิ์ในเมนู Users Management)
                          </p>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Passenger Count (- / +) & Baggage Count (- / +) for Admin Vehicle Selection */}
                  <div className="p-4 bg-slate-50/80 border border-slate-200 rounded-2xl space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <span className="text-xs font-black text-slate-700 uppercase tracking-wider flex items-center gap-2">
                        <Car className="w-4 h-4 text-indigo-600 shrink-0" />
                        <span>ข้อมูลผู้โดยสาร & สัมภาระ</span>
                      </span>
                      <span className="self-start sm:self-auto text-[10px] font-bold px-2.5 py-1 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-100">
                        {passengerCount <= 4 && baggageCount <= 4
                          ? 'แนะนำ: รถเก๋ง / SUV (Sedan)'
                          : passengerCount <= 11 && baggageCount <= 12
                          ? 'แนะนำ: รถตู้ (Van)'
                          : 'แนะนำ: รถบัส / รถตู้เสริม'}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="bg-white p-3.5 rounded-xl border border-slate-200 space-y-2.5 min-w-0">
                        <div className="flex items-center gap-2.5">
                          <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
                            <Users className="w-4 h-4" />
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs font-black text-slate-800 truncate">จำนวนผู้โดยสาร</p>
                            <p className="text-[10px] font-medium text-slate-400">Passengers (คน)</p>
                          </div>
                        </div>
                        <div className="flex items-center justify-between gap-2 bg-slate-50 p-1.5 rounded-xl border border-slate-200">
                          <button
                            type="button"
                            onClick={() => setPassengerCount((c) => Math.max(1, c - 1))}
                            disabled={passengerCount <= 1}
                            aria-label="ลดจำนวนผู้โดยสาร"
                            className="w-9 h-9 rounded-lg border border-slate-200 bg-white hover:bg-indigo-50 text-slate-700 disabled:opacity-40 flex items-center justify-center shrink-0 transition-colors shadow-2xs"
                          >
                            <Minus className="w-4 h-4" />
                          </button>
                          <span className="text-base font-black text-slate-900 tabular-nums px-2">
                            {passengerCount}
                          </span>
                          <button
                            type="button"
                            onClick={() => setPassengerCount((c) => Math.min(32, c + 1))}
                            disabled={passengerCount >= 32}
                            aria-label="เพิ่มจำนวนผู้โดยสาร"
                            className="w-9 h-9 rounded-lg border border-indigo-200 bg-indigo-50 hover:bg-indigo-600 hover:text-white text-indigo-700 disabled:opacity-40 flex items-center justify-center shrink-0 transition-colors shadow-2xs"
                          >
                            <Plus className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      <div className="bg-white p-3.5 rounded-xl border border-slate-200 space-y-2.5 min-w-0">
                        <div className="flex items-center gap-2.5">
                          <div className="w-8 h-8 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
                            <Luggage className="w-4 h-4" />
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs font-black text-slate-800 truncate">จำนวนสัมภาระ</p>
                            <p className="text-[10px] font-medium text-slate-400">Baggage (ใบ)</p>
                          </div>
                        </div>
                        <div className="flex items-center justify-between gap-2 bg-slate-50 p-1.5 rounded-xl border border-slate-200">
                          <button
                            type="button"
                            onClick={() => setBaggageCount((c) => Math.max(0, c - 1))}
                            disabled={baggageCount <= 0}
                            aria-label="ลดจำนวนสัมภาระ"
                            className="w-9 h-9 rounded-lg border border-slate-200 bg-white hover:bg-amber-50 text-slate-700 disabled:opacity-40 flex items-center justify-center shrink-0 transition-colors shadow-2xs"
                          >
                            <Minus className="w-4 h-4" />
                          </button>
                          <span className="text-base font-black text-slate-900 tabular-nums px-2">
                            {baggageCount}
                          </span>
                          <button
                            type="button"
                            onClick={() => setBaggageCount((c) => Math.min(30, c + 1))}
                            disabled={baggageCount >= 30}
                            aria-label="เพิ่มจำนวนสัมภาระ"
                            className="w-9 h-9 rounded-lg border border-amber-200 bg-amber-50 hover:bg-amber-500 hover:text-white text-amber-700 disabled:opacity-40 flex items-center justify-center shrink-0 transition-colors shadow-2xs"
                          >
                            <Plus className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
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
          )}
        </div>
      ) : (
        <div className="p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-lg font-bold text-gray-800 flex items-center gap-2">
                <Ticket className="w-5 h-5 text-indigo-500" /> รายการตั๋ว & ประวัติการเดินทาง ({myTickets.length})
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                คลิกเพื่อตรวจสอบประวัติ แก้ไขข้อมูลการจอง หรือแชทกับ Admin เพื่อพูดคุยและยืนยันค่าเดินทาง
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5 bg-slate-100 p-1 rounded-xl border border-slate-200">
              {[
                { id: 'all', label: `ทั้งหมด (${myTickets.length})` },
                { id: 'active', label: `กำลังดำเนินการ (${myTickets.filter(t => !['completed', 'cancelled', 'rejected'].includes(t.status)).length})` },
                { id: 'history', label: `ประวัติ (${myTickets.filter(t => ['completed', 'cancelled', 'rejected'].includes(t.status)).length})` },
                { id: 'cost', label: `ค่าเดินทาง/แชท (${myTickets.filter(t => t.estimatedCost !== undefined || t.lastChatMessage).length})` },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setTicketFilter(tab.id as any)}
                  className={cn(
                    "px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition-all",
                    ticketFilter === tab.id
                      ? "bg-white text-indigo-700 shadow-sm"
                      : "text-slate-500 hover:text-slate-800"
                  )}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div ref={ticketsSectionRef} className="space-y-4">
            {myTickets
              .filter((t) => {
                if (ticketFilter === 'active') return !['completed', 'cancelled', 'rejected'].includes(t.status);
                if (ticketFilter === 'history') return ['completed', 'cancelled', 'rejected'].includes(t.status);
                if (ticketFilter === 'cost') return t.estimatedCost !== undefined || Boolean(t.lastChatMessage);
                return true;
              })
              .map((ticket) => {
                const isHistoryExpanded = Boolean(ticket.id && expandedHistoryIds[ticket.id]);
                const isEditable = ['pending', 'verified', 'acknowledged', 'driver_rejected'].includes(ticket.status);
                return (
              <motion.div 
                key={ticket.id}
                initial={{ opacity: 0, x: -20 }}
                animate={{ opacity: 1, x: 0 }}
                className={cn(
                  "p-5 rounded-2xl border transition-all",
                  ticket.status === 'verified' ? "bg-indigo-50 border-indigo-200 shadow-md" : "bg-white border-gray-100 shadow-sm"
                )}
              >
                <div className="flex justify-between items-start mb-4">
                  <div>
                    <div className="flex items-center gap-2">
                      <p className="text-[10px] text-gray-400 font-bold uppercase tracking-wider">Travel Date</p>
                      {ticket.isCallDriver && (
                        <span className="px-2 py-0.5 bg-red-100 text-red-700 rounded-md text-[9px] font-black uppercase flex items-center gap-1">
                          <Radio className="w-2.5 h-2.5 animate-pulse text-red-600" /> เรียกรถด่วน (Call Driver)
                        </span>
                      )}
                    </div>
                    <p className="font-bold text-gray-900">
                      {(() => {
                        const d = ticket.travelDate ? new Date(ticket.travelDate) : null;
                        return d && !Number.isNaN(d.getTime())
                          ? format(d, 'dd MMM yyyy HH:mm', { locale: th })
                          : (ticket.travelDate || '-');
                      })()}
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
                    ticket.status === 'rejected' || ticket.status === 'driver_rejected' ? "bg-red-100 text-red-600" :
                    "bg-gray-100 text-gray-500"
                  )}>
                    {ticket.status === 'en_route' ? 'Driver En Route' : 
                     ticket.status === 'driver_rejected' ? 'Driver Unavailable' : ticket.status}
                  </span>
                </div>

                {/* 1. Driver Accepted Notification Banner */}
                {((ticket.driverResponseStatus === 'accepted') || (ticket.status === 'en_route')) && ticket.driverName && (
                  <div className="mb-4 p-4 bg-gradient-to-r from-emerald-500/10 to-teal-500/10 border-2 border-emerald-500 rounded-2xl space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2 text-emerald-800">
                        <CheckCircle className="w-5 h-5 text-emerald-600 animate-bounce" />
                        <div>
                          <h4 className="text-sm font-black">คนขับตอบรับงานแล้ว! (Driver Accepted)</h4>
                          <p className="text-[11px] text-emerald-700 font-semibold">คนขับกำลังเดินทางมารับคุณ ณ จุดรับที่ระบุ</p>
                        </div>
                      </div>
                      {(ticket.etaString || ticket.etaMinutes) && (
                        <div className="px-3 py-1.5 bg-emerald-600 text-white rounded-xl text-xs font-black shadow-sm flex items-center gap-1.5 animate-pulse">
                          <Clock className="w-3.5 h-3.5" />
                          <span>~{ticket.etaString || (ticket.etaMinutes + ' นาที')}</span>
                        </div>
                      )}
                    </div>

                    <div className="bg-white p-3.5 rounded-xl border border-emerald-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm">
                      <div className="space-y-0.5">
                        <p className="text-[10px] text-slate-400 font-black uppercase tracking-wider">Assigned Driver & Vehicle</p>
                        <p className="text-sm font-black text-slate-900 flex items-center gap-1.5">
                          <User className="w-4 h-4 text-emerald-600" /> {ticket.driverName}
                        </p>
                        {ticket.vehicleAssigned && ticket.vehicleAssigned !== 'Pending Assignment' && (
                          <p className="text-xs font-bold text-slate-600 flex items-center gap-1">
                            <Car className="w-3.5 h-3.5 text-blue-500" /> {ticket.vehicleAssigned}
                          </p>
                        )}
                      </div>

                      {ticket.driverPhone && (
                        <a 
                          href={`tel:${ticket.driverPhone}`}
                          className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-black flex items-center justify-center gap-2 shadow-md shadow-emerald-200 transition-all shrink-0"
                        >
                          <Phone className="w-4 h-4" /> โทรหาคนขับ (Call Driver)
                        </a>
                      )}
                    </div>
                  </div>
                )}

                {/* 2. Driver Rejected Notification Banner */}
                {(ticket.driverResponseStatus === 'rejected' || ticket.status === 'driver_rejected') && (
                  <div className="mb-4 p-4 bg-red-50 border border-red-200 rounded-2xl space-y-2">
                    <div className="flex items-center gap-2 text-red-800">
                      <AlertCircle className="w-5 h-5 text-red-600 shrink-0" />
                      <h4 className="text-sm font-black">คนขับเดิมติดภารกิจ (Driver Unavailable)</h4>
                    </div>
                    <p className="text-xs text-red-700 font-medium pl-7">
                      เหตุผลที่ปฏิเสธ: <span className="font-bold underline">{ticket.rejectionReason || 'ติดภารกิจเร่งด่วน'}</span>
                    </p>
                    <div className="mt-2 p-2.5 bg-white/90 rounded-xl text-[11px] font-bold text-indigo-700 border border-red-100 flex items-center gap-2 pl-3">
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-600 shrink-0" />
                      <span>ผู้ดูแลระบบ (Admin) ได้รับแจ้งเตือนแล้ว และกำลังเร่งจัดสรรสั่งการคนขับท่านใหม่ให้คุณทันที โปรดรอสักครู่...</span>
                    </div>
                  </div>
                )}

                {/* 3. Waiting for Admin Dispatch */}
                {ticket.isCallDriver && ticket.status === 'pending' && !ticket.driverName && (
                  <div className="mb-4 p-3.5 bg-amber-50 border border-amber-200 rounded-2xl flex items-center gap-3 text-amber-800">
                    <Loader2 className="w-5 h-5 text-amber-600 animate-spin shrink-0" />
                    <div className="space-y-0.5">
                      <p className="text-xs font-black">ส่งคำขอเรียกรถด่วนแล้ว (Request Dispatched)</p>
                      <p className="text-[11px] text-amber-700 font-medium">กำลังแจ้งเตือน Admin เพื่อสั่งการคนขับที่อยู่ใกล้ที่สุดมารับคุณ...</p>
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-4 mb-4">
                  <div>
                    <p className="text-[10px] text-gray-400 font-bold uppercase">Destination</p>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <p className="text-xs font-medium text-gray-700">{ticket.destination}</p>
                      {ticket.tripScope === 'outside_city' && (
                        <span className="text-[10px] font-black bg-amber-100 text-amber-800 px-1.5 py-0.5 rounded border border-amber-200">
                          นอกเมือง (24h)
                        </span>
                      )}
                    </div>
                    {ticket.destinationAddress && (
                      <p className="text-[10px] text-gray-500 mt-0.5">{ticket.destinationAddress}</p>
                    )}
                    {ticket.additionalDropPoints && ticket.additionalDropPoints.length > 0 && (
                      <div className="mt-1.5 space-y-1">
                        {ticket.additionalDropPoints.map((dp, idx) => (
                          <div key={idx} className="text-[10px] bg-amber-50 text-amber-900 px-2 py-1 rounded-lg border border-amber-200">
                            <span className="font-black">จุดส่งที่ {idx + 2}:</span> {dp.name}
                            {dp.address && dp.address !== dp.name && (
                              <span className="block text-[9px] text-amber-700 truncate">{dp.address}</span>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                  <div>
                    <p className="text-[10px] text-gray-400 font-bold uppercase">Pickup Point</p>
                    <p className={cn(
                      "text-xs font-bold",
                      ticket.pickupPoint === 'Pending Admin Assignment' ? "text-orange-500 italic" : "text-gray-700"
                    )}>
                      {ticket.pickupPoint}
                    </p>
                    {ticket.pickupAddress && (
                      <p className="text-[10px] text-gray-500 mt-0.5">{ticket.pickupAddress}</p>
                    )}
                    <div className="flex flex-wrap gap-1.5 mt-2">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 border border-indigo-100 text-[10px] font-black">
                        <Users className="w-3 h-3" /> {ticket.passengerCount ?? 1} คน
                      </span>
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-black">
                        <Luggage className="w-3 h-3" /> สัมภาระ {ticket.baggageCount ?? 0} ใบ
                      </span>
                    </div>
                  </div>

                  {ticket.location?.latitude && ticket.location?.longitude && (
                    <div className="col-span-2 p-2.5 bg-slate-50 rounded-xl border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-xs">
                      <div className="flex items-center gap-2">
                        <Crosshair className="w-4 h-4 text-red-500 shrink-0" />
                        <span className="font-bold text-slate-700 font-mono">
                          GPS: {ticket.location.latitude.toFixed(5)}, {ticket.location.longitude.toFixed(5)}
                        </span>
                        {ticket.passengerLocationNotes && (
                          <span className="text-slate-500 italic text-[11px]">({ticket.passengerLocationNotes})</span>
                        )}
                      </div>
                      <a 
                        href={`https://www.google.com/maps/search/?api=1&query=${ticket.location.latitude},${ticket.location.longitude}`}
                        target="_blank"
                        rel="noreferrer"
                        className="text-[10px] font-bold text-indigo-600 hover:underline flex items-center gap-1 shrink-0"
                      >
                        <Navigation className="w-3 h-3" /> ดูใน Google Maps
                      </a>
                    </div>
                  )}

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

                {(() => {
                  const pickupCoords = getTicketPickupCoords(ticket, pickupPoints);
                  const driverLoc = findDriverLocationForTicket(ticket, driverLocations, drivers);
                  const isTrackingStatus = ticket.status === 'en_route' || ticket.status === 'assigned';
                  const hasPointCoords = Boolean(pickupCoords);
                  const hasDriverCoords = Boolean(driverLoc && typeof driverLoc.lat === 'number' && typeof driverLoc.lng === 'number');
                  const shouldShowLiveMap =
                    hasPointCoords ||
                    (hasDriverCoords && isTrackingStatus) ||
                    (ticket.pickupPoint !== 'Pending Admin Assignment' || Boolean(ticket.location));

                  if (!shouldShowLiveMap) return null;

                  const destBase = destinations.find((d) => d.name === ticket.destination);
                  const destCoords =
                    typeof ticket.destinationLocation?.latitude === 'number' &&
                    typeof ticket.destinationLocation?.longitude === 'number'
                      ? { lat: ticket.destinationLocation.latitude, lng: ticket.destinationLocation.longitude }
                      : destBase && typeof destBase.lat === 'number' && typeof destBase.lng === 'number'
                      ? { lat: destBase.lat, lng: destBase.lng }
                      : null;

                  const distanceKm =
                    hasDriverCoords && hasPointCoords && driverLoc && pickupCoords
                      ? calculateDistanceKm(driverLoc.lat, driverLoc.lng, pickupCoords.lat, pickupCoords.lng)
                      : null;
                  const liveEtaMinutes =
                    distanceKm !== null && isTrackingStatus && !ticket.pickedUpAt
                      ? estimateEtaMinutes(distanceKm)
                      : null;

                  const effectiveEtaMinutes =
                    liveEtaMinutes !== null
                      ? liveEtaMinutes
                      : typeof ticket.etaMinutes === 'number' && isTrackingStatus && !ticket.pickedUpAt
                      ? ticket.etaMinutes
                      : null;

                  const isArrivingSoon =
                    isTrackingStatus &&
                    !ticket.pickedUpAt &&
                    effectiveEtaMinutes !== null &&
                    effectiveEtaMinutes <= 5;

                  const etaDisplay =
                    liveEtaMinutes !== null
                      ? `${liveEtaMinutes} นาที`
                      : ticket.etaString || (typeof ticket.etaMinutes === 'number' ? `${ticket.etaMinutes} นาที` : null);

                  const lastUpdateLabel = driverLoc ? formatLocationTime(driverLoc.lastUpdate) : null;

                  const fitPoints: [number, number][] = [];
                  if (hasDriverCoords && driverLoc && (isTrackingStatus || ticket.status === 'acknowledged')) {
                    fitPoints.push([driverLoc.lat, driverLoc.lng]);
                  }
                  if (pickupCoords) {
                    fitPoints.push([pickupCoords.lat, pickupCoords.lng]);
                  }

                  const mapCenter: [number, number] =
                    fitPoints[0] || [13.7563, 100.5018];

                  return (
                    <div className="mb-4 space-y-2.5">
                      {isArrivingSoon && (
                        <div className="p-3.5 bg-gradient-to-r from-red-600 via-orange-600 to-amber-500 text-white rounded-2xl shadow-lg border border-red-400 flex flex-col sm:flex-row sm:items-center justify-between gap-3 animate-pulse">
                          <div className="flex items-center gap-3">
                            <div className="w-10 h-10 bg-white/20 rounded-xl flex items-center justify-center shrink-0">
                              <Radio className="w-5 h-5 text-white animate-ping" />
                            </div>
                            <div>
                              <p className="text-xs sm:text-sm font-black">
                                รถใกล้ถึงจุดรับของคุณแล้ว! (คาดว่าจะถึงภายใน ~{effectiveEtaMinutes} นาที)
                              </p>
                              <p className="text-[11px] text-amber-50 font-semibold">
                                {ticket.driverName ? `คนขับ: ${ticket.driverName}` : 'คนขับกำลังเข้าใกล้จุดรับ'}
                                {ticket.vehicleAssigned && ticket.vehicleAssigned !== 'Pending Assignment' ? ` · รถ: ${ticket.vehicleAssigned}` : ''}
                                {distanceKm !== null ? ` · ระยะห่าง ${formatDistanceLabel(distanceKm)}` : ''}
                              </p>
                            </div>
                          </div>
                          {ticket.driverPhone && (
                            <a
                              href={`tel:${ticket.driverPhone}`}
                              className="px-3.5 py-2 bg-white text-red-600 hover:bg-red-50 rounded-xl text-xs font-black flex items-center justify-center gap-1.5 shadow-sm shrink-0"
                            >
                              <Phone className="w-3.5 h-3.5" /> โทรหาคนขับ
                            </a>
                          )}
                        </div>
                      )}

                      <div className={cn(
                        "rounded-2xl overflow-hidden border h-64 relative shadow-sm",
                        isArrivingSoon ? "border-red-400 ring-2 ring-red-300/60" : "border-gray-200"
                      )}>
                        {!hasPointCoords && !hasDriverCoords ? (
                          <div className="w-full h-full bg-slate-50 flex flex-col items-center justify-center text-center p-4 gap-2">
                            <MapIcon className="w-6 h-6 text-slate-400" />
                            <p className="text-xs font-bold text-slate-500">กำลังรอพิกัด GPS บนแผนที่ (อัปเดตอัตโนมัติทุก 3 นาที)</p>
                          </div>
                        ) : (
                          <>
                            <MapContainer
                              id={`map-container-${ticket.id}`}
                              key={`map-key-${ticket.id}-${ticket.status}`}
                              center={mapCenter}
                              zoom={14}
                              style={{ height: '100%', width: '100%' }}
                            >
                              <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
                              {fitPoints.length > 0 && <FitLiveBounds points={fitPoints} />}

                              {hasDriverCoords && driverLoc && (isTrackingStatus || ticket.status === 'acknowledged') && (
                                <Marker position={[driverLoc.lat, driverLoc.lng]} icon={DriverCarIcon}>
                                  <Popup>
                                    <div className="text-center space-y-0.5">
                                      <p className="font-bold text-blue-700">{ticket.driverName || driverLoc.driverName || 'คนขับ'}</p>
                                      <p className="text-[10px] text-slate-500">ตำแหน่งรถปัจจุบัน (อัปเดตทุก 3 นาที)</p>
                                      {lastUpdateLabel && (
                                        <p className="text-[10px] font-bold text-emerald-600">อัปเดตเมื่อ {lastUpdateLabel}</p>
                                      )}
                                    </div>
                                  </Popup>
                                </Marker>
                              )}

                              {hasDriverCoords && hasPointCoords && driverLoc && pickupCoords && isTrackingStatus && !ticket.pickedUpAt && (
                                <Polyline
                                  positions={[
                                    [driverLoc.lat, driverLoc.lng],
                                    [pickupCoords.lat, pickupCoords.lng],
                                  ]}
                                  pathOptions={{
                                    color: isArrivingSoon ? '#ef4444' : '#4f46e5',
                                    weight: 3.5,
                                    dashArray: '6, 8',
                                    opacity: 0.9,
                                  }}
                                />
                              )}

                              {pickupCoords && (
                                <Marker position={[pickupCoords.lat, pickupCoords.lng]} icon={PickupIcon}>
                                  <Popup>
                                    <div className="text-center">
                                      <p className="font-bold text-indigo-700">
                                        {ticket.isCallDriver ? 'จุดรับผู้โดยสาร' : ticket.pickupPoint}
                                      </p>
                                      {ticket.passengerLocationNotes && (
                                        <p className="text-[10px] text-slate-500">{ticket.passengerLocationNotes}</p>
                                      )}
                                    </div>
                                  </Popup>
                                </Marker>
                              )}

                              {destCoords && (
                                <Marker position={[destCoords.lat, destCoords.lng]} icon={DestinationIcon}>
                                  <Popup>
                                    <div className="text-center">
                                      <p className="font-bold text-red-600">ปลายทาง: {ticket.destination}</p>
                                    </div>
                                  </Popup>
                                </Marker>
                              )}
                            </MapContainer>

                            {etaDisplay && isTrackingStatus && !ticket.pickedUpAt && (
                              <div className={cn(
                                "absolute top-2 left-2 z-[1000] text-white px-3 py-1.5 rounded-xl shadow-lg flex items-center gap-2",
                                isArrivingSoon ? "bg-red-600 animate-pulse" : "bg-indigo-600"
                              )}>
                                <Clock className="w-4 h-4 shrink-0" />
                                <div className="flex flex-col">
                                  <span className="text-[8px] font-bold uppercase leading-none opacity-85">
                                    {isArrivingSoon ? 'ใกล้ถึงจุดรับแล้ว (≤ 5 นาที)' : 'เวลาถึงโดยประมาณ (ETA)'}
                                  </span>
                                  <span className="text-xs font-black leading-tight">
                                    ~{etaDisplay}
                                    {distanceKm !== null ? ` (${formatDistanceLabel(distanceKm)})` : ''}
                                  </span>
                                </div>
                              </div>
                            )}

                            <div className="absolute top-2 right-2 z-[1000] bg-white/95 backdrop-blur px-2.5 py-1.5 rounded-xl shadow-md border border-slate-100 flex items-center gap-1.5">
                              <span className={cn(
                                "w-2 h-2 rounded-full shrink-0",
                                hasDriverCoords ? "bg-emerald-500 animate-ping" : "bg-amber-400"
                              )} />
                              <div className="leading-tight text-right">
                                <p className="text-[9px] font-black text-slate-700">
                                  {hasDriverCoords ? 'Live GPS · ทุก 3 นาที' : 'แผนที่จุดรับ'}
                                </p>
                                {lastUpdateLabel && (
                                  <p className="text-[8px] font-bold text-emerald-700">อัปเดต {lastUpdateLabel}</p>
                                )}
                              </div>
                            </div>

                            <div className="absolute bottom-2 right-2 z-[1000] bg-white/90 backdrop-blur px-2.5 py-1 rounded-lg text-[9px] font-bold text-gray-600 shadow-sm border border-gray-100">
                              {hasDriverCoords && isTrackingStatus
                                ? 'กำลังติดตามรถแบบเรียลไทม์'
                                : isTrackingStatus
                                ? 'กำลังรอพิกัด GPS จากคนขับ (อัปเดตทุก 3 นาที)'
                                : 'ตำแหน่งจุดรับที่กำหนด'}
                            </div>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })()}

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

                {/* Trip Plan & Admin Readiness Verification Banner */}
                {ticket.planStatus && ticket.planStatus !== 'none' && (
                  <div
                    className={cn(
                      "mt-4 p-4 rounded-2xl border-2 space-y-3",
                      (ticket.planStatus === 'admin_approved' || ticket.planStatus === 'customer_approved')
                        ? "bg-emerald-50/75 border-emerald-200"
                        : (ticket.planStatus === 'admin_revision_requested' || ticket.planStatus === 'customer_revision_requested')
                        ? "bg-rose-50/70 border-rose-200"
                        : "bg-amber-50/90 border-amber-300 shadow-sm"
                    )}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <RouteIcon className="w-4 h-4 text-indigo-600 shrink-0" />
                        <h4 className="text-xs sm:text-sm font-black text-slate-900">
                          แผนการเดินทางและจุดแวะพัก (ตรวจสอบความพร้อมโดย Admin)
                        </h4>
                      </div>
                      <span
                        className={cn(
                          "px-2.5 py-0.5 rounded-full text-[10px] font-black border",
                          getTripPlanStatusMeta(ticket.planStatus).badgeClass
                        )}
                      >
                        {getTripPlanStatusMeta(ticket.planStatus).shortLabel}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                      <div className="bg-white p-3 rounded-xl border border-slate-200/80 space-y-0.5">
                        <p className="text-[10px] font-black text-slate-400 uppercase">เส้นทางแนะนำ</p>
                        <p className="font-bold text-slate-900">{ticket.planRecommendedRoute || '-'}</p>
                        {(ticket.planEstimatedDistanceText || ticket.planEstimatedDurationText) && (
                          <p className="text-[11px] font-semibold text-indigo-700">
                            {ticket.planEstimatedDistanceText} • {ticket.planEstimatedDurationText}
                          </p>
                        )}
                      </div>
                      <div className="bg-white p-3 rounded-xl border border-slate-200/80 space-y-0.5">
                        <p className="text-[10px] font-black text-slate-400 uppercase">ช่วงเวลาที่เหมาะสม</p>
                        <p className="font-bold text-slate-900">{ticket.planRecommendedTime || '-'}</p>
                        {ticket.planRestStops && ticket.planRestStops.length > 0 && (
                          <p className="text-[11px] font-bold text-amber-800 flex items-center gap-1 pt-0.5">
                            <Coffee className="w-3 h-3 shrink-0" />
                            จุดแวะพัก {ticket.planRestStops.length} จุด:{' '}
                            {ticket.planRestStops.map((s) => s.name).join(', ')}
                          </p>
                        )}
                      </div>
                    </div>

                    {(ticket.planDriverNotes || ticket.planAdminNotes) && (
                      <div className="p-2.5 bg-white/80 rounded-xl border border-slate-200/70 text-[11px] text-slate-700 space-y-0.5">
                        {ticket.planDriverNotes && (
                          <p><span className="font-black">คำแนะนำคนขับ:</span> {ticket.planDriverNotes}</p>
                        )}
                        {ticket.planAdminNotes && (
                          <p><span className="font-black text-indigo-700">ยืนยันจาก Admin:</span> {ticket.planAdminNotes}</p>
                        )}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setTripPlanTicket(ticket)}
                        className="px-3.5 py-2 rounded-xl bg-white hover:bg-slate-100 text-indigo-700 border border-indigo-200 text-xs font-black flex items-center gap-1.5 shadow-sm transition-all"
                      >
                        <MapIcon className="w-3.5 h-3.5" />
                        ดูแผนที่เส้นทาง & จุดแวะพัก
                      </button>

                      {(ticket.planStatus === 'admin_approved' || ticket.planStatus === 'customer_approved') ? (
                        <span className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-black flex items-center gap-1.5 shadow-sm">
                          <ShieldCheck className="w-3.5 h-3.5" />
                          Admin ตรวจสอบความพร้อม & อนุมัติแผนแล้ว
                        </span>
                      ) : (
                        <span className="px-3.5 py-2 rounded-xl bg-amber-100 text-amber-900 border border-amber-300 text-xs font-black flex items-center gap-1.5">
                          <ShieldCheck className="w-3.5 h-3.5 text-amber-700" />
                          รอ Admin ตรวจสอบความพร้อมและอนุมัติแผน
                        </span>
                      )}
                    </div>
                  </div>
                )}

                {/* Transportation Cost & Direct Chat Box Strip */}
                <div className="mt-4 pt-4 border-t border-slate-100 space-y-3">
                  <div className="p-3.5 bg-slate-50 rounded-2xl border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <Banknote className="w-4 h-4 text-indigo-600 shrink-0" />
                        <span className="text-xs font-black text-slate-800">
                          ค่าเดินทาง (Transportation Cost):
                        </span>
                        {ticket.estimatedCost !== undefined && ticket.estimatedCost !== null ? (
                          <span className="text-sm font-black text-indigo-700">
                            ฿{ticket.estimatedCost.toLocaleString()}
                          </span>
                        ) : (
                          <span className="text-xs font-medium text-slate-500">
                            รอประเมิน / สอบถามผ่านแชท
                          </span>
                        )}
                        {ticket.costStatus === 'confirmed' ? (
                          <span className="px-2 py-0.5 bg-emerald-100 text-emerald-700 rounded-full text-[10px] font-black">
                            ยืนยันแล้ว
                          </span>
                        ) : ticket.costStatus === 'quoted' ? (
                          <span className="px-2 py-0.5 bg-indigo-100 text-indigo-700 rounded-full text-[10px] font-black animate-pulse">
                            รอยืนยันราคา
                          </span>
                        ) : ticket.costStatus === 'negotiating' ? (
                          <span className="px-2 py-0.5 bg-amber-100 text-amber-700 rounded-full text-[10px] font-black">
                            กำลังพูดคุยต่อรอง
                          </span>
                        ) : null}
                      </div>
                      {ticket.costNotes && (
                        <p className="text-[11px] text-slate-600 pl-6">{ticket.costNotes}</p>
                      )}
                      {ticket.lastChatMessage && (
                        <p className="text-[11px] text-indigo-600 font-medium pl-6 truncate max-w-md">
                          แชทล่าสุด: "{ticket.lastChatMessage}"
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => ticket.id && setExpandedHistoryIds(prev => ({ ...prev, [ticket.id!]: !prev[ticket.id!] }))}
                        className="px-3 py-2 bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all"
                      >
                        <History className="w-3.5 h-3.5 text-indigo-500" />
                        ตรวจสอบประวัติ
                        {isHistoryExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                      </button>

                      {isEditable && (
                        <button
                          type="button"
                          onClick={() => handleOpenEditTicket(ticket)}
                          className="px-3 py-2 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all"
                        >
                          <Edit2 className="w-3.5 h-3.5" /> แก้ไขข้อมูล
                        </button>
                      )}

                      {ticket.estimatedCost !== undefined &&
                        ticket.estimatedCost !== null &&
                        ticket.costStatus !== 'confirmed' && (
                          <button
                            type="button"
                            onClick={() => handleConfirmTicketCost(ticket)}
                            disabled={confirmingCostId === ticket.id}
                            className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-black flex items-center gap-1.5 shadow-sm transition-all disabled:opacity-50"
                          >
                            {confirmingCostId === ticket.id ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <CheckCircle className="w-3.5 h-3.5" />
                            )}
                            ยืนยันราคา ฿{Number(ticket.estimatedCost).toLocaleString()}
                          </button>
                        )}

                      <button
                        type="button"
                        onClick={() => setChatTicket(ticket)}
                        className={cn(
                          "px-3.5 py-2 rounded-xl text-xs font-black flex items-center gap-1.5 shadow-sm transition-all",
                          ticket.costStatus === 'quoted'
                            ? "bg-indigo-600 hover:bg-indigo-700 text-white"
                            : "bg-indigo-600 hover:bg-indigo-700 text-white"
                        )}
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                        {ticket.costStatus === 'quoted' ? 'แชท & ยืนยันค่าเดินทาง' : 'แชทสอบถาม / ค่าเดินทาง'}
                      </button>
                    </div>
                  </div>

                  {/* Expandable Trip History Review Panel */}
                  {isHistoryExpanded && (
                    <div className="p-4 bg-indigo-50/40 rounded-2xl border border-indigo-100 text-xs space-y-2">
                      <p className="text-[11px] font-black text-indigo-700 uppercase tracking-wider flex items-center gap-1.5">
                        <History className="w-3.5 h-3.5" /> บันทึกประวัติทริป (Trip Review & Timeline)
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-slate-700">
                        <div><span className="font-bold">รหัสการจอง:</span> #{ticket.id?.substring(0, 8).toUpperCase()}</div>
                        <div><span className="font-bold">ผู้โดยสาร:</span> {ticket.fullName} ({ticket.phoneNumber})</div>
                        <div><span className="font-bold">วันที่สร้างคำขอ:</span> {formatHistoryTs(ticket.createdAt)}</div>
                        <div><span className="font-bold">แก้ไขล่าสุด:</span> {formatHistoryTs(ticket.updatedAt)}</div>
                        {ticket.acceptedAt && <div><span className="font-bold text-emerald-700">คนขับรับงาน:</span> {formatHistoryTs(ticket.acceptedAt)}</div>}
                        {ticket.pickedUpAt && <div><span className="font-bold text-blue-700">รับผู้โดยสารแล้ว:</span> {formatHistoryTs(ticket.pickedUpAt)}</div>}
                        {ticket.completedAt && <div><span className="font-bold text-slate-900">เสร็จสิ้นทริป:</span> {formatHistoryTs(ticket.completedAt)}</div>}
                        {ticket.costConfirmedAt && <div><span className="font-bold text-emerald-700">ยืนยันค่าเดินทาง:</span> {formatHistoryTs(ticket.costConfirmedAt)}</div>}
                      </div>
                      {ticket.passengerLocationNotes && (
                        <p className="text-[11px] text-slate-600"><span className="font-bold">หมายเหตุจุดรับ:</span> {ticket.passengerLocationNotes}</p>
                      )}
                    </div>
                  )}
                </div>
              </motion.div>
                );
              })}
            {myTickets.filter((t) => {
              if (ticketFilter === 'active') return !['completed', 'cancelled', 'rejected'].includes(t.status);
              if (ticketFilter === 'history') return ['completed', 'cancelled', 'rejected'].includes(t.status);
              if (ticketFilter === 'cost') return t.estimatedCost !== undefined || Boolean(t.lastChatMessage);
              return true;
            }).length === 0 && (
              <div className="p-10 text-center bg-gray-50 rounded-2xl border border-dashed border-gray-200 text-gray-400">
                ไม่พบรายการตั๋วในหมวดหมู่นี้
              </div>
            )}
          </div>
        </div>
      )}

      {/* Direct Chat & Cost Confirmation Modal */}
      <TripChatCostModal
        isOpen={Boolean(chatTicket)}
        onClose={() => setChatTicket(null)}
        registration={chatTicket}
        mode="user"
        onOpenEdit={(reg) => handleOpenEditTicket(reg)}
      />

      {/* Passenger Trip Plan Map & Approval Modal */}
      <TripPlanModal
        isOpen={Boolean(tripPlanTicket)}
        onClose={() => setTripPlanTicket(null)}
        registration={
          tripPlanTicket
            ? myTickets.find((t) => t.id === tripPlanTicket.id) || tripPlanTicket
            : null
        }
        mode="passenger"
        actorName={tripPlanTicket?.fullName || currentUser?.displayName || 'Passenger'}
        pickupPoints={pickupPoints}
        destinations={destinations}
      />

      {/* User Booking Edit Modal */}
      <AnimatePresence>
        {editingTicket && (
          <div className="fixed inset-0 z-[9998] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 16 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 16 }}
              className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-xl max-h-[90vh] overflow-y-auto"
            >
              <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between sticky top-0 z-10">
                <div className="flex items-center gap-2">
                  <Edit2 className="w-5 h-5 text-amber-400" />
                  <h3 className="text-base font-black">
                    แก้ไขข้อมูลการจอง #{editingTicket.id?.substring(0, 8).toUpperCase()}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setEditingTicket(null)}
                  className="p-1.5 rounded-xl hover:bg-white/10"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <form onSubmit={handleSaveTicketEdit} className="p-6 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1">
                    <label className="text-xs font-black text-slate-500 uppercase">ชื่อ-นามสกุล</label>
                    <input
                      type="text"
                      required
                      value={editForm.fullName}
                      onChange={(e) => setEditForm(prev => ({ ...prev, fullName: e.target.value }))}
                      className="w-full px-4 py-2.5 rounded-xl border border-slate-200 text-sm font-bold outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-black text-slate-500 uppercase">เบอร์โทรศัพท์</label>
                    <input
                      type="tel"
                      required
                      value={editForm.phoneNumber}
                      onChange={(e) => setEditForm(prev => ({ ...prev, phoneNumber: e.target.value }))}
                      className="w-full px-4 py-2.5 rounded-xl border border-slate-200 text-sm font-bold outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-black text-slate-500 uppercase">วันที่และเวลาเดินทาง</label>
                  <input
                    type="datetime-local"
                    required
                    value={editForm.travelDate}
                    onChange={(e) => setEditForm(prev => ({ ...prev, travelDate: e.target.value }))}
                    className="w-full px-4 py-2.5 rounded-xl border border-slate-200 text-sm font-black text-indigo-900 outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-black text-slate-500 uppercase">หมายเหตุ / จุดสังเกตจุดรับ</label>
                  <input
                    type="text"
                    value={editForm.passengerLocationNotes}
                    onChange={(e) => setEditForm(prev => ({ ...prev, passengerLocationNotes: e.target.value }))}
                    placeholder="เช่น หน้าประตู 2, จุดนัดพบ..."
                    className="w-full px-4 py-2.5 rounded-xl border border-slate-200 text-sm outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                {/* Edit Passenger & Baggage Counts */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 bg-slate-50 rounded-2xl border border-slate-200">
                  <div className="bg-white p-3 rounded-xl border border-slate-200 space-y-2 min-w-0">
                    <span className="text-xs font-black text-slate-800 flex items-center gap-1.5">
                      <Users className="w-3.5 h-3.5 text-indigo-600 shrink-0" /> ผู้โดยสาร (คน)
                    </span>
                    <div className="flex items-center justify-between gap-2 bg-slate-50 p-1.5 rounded-xl border border-slate-200">
                      <button
                        type="button"
                        onClick={() => setEditForm(prev => ({ ...prev, passengerCount: Math.max(1, prev.passengerCount - 1) }))}
                        disabled={editForm.passengerCount <= 1}
                        className="w-8 h-8 rounded-lg border border-slate-200 bg-white text-slate-700 disabled:opacity-40 flex items-center justify-center shrink-0"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="text-sm font-black text-slate-900 tabular-nums px-2">{editForm.passengerCount}</span>
                      <button
                        type="button"
                        onClick={() => setEditForm(prev => ({ ...prev, passengerCount: Math.min(32, prev.passengerCount + 1) }))}
                        disabled={editForm.passengerCount >= 32}
                        className="w-8 h-8 rounded-lg border border-indigo-200 bg-indigo-50 text-indigo-700 disabled:opacity-40 flex items-center justify-center shrink-0"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <div className="bg-white p-3 rounded-xl border border-slate-200 space-y-2 min-w-0">
                    <span className="text-xs font-black text-slate-800 flex items-center gap-1.5">
                      <Luggage className="w-3.5 h-3.5 text-amber-600 shrink-0" /> สัมภาระ (ใบ)
                    </span>
                    <div className="flex items-center justify-between gap-2 bg-slate-50 p-1.5 rounded-xl border border-slate-200">
                      <button
                        type="button"
                        onClick={() => setEditForm(prev => ({ ...prev, baggageCount: Math.max(0, prev.baggageCount - 1) }))}
                        disabled={editForm.baggageCount <= 0}
                        className="w-8 h-8 rounded-lg border border-slate-200 bg-white text-slate-700 disabled:opacity-40 flex items-center justify-center shrink-0"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="text-sm font-black text-slate-900 tabular-nums px-2">{editForm.baggageCount}</span>
                      <button
                        type="button"
                        onClick={() => setEditForm(prev => ({ ...prev, baggageCount: Math.min(30, prev.baggageCount + 1) }))}
                        disabled={editForm.baggageCount >= 30}
                        className="w-8 h-8 rounded-lg border border-amber-200 bg-amber-50 text-amber-700 disabled:opacity-40 flex items-center justify-center shrink-0"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>

                {isDesignatedPassenger && (
                  <div className="space-y-4 pt-2 border-t border-slate-100">
                    <div className="space-y-1">
                      <label className="text-xs font-black text-slate-500 uppercase">ขอบเขตการเดินทาง</label>
                      <select
                        value={editForm.tripScope}
                        onChange={(e) => setEditForm(prev => ({ ...prev, tripScope: e.target.value as any }))}
                        className="w-full px-4 py-2.5 rounded-xl border border-slate-200 text-sm font-bold outline-none focus:ring-2 focus:ring-indigo-500"
                      >
                        <option value="in_city">เดินทางในเมือง (Inside City)</option>
                        <option value="outside_city">เดินทางออกนอกเมือง (Outside City)</option>
                      </select>
                    </div>

                    <GooglePlaceSearchInput
                      label="แก้ไขที่อยู่ให้มารับ (Pickup Address)"
                      icon="pickup"
                      placeholder="ค้นหาที่อยู่ให้มารับใหม่..."
                      selectedPlace={editPickupPlace}
                      onSelect={setEditPickupPlace}
                      presets={pickupPoints.map((pt): PlacePreset => ({
                        id: pt.id || pt.name,
                        name: pt.name,
                        subtitle: 'จุดรับมาตรฐานของบริษัท',
                        lat: pt.lat,
                        lng: pt.lng,
                        tripScope: 'in_city'
                      }))}
                      presetsTitle="จุดรับมาตรฐาน"
                    />

                    <GooglePlaceSearchInput
                      label="แก้ไขสถานที่ที่จะเดินทาง (Destination)"
                      icon="destination"
                      placeholder="ค้นหาสถานที่ปลายทางใหม่..."
                      selectedPlace={editDestPlace}
                      onSelect={setEditDestPlace}
                      presets={(destinations.length > 0 ? destinations : DESTINATIONS).map((d): PlacePreset => ({
                        id: (d as any).id || d.name,
                        name: d.name,
                        subtitle: 'ฐานปฏิบัติการบริษัท',
                        lat: d.lat,
                        lng: d.lng,
                        tripScope: 'in_city'
                      }))}
                      presetsTitle="ฐานปฏิบัติการบริษัท"
                    />

                    {editAdditionalDropPoints.map((dropPlace, idx) => (
                      <div key={`edit-drop-${idx}`} className="p-3 bg-amber-50/40 rounded-2xl border border-amber-200">
                        <GooglePlaceSearchInput
                          label={`แก้ไขจุดลงรถเพิ่มเติมที่ ${idx + 2}`}
                          icon="destination"
                          badgeText={`จุดส่งที่ ${idx + 2}`}
                          placeholder="ค้นหาจุดลงรถเพิ่มเติม..."
                          selectedPlace={dropPlace}
                          onSelect={(place) =>
                            setEditAdditionalDropPoints((prev) =>
                              prev.map((item, i) => (i === idx ? place : item))
                            )
                          }
                          presets={(destinations.length > 0 ? destinations : DESTINATIONS).map((d): PlacePreset => ({
                            id: (d as any).id || d.name,
                            name: d.name,
                            subtitle: 'ฐานปฏิบัติการบริษัท',
                            lat: d.lat,
                            lng: d.lng,
                            tripScope: 'in_city'
                          }))}
                          presetsTitle="ฐานปฏิบัติการบริษัท"
                          extraAction={
                            <button
                              type="button"
                              onClick={() =>
                                setEditAdditionalDropPoints((prev) => prev.filter((_, i) => i !== idx))
                              }
                              className="px-2 py-0.5 bg-red-50 hover:bg-red-100 text-red-600 border border-red-200 rounded-lg text-[10px] font-black flex items-center gap-1"
                            >
                              <Trash2 className="w-3 h-3" /> ลบจุดนี้
                            </button>
                          }
                        />
                      </div>
                    ))}

                    <button
                      type="button"
                      onClick={() => {
                        if (editAdditionalDropPoints.length < 5) {
                          setEditAdditionalDropPoints((prev) => [...prev, null]);
                        }
                      }}
                      disabled={editAdditionalDropPoints.length >= 5}
                      className="w-full py-2 px-3 rounded-xl border-2 border-dashed border-indigo-200 bg-indigo-50/50 hover:bg-indigo-100 text-indigo-700 text-xs font-black flex items-center justify-center gap-1.5 disabled:opacity-50"
                    >
                      <Plus className="w-4 h-4" />
                      <span>เพิ่มจุดลงรถเพิ่มเติม (Add Drop Point)</span>
                    </button>
                  </div>
                )}

                <div className="flex gap-3 pt-4 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setEditingTicket(null)}
                    className="flex-1 py-3 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-sm font-bold transition-all"
                  >
                    ยกเลิก
                  </button>
                  <button
                    type="submit"
                    disabled={isSavingEdit}
                    className="flex-1 py-3 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-sm font-black flex items-center justify-center gap-2 shadow-lg shadow-indigo-100 transition-all disabled:opacity-50"
                  >
                    {isSavingEdit ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle className="w-4 h-4" />}
                    บันทึกการแก้ไข
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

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
