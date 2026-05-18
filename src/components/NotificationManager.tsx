import React, { useEffect, useRef } from 'react';
import { collection, query, where, onSnapshot, orderBy, limit } from 'firebase/firestore';
import { db, auth } from '../firebase';
import { onAuthStateChanged } from 'firebase/auth';
import { Registration } from '../types';

export default function NotificationManager() {
  const lastStatuses = useRef<Record<string, string>>({});
  const lastDelays = useRef<Record<string, string>>({});

  useEffect(() => {
    // Request permission on mount
    if ('Notification' in window && Notification.permission === 'default') {
      Notification.requestPermission();
    }

    const unsubscribeAuth = onAuthStateChanged(auth, (user) => {
      if (!user) return;

      const q = query(
        collection(db, 'registrations'), 
        where('uid', '==', user.uid),
        orderBy('createdAt', 'desc'),
        limit(20)
      );
      const unsubscribe = onSnapshot(q, (snapshot) => {
        snapshot.docChanges().forEach((change) => {
          const data = change.doc.data() as Registration;
          const id = change.doc.id;

          if (change.type === 'modified') {
            const oldStatus = lastStatuses.current[id];
            const oldDelay = lastDelays.current[id];

            // 1. Pickup point confirmed (status: verified)
            if (data.status === 'verified' && oldStatus !== 'verified') {
              sendNotification('Pickup Confirmed', `Your pickup point has been confirmed: ${data.pickupPoint} at ${data.pickupTime}`);
            }

            // 2. Driver assigned (status: assigned)
            if (data.status === 'assigned' && oldStatus !== 'assigned') {
              sendNotification('Driver Assigned', `A driver (${data.driverName || 'Assigned'}) has been assigned to your route.`);
            }

            // 3. Driver en route (status: en_route)
            if (data.status === 'en_route' && oldStatus !== 'en_route') {
              sendNotification('Driver En Route', `Your driver is now en route to your pickup point.`);
            }

            // 4. Delays or changes
            if (data.delayMessage && data.delayMessage !== oldDelay) {
              sendNotification('Schedule Update', data.delayMessage);
            }
          }

          // Update refs
          lastStatuses.current[id] = data.status;
          lastDelays.current[id] = data.delayMessage || '';
        });
      });

      return () => unsubscribe();
    });

    return () => unsubscribeAuth();
  }, []);

  const sendNotification = (title: string, body: string) => {
    if ('Notification' in window && Notification.permission === 'granted') {
      new Notification(title, {
        body,
        icon: '/favicon.ico', // Fallback icon
      });
    }
    // Also log to console for debugging in preview
    console.log(`[Notification] ${title}: ${body}`);
  };

  return null; // This component doesn't render anything
}
