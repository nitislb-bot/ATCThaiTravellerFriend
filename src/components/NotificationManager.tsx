import React, { useEffect, useRef, useState } from 'react';
import { collection, query, where, onSnapshot, orderBy, limit } from 'firebase/firestore';
import { db, auth } from '../firebase';
import { onAuthStateChanged } from 'firebase/auth';
import { Driver, DriverLocation, PickupPoint, Registration } from '../types';
import { isQuotaError, markWriteQuotaExceeded } from '../lib/utils';
import {
  calculateDistanceKm,
  estimateEtaMinutes,
  findDriverLocationForTicket,
  formatDistanceLabel,
  getTicketPickupCoords,
  playArrivalAlertChime,
} from '../lib/geo';
import { Radio, MapPin, Phone, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';

interface NearArrivalAlert {
  ticketId: string;
  driverName: string;
  driverPhone?: string;
  vehicleAssigned?: string;
  pickupPoint: string;
  etaMinutes: number;
  distanceLabel: string | null;
}

export default function NotificationManager() {
  const lastStatuses = useRef<Record<string, string>>({});
  const lastDelays = useRef<Record<string, string>>({});
  const alertedNearArrivalIds = useRef<Set<string>>(new Set());

  const [tickets, setTickets] = useState<Registration[]>([]);
  const [driverLocations, setDriverLocations] = useState<DriverLocation[]>([]);
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [pickupPoints, setPickupPoints] = useState<PickupPoint[]>([]);
  const [dismissedIds, setDismissedIds] = useState<Set<string>>(new Set());
  const [nearArrivalAlerts, setNearArrivalAlerts] = useState<NearArrivalAlert[]>([]);

  useEffect(() => {
    try {
      if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'default' && typeof Notification.requestPermission === 'function') {
        const permissionResult = Notification.requestPermission();
        if (permissionResult && typeof permissionResult.catch === 'function') {
          permissionResult.catch(() => {});
        }
      }
    } catch {
      // Ignore Notification permission restrictions on mobile / WebView browsers
    }

    let unsubscribeRegs: (() => void) | null = null;
    let unsubscribeLocs: (() => void) | null = null;
    let unsubscribeDrivers: (() => void) | null = null;
    let unsubscribePoints: (() => void) | null = null;

    const cleanupListeners = () => {
      unsubscribeRegs?.();
      unsubscribeLocs?.();
      unsubscribeDrivers?.();
      unsubscribePoints?.();
      unsubscribeRegs = null;
      unsubscribeLocs = null;
      unsubscribeDrivers = null;
      unsubscribePoints = null;
    };

    const unsubscribeAuth = onAuthStateChanged(auth, (user) => {
      cleanupListeners();
      if (!user) {
        setTickets([]);
        setDriverLocations([]);
        setNearArrivalAlerts([]);
        return;
      }

      const qRegs = query(
        collection(db, 'registrations'),
        where('uid', '==', user.uid),
        orderBy('createdAt', 'desc'),
        limit(20)
      );
      unsubscribeRegs = onSnapshot(
        qRegs,
        (snapshot) => {
          snapshot.docChanges().forEach((change) => {
            const data = change.doc.data() as Registration;
            const id = change.doc.id;

            if (change.type === 'modified') {
              const oldStatus = lastStatuses.current[id];
              const oldDelay = lastDelays.current[id];

              if (data.status === 'verified' && oldStatus !== 'verified') {
                sendNotification(
                  'Pickup Confirmed',
                  `Your pickup point has been confirmed: ${data.pickupPoint} at ${data.pickupTime}`
                );
              }

              if (data.status === 'assigned' && oldStatus !== 'assigned') {
                sendNotification(
                  'Driver Assigned',
                  `A driver (${data.driverName || 'Assigned'}) has been assigned to your route.`
                );
              }

              if (data.status === 'en_route' && oldStatus !== 'en_route') {
                sendNotification(
                  'Driver En Route',
                  `Your driver is now en route to your pickup point.`
                );
              }

              if (data.delayMessage && data.delayMessage !== oldDelay) {
                sendNotification('Schedule Update', data.delayMessage);
              }
            }

            lastStatuses.current[id] = data.status;
            lastDelays.current[id] = data.delayMessage || '';
          });

          setTickets(snapshot.docs.map((d) => ({ id: d.id, ...d.data() })) as Registration[]);
        },
        (err) => {
          if (isQuotaError(err)) {
            markWriteQuotaExceeded(err);
          } else {
            console.warn('NotificationManager listener warning:', err);
          }
        }
      );

      unsubscribeLocs = onSnapshot(
        collection(db, 'driverLocations'),
        (snapshot) => {
          setDriverLocations(snapshot.docs.map((d) => ({ ...d.data() })) as DriverLocation[]);
        },
        () => {}
      );

      unsubscribeDrivers = onSnapshot(
        collection(db, 'drivers'),
        (snapshot) => {
          setDrivers(snapshot.docs.map((d) => ({ id: d.id, ...d.data() })) as Driver[]);
        },
        () => {}
      );

      unsubscribePoints = onSnapshot(
        collection(db, 'pickupPoints'),
        (snapshot) => {
          setPickupPoints(snapshot.docs.map((d) => ({ id: d.id, ...d.data() })) as PickupPoint[]);
        },
        () => {}
      );
    });

    return () => {
      unsubscribeAuth();
      cleanupListeners();
    };
  }, []);

  useEffect(() => {
    const activeAlerts: NearArrivalAlert[] = [];

    tickets.forEach((ticket) => {
      if (!ticket.id) return;
      const isTracking = (ticket.status === 'en_route' || ticket.status === 'assigned') && !ticket.pickedUpAt;
      if (!isTracking) {
        alertedNearArrivalIds.current.delete(ticket.id);
        return;
      }

      const driverLoc = findDriverLocationForTicket(ticket, driverLocations, drivers);
      const pickupCoords = getTicketPickupCoords(ticket, pickupPoints);

      let etaMinutes: number | null = null;
      let distanceLabel: string | null = null;

      if (driverLoc && pickupCoords) {
        const distKm = calculateDistanceKm(driverLoc.lat, driverLoc.lng, pickupCoords.lat, pickupCoords.lng);
        etaMinutes = estimateEtaMinutes(distKm);
        distanceLabel = formatDistanceLabel(distKm);
      } else if (typeof ticket.etaMinutes === 'number') {
        etaMinutes = ticket.etaMinutes;
      }

      if (etaMinutes !== null && etaMinutes <= 5) {
        const driverName = ticket.driverName || driverLoc?.driverName || 'คนขับ';
        activeAlerts.push({
          ticketId: ticket.id,
          driverName,
          driverPhone: ticket.driverPhone,
          vehicleAssigned: ticket.vehicleAssigned,
          pickupPoint: ticket.pickupPoint,
          etaMinutes,
          distanceLabel,
        });

        if (!alertedNearArrivalIds.current.has(ticket.id)) {
          alertedNearArrivalIds.current.add(ticket.id);
          playArrivalAlertChime();
          sendNotification(
            'รถใกล้ถึงจุดรับแล้ว (~' + etaMinutes + ' นาที)',
            `${driverName} กำลังจะถึงจุดรับ "${ticket.pickupPoint}" ภายใน ~${etaMinutes} นาที`
          );
        }
      } else if (etaMinutes !== null && etaMinutes > 8) {
        alertedNearArrivalIds.current.delete(ticket.id);
      }
    });

    setNearArrivalAlerts(activeAlerts);
  }, [tickets, driverLocations, drivers, pickupPoints]);

  const sendNotification = (title: string, body: string) => {
    try {
      if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
        new Notification(title, {
          body,
          icon: '/favicon.ico',
        });
      }
    } catch {
      // Ignore browsers like Android Chrome that disallow direct Notification constructor
    }
  };

  const visibleAlerts = nearArrivalAlerts.filter((a) => !dismissedIds.has(a.ticketId));

  return (
    <div className="fixed bottom-4 right-4 z-[9999] flex flex-col gap-3 max-w-sm w-[calc(100%-2rem)] pointer-events-none">
      <AnimatePresence>
        {visibleAlerts.map((alert) => (
          <motion.div
            key={alert.ticketId}
            initial={{ opacity: 0, y: 20, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.95 }}
            className="pointer-events-auto bg-gradient-to-r from-red-600 via-orange-600 to-amber-500 text-white p-4 rounded-2xl shadow-2xl border border-red-300/60 space-y-2.5"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 bg-white/20 rounded-xl flex items-center justify-center shrink-0">
                  <Radio className="w-5 h-5 text-white animate-ping" />
                </div>
                <div>
                  <p className="text-xs font-black leading-tight">
                    รถใกล้ถึงจุดรับแล้ว! (~{alert.etaMinutes} นาที)
                  </p>
                  <p className="text-[11px] text-amber-50 font-medium">
                    คนขับ: {alert.driverName}
                    {alert.distanceLabel ? ` · ${alert.distanceLabel}` : ''}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDismissedIds((prev) => new Set(prev).add(alert.ticketId))}
                className="p-1 rounded-lg hover:bg-white/20 transition-colors shrink-0"
                aria-label="ปิดการแจ้งเตือน"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  window.dispatchEvent(new CustomEvent('switch-tab', { detail: 'register' }));
                  window.dispatchEvent(new CustomEvent('open-my-tickets', { detail: alert.ticketId }));
                }}
                className="flex-1 py-2 px-3 bg-white text-red-600 hover:bg-red-50 rounded-xl text-xs font-black flex items-center justify-center gap-1.5 shadow-sm transition-colors"
              >
                <MapPin className="w-3.5 h-3.5" />
                ดูแผนที่บนตั๋ว
              </button>
              {alert.driverPhone && (
                <a
                  href={`tel:${alert.driverPhone}`}
                  className="py-2 px-3 bg-white/20 hover:bg-white/30 text-white rounded-xl text-xs font-black flex items-center gap-1.5 transition-colors"
                >
                  <Phone className="w-3.5 h-3.5" />
                  โทร
                </a>
              )}
            </div>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}
